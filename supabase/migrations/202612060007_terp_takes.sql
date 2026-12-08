alter table rally.sessions add column takes_assigned boolean not null default false,
  add column creative_scored boolean;
alter table rally.championship_results add column creative_performance numeric,
  add column distributed_at timestamptz;

create table rally.takes_responses (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  participant_id uuid not null,
  body text not null check (char_length(body) between 1 and 120),
  hidden boolean not null default false,
  unique (session_id, id),
  unique (session_id, participant_id),
  foreign key (participant_id, session_id) references rally.session_participants(id, session_id)
);
create table rally.takes_matches (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  voter_id uuid not null,
  ordinal int not null,
  left_id uuid not null,
  right_id uuid not null,
  vote uuid,
  unique (voter_id, ordinal),
  check (left_id <> right_id),
  check (vote is null or vote in (left_id, right_id)),
  foreign key (voter_id, session_id) references rally.session_participants(id, session_id),
  foreign key (session_id, left_id) references rally.takes_responses(session_id, id),
  foreign key (session_id, right_id) references rally.takes_responses(session_id, id)
);
create index takes_matches_session on rally.takes_matches(session_id);

create table rally.takes_throttle (
  participant_id uuid primary key references rally.session_participants(id),
  window_start timestamptz not null,
  attempts int not null,
  rejected int not null
);
alter table rally.takes_responses enable row level security;
alter table rally.takes_matches enable row level security;
alter table rally.takes_throttle enable row level security;

create function rally.save_take(p_id uuid, p_identity text, p_opens timestamptz, p_closes timestamptz, p_body text)
returns text language plpgsql as $$
declare
  v_player uuid;
  v_now timestamptz := clock_timestamp();
  v_attempts int;
begin
  perform 1 from rally.sessions where id = p_id and cancelled_at is null and finalized_at is null for share;
  if not found or v_now < p_opens or v_now >= p_closes then return 'closed'; end if;
  select id into v_player from rally.session_participants where session_id = p_id
    and identity_hash = p_identity for update;
  if not found then return 'not_joined'; end if;
  if exists (select 1 from rally.takes_responses where session_id = p_id and participant_id = v_player)
  then return 'duplicate'; end if;

  insert into rally.takes_throttle(participant_id, window_start, attempts, rejected)
    values (v_player, v_now, 1, (p_body is null)::int)
  on conflict (participant_id) do update set
    attempts = case when rally.takes_throttle.window_start <= v_now - interval '8 seconds'
      then 1 else rally.takes_throttle.attempts + 1 end,
    window_start = case when rally.takes_throttle.window_start <= v_now - interval '8 seconds'
      then v_now else rally.takes_throttle.window_start end,
    rejected = rally.takes_throttle.rejected + (p_body is null)::int
  returning attempts into v_attempts;
  if v_attempts > 5 then return 'limited'; end if;
  if p_body is null then return 'moderated'; end if;

  insert into rally.takes_responses(session_id, participant_id, body) values(p_id, v_player, p_body);
  return 'ok';
end;
$$;

create function rally.assign_takes(p_id uuid, p_opens timestamptz) returns void language plpgsql as $$
declare
  v_ids uuid[];
  v_authors uuid[];
  v_exposures int[];
  v_pairs int[];
  v_n int;
  v_voter uuid;
  v_ordinal int;
  v_a int;
  v_b int;
  v_seen int[];
  v_swap int;
  v_used int;
