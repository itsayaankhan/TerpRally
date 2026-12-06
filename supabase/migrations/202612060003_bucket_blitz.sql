-- A null game plan identifies a preserved legacy trivia session.
alter table rally.sessions
  add column event_title text check (char_length(event_title) between 2 and 80),
  add column game_plan jsonb check (jsonb_typeof(game_plan) = 'array');

create table rally.bucket_shots (
  session_id uuid not null,
  participant_id uuid not null,
  ordinal int not null check (ordinal >= 0),
  direction_x double precision not null,
  direction_y double precision not null,
  power double precision not null,
  made boolean not null,
  precision int not null check (precision between 0 and 1000 and (made or precision = 0)),
  submitted_at timestamptz not null default clock_timestamp(),
  primary key (participant_id, ordinal),
  foreign key (participant_id, session_id)
    references rally.session_participants (id, session_id)
);
create index bucket_shots_session on rally.bucket_shots (session_id);
alter table rally.bucket_shots enable row level security;
revoke all on rally.bucket_shots from public;

create function rally.save_bucket_shot(
  p_code text, p_identity text, p_ordinal int,
  p_dx double precision, p_dy double precision, p_power double precision,
  p_made boolean, p_precision int
) returns text language plpgsql as $$
declare
  v_session rally.sessions%rowtype;
  v_player uuid;
  v_now timestamptz;
  v_count int;
begin
  -- Share the session lock across shooters. Finalization takes an exclusive lock.
  select * into v_session from rally.sessions where join_code = p_code for share;
  if not found or v_session.game_plan is null then return 'missing'; end if;

  select id into v_player from rally.session_participants
    where session_id = v_session.id and identity_hash = p_identity for update;
  if not found then return 'not_joined'; end if;

  v_now := clock_timestamp();
  if v_session.starts_at is null or v_now < v_session.starts_at or
     v_now >= v_session.starts_at + make_interval(secs => (v_session.game_plan->0->>'seconds')::int)
  then return 'closed'; end if;

  select count(*) into v_count from rally.bucket_shots where participant_id = v_player;
  if p_ordinal < v_count then return 'duplicate'; end if;
  if p_ordinal <> v_count or p_ordinal >= jsonb_array_length(v_session.game_plan->0->'attempts')
  then return 'invalid'; end if;

  insert into rally.bucket_shots (session_id, participant_id, ordinal, direction_x, direction_y, power, made, precision)
    values (v_session.id, v_player, p_ordinal, p_dx, p_dy, p_power, p_made, p_precision);
  return 'ok';
end;
$$;

create function rally.finalize_bucket(p_id uuid)
returns boolean language plpgsql as $$
declare
  v_session rally.sessions%rowtype;
begin
  select * into v_session from rally.sessions where id = p_id for update;
  if not found or v_session.game_plan is null or v_session.starts_at is null
    or clock_timestamp() < v_session.starts_at + make_interval(secs => (v_session.game_plan->0->>'seconds')::int)
  then return false; end if;
  if v_session.finalized_at is not null then return true; end if;

  insert into rally.scores (participant_id, session_id, points)
    select p.id, p.session_id, count(s.ordinal) filter (where s.made)
    from rally.session_participants p
    left join rally.bucket_shots s on s.participant_id = p.id
    where p.session_id = p_id
    group by p.id, p.session_id;

  update rally.sessions set finalized_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;

revoke all on function rally.save_bucket_shot(text,text,int,double precision,double precision,double precision,boolean,int) from public;
revoke all on function rally.finalize_bucket(uuid) from public;

do $$
declare role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on rally.bucket_shots from %I', role_name);
      execute format('revoke all on function rally.save_bucket_shot(text,text,int,double precision,double precision,double precision,boolean,int) from %I', role_name);
      execute format('revoke all on function rally.finalize_bucket(uuid) from %I', role_name);
    end if;
  end loop;
end;
$$;
