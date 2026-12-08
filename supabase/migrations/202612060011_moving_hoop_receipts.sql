alter table rally.bucket_shots
  add column requested_release_ms bigint,
  add column resolved_release_ms bigint;

create function rally.save_moving_shot(
  p_session uuid, p_identity text, p_shot uuid, p_dx double precision,
  p_dy double precision, p_power double precision, p_made boolean, p_precision int,
  p_requested_release bigint, p_resolved_release bigint
) returns table (outcome text, made boolean, "precision" int, baskets int, shots int, released_ms float8)
language plpgsql as $$
declare
  v_player uuid;
  v_original rally.bucket_shots%rowtype;
  v_result record;
begin
  -- Match the lock order used by shot submission and finalization.
  perform 1 from rally.sessions where id = p_session for share;
  select id into v_player from rally.session_participants
    where session_id = p_session and identity_hash = p_identity for update;
  if found then
    select * into v_original from rally.bucket_shots where participant_id = v_player and shot_id = p_shot;
    if found then
      if v_original.requested_release_ms is distinct from p_requested_release then
        return query select 'duplicate'::text, null::boolean, null::int, null::int, null::int, null::float8;
        return;
      end if;
      p_resolved_release := v_original.resolved_release_ms;
    end if;
  end if;

  select * into v_result from rally.save_continuous_shot(
    p_session, p_identity, p_shot, p_dx, p_dy, p_power, p_made, p_precision);
  if v_result.outcome = 'ok' and v_original.shot_id is null then
    update rally.bucket_shots
      set requested_release_ms = p_requested_release, resolved_release_ms = p_resolved_release
      where participant_id = v_player and shot_id = p_shot;
  end if;
  return query select v_result.outcome, v_result.made, v_result.precision,
    v_result.baskets, v_result.shots, p_resolved_release::float8;
end;
$$;
revoke all on function rally.save_moving_shot(uuid,text,uuid,double precision,double precision,double precision,boolean,int,bigint,bigint) from public;