begin
  select s.takes_assigned::int into v_used from rally.sessions s
    where id = p_id and cancelled_at is null for update;
  if not found or v_used = 1 or clock_timestamp() < p_opens then return; end if;
  select array_agg(id order by shuffle), array_agg(participant_id order by shuffle)
    into v_ids, v_authors from (
      select id, participant_id, gen_random_uuid() as shuffle
      from rally.takes_responses where session_id = p_id and not hidden
    ) eligible;
  v_n := coalesce(cardinality(v_ids), 0);
  if v_n >= 2 then
    v_exposures := array_fill(0, array[v_n]);
    v_pairs := array_fill(0, array[v_n, v_n]);
    for v_voter in select id from rally.session_participants where session_id = p_id order by gen_random_uuid() loop
      v_seen := array[]::int[];
      for v_ordinal in 0..(case when v_n <= 4 then 5 else 4 end) loop
        with candidates as (
          select i from generate_series(1, v_n) as i
          where v_authors[i] <> v_voter
          order by v_exposures[i], i limit 8
        )
        select a.i, b.i into v_a, v_b from candidates a join candidates b on a.i < b.i
          where not ((a.i * v_n + b.i) = any(v_seen))
          order by v_exposures[a.i] + v_exposures[b.i], v_pairs[a.i][b.i],
            greatest(v_exposures[a.i], v_exposures[b.i]), random()
          limit 1;
        exit when not found;
        v_seen := array_append(v_seen, v_a * v_n + v_b);
        v_exposures[v_a] := v_exposures[v_a] + 1;
        v_exposures[v_b] := v_exposures[v_b] + 1;
        v_pairs[v_a][v_b] := v_pairs[v_a][v_b] + 1;
        if random() < 0.5 then
          v_swap := v_a; v_a := v_b; v_b := v_swap;
        end if;
        insert into rally.takes_matches(session_id, voter_id, ordinal, left_id, right_id)
          values (p_id, v_voter, v_ordinal, v_ids[v_a], v_ids[v_b]);
      end loop;
    end loop;
  end if;
  update rally.sessions set takes_assigned = true where id = p_id;
end;
$$;

create function rally.vote_take(p_id uuid, p_identity text, p_opens timestamptz, p_closes timestamptz, p_match uuid, p_left boolean)
returns text language plpgsql as $$
declare
  v_player uuid;
  v_now timestamptz := clock_timestamp();
  v_match rally.takes_matches%rowtype;
begin
  perform 1 from rally.sessions where id = p_id and cancelled_at is null and finalized_at is null for share;
  if not found or v_now < p_opens or v_now >= p_closes then return 'closed'; end if;
  select id into v_player from rally.session_participants where session_id = p_id and identity_hash = p_identity;
  if not found then return 'not_joined'; end if;
  select * into v_match from rally.takes_matches where id = p_match and session_id = p_id and voter_id = v_player for update;
  if not found or exists(select 1 from rally.takes_responses where id in (v_match.left_id, v_match.right_id) and hidden)
  then return 'invalid'; end if;
  if v_match.vote is not null then return 'duplicate'; end if;
  update rally.takes_matches set vote = case when p_left then left_id else right_id end where id = p_match;
  return 'ok';
end;
$$;

create function rally.hide_take(p_id uuid, p_response uuid, p_closes timestamptz) returns boolean language plpgsql as $$
begin
  perform 1 from rally.sessions where id = p_id and cancelled_at is null and finalized_at is null for update;
  if not found or clock_timestamp() >= p_closes then return false; end if;
  update rally.takes_responses set hidden = true where session_id = p_id and id = p_response;
  return found;
end;
$$;

create view rally.valid_takes_matches with (security_invoker = true) as
select m.* from rally.takes_matches m
join rally.takes_responses l on l.session_id = m.session_id and l.id = m.left_id and not l.hidden
join rally.takes_responses r on r.session_id = m.session_id and r.id = m.right_id and not r.hidden;

create view rally.takes_exposures with (security_invoker = true) as
select r.session_id, r.participant_id,
  count(m.id)::int as assigned,
  count(m.vote)::int as completed,
  count(m.vote) filter (where m.vote = r.id)::int as wins
from rally.takes_responses r
left join rally.valid_takes_matches m on m.session_id = r.session_id and r.id in (m.left_id, m.right_id)
where not r.hidden
group by r.session_id, r.participant_id;

