create table rally.clutch_submissions (
  session_id uuid not null,
  participant_id uuid not null,
  ordinal int not null check (ordinal >= 0),
  positions jsonb not null check (
    jsonb_typeof(positions) = 'array' and jsonb_array_length(positions) between 3 and 6
  ),
  correct_prefix int not null check (correct_prefix between 0 and jsonb_array_length(positions)),
  submitted_at timestamptz not null default clock_timestamp(),
  primary key (participant_id, ordinal),
  foreign key (participant_id, session_id)
    references rally.session_participants (id, session_id)
);

create index clutch_submissions_session on rally.clutch_submissions (session_id);
alter table rally.clutch_submissions enable row level security;
revoke all on rally.clutch_submissions from public;

create function rally.save_clutch_play(
  p_id uuid, p_identity text, p_ordinal int, p_positions jsonb, p_prefix int,
  p_opens timestamptz, p_closes timestamptz
) returns text language plpgsql as $$
declare
  v_start timestamptz;
  v_finalized timestamptz;
  v_player uuid;
  v_now timestamptz;
begin
  -- The server supplies the window from the session's immutable plan.
  select starts_at, finalized_at into v_start, v_finalized
    from rally.sessions where id = p_id for share;
  if not found then return 'missing'; end if;

  select id into v_player from rally.session_participants
    where session_id = p_id and identity_hash = p_identity for update;
  if not found then return 'not_joined'; end if;

  v_now := clock_timestamp();
  if v_start is null or v_finalized is not null or v_now < p_opens or v_now >= p_closes
  then return 'closed'; end if;

  insert into rally.clutch_submissions (session_id, participant_id, ordinal, positions, correct_prefix)
    values (p_id, v_player, p_ordinal, p_positions, p_prefix)
    on conflict (participant_id, ordinal) do nothing;
  if not found then return 'duplicate'; end if;
  return 'ok';
end;
$$;

create or replace function rally.finalize_bucket(p_id uuid)
returns boolean language plpgsql as $$
declare
  v_session rally.sessions%rowtype;
  v_seconds int;
begin
  select * into v_session from rally.sessions where id = p_id for update;
  if not found or v_session.game_plan is null or v_session.starts_at is null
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

  -- Any accepted Clutch Time submissions have already committed under the
  -- session share lock. Both games' rows are immutable after this point.
  update rally.sessions set finalized_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;

revoke all on function rally.save_clutch_play(uuid,text,int,jsonb,int,timestamptz,timestamptz) from public;

do $$
declare role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on rally.clutch_submissions from %I', role_name);
      execute format('revoke all on function rally.save_clutch_play(uuid,text,int,jsonb,int,timestamptz,timestamptz) from %I', role_name);
    end if;
  end loop;
end;
$$;
