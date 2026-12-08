alter table rally.bucket_shots add column shot_id uuid;
create unique index bucket_shots_participant_shot_id
  on rally.bucket_shots (participant_id, shot_id) where shot_id is not null;
create index bucket_shots_participant_time
  on rally.bucket_shots (participant_id, submitted_at desc);

create function rally.save_continuous_shot(
  p_session uuid, p_identity text, p_shot uuid,
  p_dx double precision, p_dy double precision, p_power double precision,
  p_made boolean, p_precision int
) returns table (outcome text, made boolean, "precision" int, baskets int, shots int)
language plpgsql as $$
declare
  v_now timestamptz := clock_timestamp();
  v_session rally.sessions%rowtype;
  v_player uuid;
  v_previous rally.bucket_shots%rowtype;
  v_last int;
begin
  select * into v_session from rally.sessions where id = p_session for share;
  if not found then return query select 'missing'::text, null::boolean, null::int, null::int, null::int; return; end if;
  if v_session.game_plan->0->>'scoring' is distinct from 'continuous'
    then return query select 'invalid'::text, null::boolean, null::int, null::int, null::int; return; end if;

  select id into v_player from rally.session_participants
    where session_id = p_session and identity_hash = p_identity for update;
  if not found then return query select 'not_joined'::text, null::boolean, null::int, null::int, null::int; return; end if;

  select * into v_previous from rally.bucket_shots where participant_id = v_player and shot_id = p_shot;
  if found then
    if (v_previous.direction_x, v_previous.direction_y, v_previous.power) is distinct from (p_dx, p_dy, p_power)
    then return query select 'duplicate'::text, null::boolean, null::int, null::int, null::int; return; end if;
    p_made := v_previous.made;
    p_precision := v_previous.precision;
  else
    if v_session.cancelled_at is not null or v_session.finalized_at is not null or v_session.starts_at is null
      or v_now < v_session.starts_at
      or v_now >= v_session.starts_at + make_interval(secs => (v_session.game_plan->0->>'seconds')::int)
    then return query select 'closed'::text, null::boolean, null::int, null::int, null::int; return; end if;

    if (select count(*) from rally.bucket_shots
        where participant_id = v_player and submitted_at > v_now - interval '1 second') >= 8
    then return query select 'limited'::text, null::boolean, null::int, null::int, null::int; return; end if;

    select coalesce(max(ordinal), -1) into v_last from rally.bucket_shots where participant_id = v_player;
    insert into rally.bucket_shots (session_id, participant_id, ordinal, shot_id, direction_x, direction_y, power, made, precision, submitted_at)
      values (p_session, v_player, v_last + 1, p_shot, p_dx, p_dy, p_power, p_made, p_precision, v_now);
  end if;

  return query select 'ok'::text, p_made, p_precision,
    count(*) filter (where s.made)::int, count(*)::int
    from rally.bucket_shots s where s.participant_id = v_player;
end;
$$;
revoke all on function rally.save_continuous_shot(uuid,text,uuid,double precision,double precision,double precision,boolean,int) from public;

create or replace function rally.finalize_bucket(p_id uuid)
returns boolean language plpgsql as $$
declare
  v_session rally.sessions%rowtype;
  v_seconds int;
  v_shots int;
  v_continuous boolean;
  v_positions int;
  v_has_takes boolean;
  v_creative boolean := false;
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

  v_continuous := v_session.game_plan->0->>'scoring' = 'continuous';
  if v_session.game_plan->0->>'scoring' = 'championship' or v_continuous then
    v_shots := jsonb_array_length(v_session.game_plan->0->'attempts');
    select case when bool_and(jsonb_typeof(play) = 'array')
      then sum(case when jsonb_typeof(play) = 'array' then jsonb_array_length(play) end) end into v_positions
      from jsonb_array_elements(v_session.game_plan) as phase
      cross join lateral jsonb_array_elements(case when jsonb_typeof(phase->'sequences') = 'array' then phase->'sequences' else '[]'::jsonb end) as play
      where phase->>'game' = 'clutchTime';

    select exists(select 1 from jsonb_array_elements(v_session.game_plan) phase
      where phase->>'game' = 'takesVote') into v_has_takes;
    if v_has_takes then
      select count(*) >= 3 and coalesce(case when count(*) <= 4 then bool_and(completed >= 2)
        else bool_and(completed >= greatest(2, (assigned + 1) / 2)) end, false)
        into v_creative from rally.takes_exposures where session_id = p_id;
      update rally.sessions set creative_scored = v_creative where id = p_id;
    end if;

    -- A malformed archived memory plan cannot reliably produce a champion.
    if v_positions > 0 then
    with eligible as (
      select score.participant_id,
        memory.correct,
        score.points as baskets, memory.perfect,
        case when v_continuous then shots.average_precision else shots.precision end as precision,
        (creative.wins + 2)::numeric / (creative.completed + 4) as creativity
      from rally.scores score
      cross join lateral (
        select count(*) as attempts, coalesce(sum(precision), 0) as precision,
          coalesce(avg(precision) filter (where made), 0) as average_precision
        from rally.bucket_shots where participant_id = score.participant_id
      ) shots
      cross join lateral (
        select count(*) as attempts, coalesce(sum(correct_prefix), 0) as correct,
          count(*) filter (where correct_prefix = jsonb_array_length(positions)) as perfect
        from rally.clutch_submissions where participant_id = score.participant_id
      ) memory
      left join rally.takes_exposures creative on creative.session_id = p_id and creative.participant_id = score.participant_id
      where score.session_id = p_id and shots.attempts > 0 and memory.attempts > 0
        and (not v_creative or (creative.participant_id is not null and (
          not exists(select 1 from rally.valid_takes_matches where voter_id = score.participant_id and session_id = p_id)
          or exists(select 1 from rally.valid_takes_matches where voter_id = score.participant_id and session_id = p_id and vote is not null)
        )))
    ), normalized as (
      select *, case when v_continuous then greatest(1, max(baskets) over ()) else v_shots end as basketball_base
      from eligible
    ), performances as (
      select *, 4::bigint * baskets * v_positions + 3 * correct * basketball_base as objective
      from normalized
    ), scored as (
      select *, case when v_creative then round(1000000000 * (
        objective::numeric / (basketball_base::bigint * v_positions * 10) + creativity * 0.30
      )) else objective end as numerator from performances
    ), ranked as (
      select *, row_number() over (
        order by numerator desc, objective desc, baskets desc, perfect desc, precision desc, gen_random_uuid()
      ) as rank from scored
    )
    insert into rally.championship_results (session_id, participant_id, rank, numerator, denominator, reward_reference, creative_performance)
      select p_id, participant_id, rank, numerator,
        case when v_creative then 1000000000 else 7 * basketball_base * v_positions end,
        case when rank = 1 then gen_random_uuid() end,
        case when v_creative then creativity end
      from ranked;
    end if;
  end if;

  update rally.sessions set finalized_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;