create function rally.distribute_reward(p_code text)
returns boolean language sql as $$
  with updated as (
    update rally.championship_results c set distributed_at = coalesce(distributed_at, clock_timestamp())
    from rally.sessions s where s.join_code = p_code and c.session_id = s.id and c.rank = 1
      and s.finalized_at is not null
    returning c.session_id
  ) select exists(select 1 from updated);
$$;

revoke all on rally.takes_responses, rally.takes_matches, rally.takes_throttle, rally.valid_takes_matches, rally.takes_exposures from public;
revoke all on function rally.save_take(uuid,text,timestamptz,timestamptz,text), rally.assign_takes(uuid,timestamptz), rally.vote_take(uuid,text,timestamptz,timestamptz,uuid,boolean), rally.hide_take(uuid,uuid,timestamptz), rally.distribute_reward(text) from public;
do $$
declare role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on rally.takes_responses, rally.takes_matches, rally.takes_throttle, rally.valid_takes_matches, rally.takes_exposures from %I', role_name);
      execute format('revoke all on function rally.save_take(uuid,text,timestamptz,timestamptz,text), rally.assign_takes(uuid,timestamptz), rally.vote_take(uuid,text,timestamptz,timestamptz,uuid,boolean), rally.hide_take(uuid,uuid,timestamptz), rally.distribute_reward(text) from %I', role_name);
    end if;
  end loop;
end;
$$;

create or replace function rally.finalize_bucket(p_id uuid)
returns boolean language plpgsql as $$
declare
  v_session rally.sessions%rowtype;
  v_seconds int;
  v_shots int;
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

  if v_session.game_plan->0->>'scoring' = 'championship' then
    v_shots := jsonb_array_length(v_session.game_plan->0->'attempts');
    select sum(jsonb_array_length(play)) into v_positions
      from jsonb_array_elements(v_session.game_plan) as phase
      cross join lateral jsonb_array_elements(phase->'sequences') as play
      where phase->>'game' = 'clutchTime';

    select exists(select 1 from jsonb_array_elements(v_session.game_plan) phase
      where phase->>'game' = 'takesVote') into v_has_takes;
    if v_has_takes then
      select count(*) >= 3 and coalesce(case when count(*) <= 4 then bool_and(completed >= 2)
        else bool_and(completed >= greatest(2, (assigned + 1) / 2)) end, false)
        into v_creative from rally.takes_exposures where session_id = p_id;
      update rally.sessions set creative_scored = v_creative where id = p_id;
    end if;

    with performances as (
      select score.participant_id,
        4 * score.points * v_positions + 3 * memory.correct * v_shots as objective,
        score.points as baskets, memory.perfect, shots.precision,
        (creative.wins + 2)::numeric / (creative.completed + 4) as creativity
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
      left join rally.takes_exposures creative on creative.session_id = p_id and creative.participant_id = score.participant_id
      where score.session_id = p_id and shots.attempts > 0 and memory.attempts > 0
        and (not v_creative or (creative.participant_id is not null and (
          not exists(select 1 from rally.valid_takes_matches where voter_id = score.participant_id and session_id = p_id)
          or exists(select 1 from rally.valid_takes_matches where voter_id = score.participant_id and session_id = p_id and vote is not null)
        )))
    ), scored as (
      select *, case when v_creative then round(1000000000 * (
        objective::numeric / (v_shots * v_positions * 10) + creativity * 0.30
      )) else objective end as numerator from performances
    ), ranked as (
      select *, row_number() over (
        order by numerator desc, objective desc, baskets desc, perfect desc, precision desc, gen_random_uuid()
      ) as rank from scored
    )
    insert into rally.championship_results (session_id, participant_id, rank, numerator, denominator, reward_reference, creative_performance)
      select p_id, participant_id, rank, numerator,
        case when v_creative then 1000000000 else 7 * v_shots * v_positions end,
        case when rank = 1 then gen_random_uuid() end,
        case when v_creative then creativity end
      from ranked;
  end if;

  update rally.sessions set finalized_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;
