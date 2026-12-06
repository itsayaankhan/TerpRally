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
begin
  -- Take the database arrival time before waiting on concurrent submissions.
  v_now := clock_timestamp();
  -- Share the session lock across shooters. Finalization takes an exclusive lock.
  select * into v_session from rally.sessions where join_code = p_code for share;
  if not found or v_session.game_plan is null then return 'missing'; end if;

  select id into v_player from rally.session_participants
    where session_id = v_session.id and identity_hash = p_identity for update;
  if not found then return 'not_joined'; end if;

  if v_session.finalized_at is not null or v_session.starts_at is null or v_now < v_session.starts_at or
     v_now >= v_session.starts_at + make_interval(secs => (v_session.game_plan->0->>'seconds')::int)
  then return 'closed'; end if;

  select coalesce(max(ordinal) + 1, 0) into v_next
    from rally.bucket_shots where participant_id = v_player;
  if p_ordinal < v_next then return 'duplicate'; end if;
  if p_ordinal <> v_next or (
    v_session.game_plan->0->>'scoring' is distinct from 'timed'
    and p_ordinal >= jsonb_array_length(v_session.game_plan->0->'attempts')
  )
  then return 'invalid'; end if;

  insert into rally.bucket_shots (session_id, participant_id, ordinal, direction_x, direction_y, power, made, precision)
    values (v_session.id, v_player, p_ordinal, p_dx, p_dy, p_power, p_made, p_precision);
  return 'ok';
end;
$$;
