alter table rally.sessions add column cancelled_at timestamptz;

create or replace function rally.save_bucket_shot(
  p_code text, p_identity text, p_ordinal int,
  p_dx double precision, p_dy double precision, p_power double precision,
  p_made boolean, p_precision int
) returns text language plpgsql as $$
declare
  v_session rally.sessions%rowtype;
  v_player uuid;
  v_now timestamptz;
  v_next int;
  v_previous rally.bucket_shots%rowtype;
  v_round jsonb;
begin
  -- Take the database arrival time before waiting on concurrent submissions.
  v_now := clock_timestamp();
  -- Share the session lock across shooters. Finalization takes an exclusive lock.
  select * into v_session from rally.sessions where join_code = p_code for share;
  if not found or v_session.game_plan is null then return 'missing'; end if;
  if v_session.cancelled_at is not null then return 'closed'; end if;

  select id into v_player from rally.session_participants
    where session_id = v_session.id and identity_hash = p_identity for update;
  if not found then return 'not_joined'; end if;

  v_round := v_session.game_plan->0;
  select * into v_previous from rally.bucket_shots where participant_id = v_player and ordinal = p_ordinal;
  if found and v_round->>'scoring' = 'championship' then
    if (v_previous.direction_x, v_previous.direction_y, v_previous.power) = (p_dx, p_dy, p_power)
    then return 'ok'; end if;
    return 'duplicate';
  end if;

  if v_session.finalized_at is not null or v_session.starts_at is null or v_now < v_session.starts_at or
     v_now >= v_session.starts_at + make_interval(secs => (v_round->>'seconds')::int)
  then return 'closed'; end if;

  if v_round->>'scoring' = 'championship' then
    if p_ordinal <> floor(extract(epoch from (v_now - v_session.starts_at))
      * jsonb_array_length(v_round->'attempts') / (v_round->>'seconds')::int)
    then return 'closed'; end if;
  else
    select coalesce(max(ordinal) + 1, 0) into v_next
      from rally.bucket_shots where participant_id = v_player;
    if p_ordinal < v_next then return 'duplicate'; end if;
    if p_ordinal <> v_next or (
      v_round->>'scoring' is distinct from 'timed'
      and p_ordinal >= jsonb_array_length(v_round->'attempts')
    ) then return 'invalid'; end if;
  end if;

  insert into rally.bucket_shots (session_id, participant_id, ordinal, direction_x, direction_y, power, made, precision)
    values (v_session.id, v_player, p_ordinal, p_dx, p_dy, p_power, p_made, p_precision);
  return 'ok';
end;
$$;

create table rally.championship_results (
  session_id uuid not null,
  participant_id uuid not null,
  rank int not null check (rank > 0),
  numerator int not null,
  denominator int not null check (denominator > 0),
  reward_reference uuid unique,
  primary key (session_id, participant_id),
  unique (session_id, rank),
  check ((rank = 1) = (reward_reference is not null)),
  foreign key (participant_id, session_id)
    references rally.session_participants (id, session_id)
);
alter table rally.championship_results enable row level security;
revoke all on rally.championship_results from public;

create or replace function rally.finalize_bucket(p_id uuid)
returns boolean language plpgsql as $$
declare
  v_session rally.sessions%rowtype;
  v_seconds int;
  v_shots int;
  v_positions int;
