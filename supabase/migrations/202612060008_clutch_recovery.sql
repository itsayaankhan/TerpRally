alter table rally.clutch_submissions
  drop constraint clutch_submissions_positions_check,
  add constraint clutch_submissions_positions_check check (
    jsonb_typeof(positions) = 'array' and jsonb_array_length(positions) between 3 and 9
  );

create or replace function rally.save_clutch_play(
  p_id uuid, p_identity text, p_ordinal int, p_positions jsonb, p_prefix int,
  p_opens timestamptz, p_closes timestamptz
) returns text language plpgsql as $$
declare
  v_start timestamptz;
  v_finalized timestamptz;
  v_cancelled timestamptz;
  v_previous jsonb;
  v_player uuid;
  v_now timestamptz;
begin
  v_now := clock_timestamp();
  -- The server supplies the window from the session's immutable plan.
  select starts_at, finalized_at, cancelled_at into v_start, v_finalized, v_cancelled
    from rally.sessions where id = p_id for share;
  if not found then return 'missing'; end if;

  select id into v_player from rally.session_participants
    where session_id = p_id and identity_hash = p_identity for update;
  if not found then return 'not_joined'; end if;

  if v_cancelled is not null then return 'closed'; end if;

  select positions into v_previous from rally.clutch_submissions
    where participant_id = v_player and ordinal = p_ordinal;
  if found then
    if v_previous = p_positions then return 'ok'; end if;
    return 'duplicate';
  end if;

  if v_start is null or v_finalized is not null or v_now < p_opens or v_now >= p_closes
  then return 'closed'; end if;

  insert into rally.clutch_submissions (session_id, participant_id, ordinal, positions, correct_prefix)
    values (p_id, v_player, p_ordinal, p_positions, p_prefix);
  return 'ok';
end;
$$;
