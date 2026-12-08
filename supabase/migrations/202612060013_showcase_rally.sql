alter table rally.sessions
  drop constraint sessions_mode_check,
  add constraint sessions_mode_check check (mode in ('accelerated', 'standard', 'showcase'));

create or replace function rally.assign_takes(p_id uuid, p_opens timestamptz) returns void language plpgsql as $$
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
  v_cap int;
  v_plan jsonb;
begin
  select s.takes_assigned::int, s.game_plan into v_used, v_plan from rally.sessions s
    where id = p_id and cancelled_at is null for update;
  if not found or v_used = 1 or clock_timestamp() < p_opens then return; end if;
  select array_agg(id order by shuffle), array_agg(participant_id order by shuffle)
    into v_ids, v_authors from (
      select id, participant_id, gen_random_uuid() as shuffle
      from rally.takes_responses where session_id = p_id and not hidden
    ) eligible;
  v_n := coalesce(cardinality(v_ids), 0);
  -- If no cap is frozen in the plan, keep the legacy allocation.
  select (phase->>'maxComparisons')::int into v_cap
    from jsonb_array_elements(case when jsonb_typeof(v_plan) = 'array'
      then v_plan else '[]'::jsonb end) as phase
    where phase->>'game' = 'takesVote';
  v_cap := coalesce(v_cap, case when v_n <= 4 then 6 else 5 end);
  if v_n >= 2 then
    v_exposures := array_fill(0, array[v_n]);
    v_pairs := array_fill(0, array[v_n, v_n]);
    for v_voter in select id from rally.session_participants where session_id = p_id order by gen_random_uuid() loop
      v_seen := array[]::int[];
      for v_ordinal in 0..(v_cap - 1) loop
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