begin
  select * into v_session from rally.sessions where id = p_id for update;
  if not found or v_session.game_plan is null or v_session.starts_at is null or v_session.cancelled_at is not null
  then return false; end if;
  if v_session.finalized_at is not null then return true; end if;

  select sum((phase->>'seconds')::int) into v_seconds
    from jsonb_array_elements(v_session.game_plan) as phase;
  if clock_timestamp() < v_session.starts_at + make_interval(secs => v_seconds)
  then return false; end if;

  insert into rally.scores (participant_id, session_id, points)
    select p.id, p.session_id, count(s.ordinal) filter (where s.made)
    from rally.session_participants p
    left join rally.bucket_shots s on s.participant_id = p.id
    where p.session_id = p_id
    group by p.id, p.session_id;

  if v_session.game_plan->0->>'scoring' = 'championship' then
    v_shots := jsonb_array_length(v_session.game_plan->0->'attempts');
    select sum(jsonb_array_length(play)) into v_positions
      from jsonb_array_elements(v_session.game_plan) as phase
      cross join lateral jsonb_array_elements(phase->'sequences') as play
      where phase->>'game' = 'clutchTime';

    with performances as (
      select score.participant_id,
        4 * score.points * v_positions + 3 * memory.correct * v_shots as numerator,
        score.points as baskets, memory.perfect, shots.precision
      from rally.scores score
      cross join lateral (
        select count(*) as attempts, coalesce(sum(precision), 0) as precision
        from rally.bucket_shots where participant_id = score.participant_id
      ) shots
      cross join lateral (
        select count(*) as attempts, coalesce(sum(correct_prefix), 0) as correct,
          count(*) filter (where correct_prefix = jsonb_array_length(positions)) as perfect
        from rally.clutch_submissions where participant_id = score.participant_id
      ) memory
      where score.session_id = p_id and shots.attempts > 0 and memory.attempts > 0
    ), ranked as (
      select participant_id, numerator, row_number() over (
        order by numerator desc, baskets desc, perfect desc, precision desc, gen_random_uuid()
      ) as rank from performances
    )
    insert into rally.championship_results (session_id, participant_id, rank, numerator, denominator, reward_reference)
      select p_id, participant_id, rank, numerator, 7 * v_shots * v_positions,
        case when rank = 1 then gen_random_uuid() end
      from ranked;
  end if;

  update rally.sessions set finalized_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;

do $$
declare role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on rally.championship_results from %I', role_name);
    end if;
  end loop;
end;
$$;

create or replace function rally.join_session(p_code text, p_identity text, p_name text)
returns text
language plpgsql
as $$
declare
  v_id uuid;
  v_starts timestamptz;
  v_cancelled timestamptz;
begin
  select id, starts_at, cancelled_at into v_id, v_starts, v_cancelled
  from rally.sessions
  where join_code = p_code
  for update;

  if not found then
    return 'missing';
  end if;

  if v_cancelled is not null then return 'closed'; end if;

  if exists (
    select 1 from rally.session_participants
    where session_id = v_id and identity_hash = p_identity
  ) then
    return 'ok';
  end if;

  if v_starts is not null and clock_timestamp() >= v_starts then
    return 'closed';
  end if;

  insert into rally.session_participants (session_id, identity_hash, display_name)
  values (v_id, p_identity, p_name);
  return 'ok';
exception
  when unique_violation then
    return 'ok';
end;
$$;

create or replace function rally.save_clutch_play(
  p_id uuid, p_identity text, p_ordinal int, p_positions jsonb, p_prefix int,
  p_opens timestamptz, p_closes timestamptz
) returns text language plpgsql as $$
declare
  v_start timestamptz;
  v_finalized timestamptz;
  v_cancelled timestamptz;
  v_player uuid;
  v_now timestamptz;
begin
  -- The server supplies the window from the session's immutable plan.
  select starts_at, finalized_at, cancelled_at into v_start, v_finalized, v_cancelled
    from rally.sessions where id = p_id for share;
  if not found then return 'missing'; end if;

  select id into v_player from rally.session_participants
    where session_id = p_id and identity_hash = p_identity for update;
  if not found then return 'not_joined'; end if;

  v_now := clock_timestamp();
  if v_cancelled is not null or v_start is null or v_finalized is not null or v_now < p_opens or v_now >= p_closes
  then return 'closed'; end if;

  insert into rally.clutch_submissions (session_id, participant_id, ordinal, positions, correct_prefix)
    values (p_id, v_player, p_ordinal, p_positions, p_prefix)
    on conflict (participant_id, ordinal) do nothing;
  if not found then return 'duplicate'; end if;
  return 'ok';
end;
$$;
