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
  v_basketball_weight int;
  v_memory_weight int;
  v_creative_weight int;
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
    -- Plans without explicit weights retain the original 4:3:3 ratio.
    v_basketball_weight := coalesce((v_session.game_plan->0->'championshipWeights'->>'basketball')::int, 4);
    v_memory_weight := coalesce((v_session.game_plan->0->'championshipWeights'->>'memory')::int, 3);
    v_creative_weight := coalesce((v_session.game_plan->0->'championshipWeights'->>'creativity')::int, 3);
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
          count(*) filter (where correct_prefix = coalesce(expected_length, jsonb_array_length(positions))) as perfect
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
      select *, v_basketball_weight::bigint * baskets * v_positions + v_memory_weight::bigint * correct * basketball_base as objective
      from normalized
    ), scored as (
      select *, case when v_creative then round(1000000000 * (
        objective::numeric / (basketball_base::bigint * v_positions * (v_basketball_weight + v_memory_weight + v_creative_weight))
        + creativity * (v_creative_weight::numeric / (v_basketball_weight + v_memory_weight + v_creative_weight))
      )) else objective end as numerator from performances
    ), ranked as (
      select *, row_number() over (
        order by numerator desc, objective desc, baskets desc, perfect desc, precision desc, gen_random_uuid()
      ) as rank from scored
    )
    insert into rally.championship_results (session_id, participant_id, rank, numerator, denominator, reward_reference, creative_performance)
      select p_id, participant_id, rank, numerator,
        case when v_creative then 1000000000 else (v_basketball_weight + v_memory_weight) * basketball_base * v_positions end,
        case when rank = 1 then gen_random_uuid() end,
        case when v_creative then creativity end
      from ranked;
    end if;
  end if;

  update rally.sessions set finalized_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;
