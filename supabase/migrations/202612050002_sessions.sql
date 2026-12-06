-- Phase 1 competition sessions. The original rally.events lobby stays in place
-- so databases that already applied the first migration keep working.

create table rally.question_bank (
  round text not null check (round = 'trivia'),
  position int not null check (position > 0),
  prompt text not null,
  choices jsonb not null check (
    jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) >= 2
  ),
  correct_index int,
  points int not null check (points >= 0),
  primary key (round, position),
  check (
    round <> 'trivia'
    or (
      correct_index is not null
      and correct_index >= 0
      and correct_index < jsonb_array_length(choices)
    )
  )
);

create table rally.sessions (
  id uuid primary key default gen_random_uuid(),
  join_code text not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  opponent text not null check (char_length(opponent) between 2 and 48),
  tipoff_at timestamptz not null,
  venue text not null check (char_length(venue) between 2 and 48),
  simulated boolean not null default true,
  mode text not null check (mode in ('accelerated', 'standard')),
  reward_title text not null check (char_length(reward_title) between 2 and 80),
  reward_note text not null check (char_length(reward_note) between 2 and 160),
  countdown_seconds int not null default 5 check (countdown_seconds between 3 and 15),
  trivia_seconds int not null check (trivia_seconds between 10 and 180),
  starts_at timestamptz,
  finalized_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (finalized_at is null or starts_at is not null)
);

create table rally.session_participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references rally.sessions(id),
  identity_hash text not null check (identity_hash ~ '^[a-f0-9]{64}$'),
  display_name text not null check (char_length(display_name) between 2 and 24),
  joined_at timestamptz not null default clock_timestamp(),
  unique (id, session_id),
  unique (session_id, identity_hash)
);

create table rally.questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references rally.sessions(id),
  round text not null check (round = 'trivia'),
  position int not null check (position > 0),
  prompt text not null,
  choices jsonb not null check (
    jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) >= 2
  ),
  correct_index int,
  points int not null check (points >= 0),
  unique (id, session_id),
  unique (session_id, round, position),
  check (
    round <> 'trivia'
    or (
      correct_index is not null
      and correct_index >= 0
      and correct_index < jsonb_array_length(choices)
    )
  )
);

create table rally.answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references rally.sessions(id),
  participant_id uuid not null,
  question_id uuid not null,
  choice_index int not null check (choice_index >= 0),
  submitted_at timestamptz not null default clock_timestamp(),
  unique (participant_id, question_id),
  foreign key (participant_id, session_id)
    references rally.session_participants (id, session_id),
  foreign key (question_id, session_id)
    references rally.questions (id, session_id)
);

create table rally.scores (
  participant_id uuid not null,
  session_id uuid not null references rally.sessions(id),
  points int not null check (points >= 0),
  primary key (participant_id),
  foreign key (participant_id, session_id)
    references rally.session_participants (id, session_id)
);

create view rally.public_questions with (security_invoker = true) as
  select id, session_id, round, position, prompt, choices, points
  from rally.questions;

insert into rally.question_bank (round, position, prompt, choices, correct_index, points)
values (
  'trivia',
  1,
  'Who is Maryland men''s basketball''s all-time leading scorer?',
  '["Juan Dixon", "Greivis Vasquez", "Len Bias", "Walt Williams"]'::jsonb,
  0,
  80
);

create function rally.create_session(
  p_code text,
  p_opponent text,
  p_tipoff timestamptz,
  p_venue text,
  p_mode text,
  p_reward text,
  p_note text,
  p_trivia int
) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  insert into rally.sessions (
    join_code, opponent, tipoff_at, venue, simulated, mode,
    reward_title, reward_note, trivia_seconds
  ) values (
    p_code, p_opponent, p_tipoff, p_venue, true, p_mode,
    p_reward, p_note, p_trivia
  ) returning id into v_id;

  return v_id;
end;
$$;

create function rally.join_session(p_code text, p_identity text, p_name text)
returns text
language plpgsql
as $$
declare
  v_id uuid;
  v_starts timestamptz;
begin
  select id, starts_at into v_id, v_starts
  from rally.sessions
  where join_code = p_code
  for update;

  if not found then
    return 'missing';
  end if;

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

create function rally.start_session(p_code text)
returns table(found boolean, starts_at timestamptz)
language plpgsql
as $$
declare
  v_id uuid;
  v_starts timestamptz;
  v_countdown int;
begin
  select id, rally.sessions.starts_at, countdown_seconds
    into v_id, v_starts, v_countdown
  from rally.sessions
  where join_code = p_code
  for update;

  if not found then
    return query select false, null::timestamptz;
    return;
  end if;

  if v_starts is null then
    insert into rally.questions (
      session_id, round, position, prompt, choices, correct_index, points
    )
    select v_id, round, position, prompt, choices, correct_index, points
    from rally.question_bank
    where round = 'trivia' and position = 1;

    if not found then
      raise exception 'question bank is empty' using errcode = 'P0001';
    end if;

    update rally.sessions
      set starts_at = date_trunc('milliseconds', clock_timestamp()) + make_interval(secs => v_countdown)
      where id = v_id
      returning rally.sessions.starts_at into v_starts;
  end if;

  return query select true, v_starts;
end;
$$;

create function rally.submit_answer(p_code text, p_identity text, p_choice int)
returns text
language plpgsql
as $$
declare
  v_session_id uuid;
  v_starts timestamptz;
  v_trivia int;
  v_participant uuid;
  v_question uuid;
  v_length int;
begin
  select id, starts_at, trivia_seconds
    into v_session_id, v_starts, v_trivia
  from rally.sessions
  where join_code = p_code
  for update;

  if not found then
    return 'missing';
  end if;

  if v_starts is null
    or clock_timestamp() < v_starts
    or clock_timestamp() >= v_starts + make_interval(secs => v_trivia) then
    return 'closed';
  end if;

  select id into v_participant
  from rally.session_participants
  where session_id = v_session_id and identity_hash = p_identity;

  if v_participant is null then
    return 'not_joined';
  end if;

  select id, jsonb_array_length(choices)
    into v_question, v_length
  from rally.questions
  where session_id = v_session_id and round = 'trivia' and position = 1;

  if v_question is null then
    return 'missing';
  end if;

  if p_choice is null or p_choice < 0 or p_choice >= v_length then
    return 'invalid';
  end if;

  insert into rally.answers (session_id, participant_id, question_id, choice_index)
  values (v_session_id, v_participant, v_question, p_choice);
  return 'ok';
exception
  when unique_violation then
    return 'duplicate';
end;
$$;

create function rally.finalize_session(p_code text)
returns boolean
language plpgsql
as $$
declare
  v_id uuid;
  v_starts timestamptz;
  v_trivia int;
  v_finalized timestamptz;
begin
  select id, starts_at, trivia_seconds, finalized_at
    into v_id, v_starts, v_trivia, v_finalized
  from rally.sessions
  where join_code = p_code
  for update;

  if not found or v_starts is null then
    return false;
  end if;

  if clock_timestamp() < v_starts + make_interval(secs => v_trivia) then
    return false;
  end if;

  if v_finalized is not null then
    return true;
  end if;

  insert into rally.scores (participant_id, session_id, points)
  select p.id,
         p.session_id,
         case when a.choice_index = q.correct_index then q.points else 0 end
  from rally.session_participants p
  join rally.questions q
    on q.session_id = p.session_id
   and q.round = 'trivia'
   and q.position = 1
  left join rally.answers a
    on a.participant_id = p.id
   and a.question_id = q.id
  where p.session_id = v_id;

  update rally.sessions
    set finalized_at = clock_timestamp()
    where id = v_id;
  return true;
end;
$$;

revoke all on all tables in schema rally from public;
revoke all on all sequences in schema rally from public;
revoke all on all functions in schema rally from public;
revoke all on schema rally from public;

alter table rally.question_bank enable row level security;
alter table rally.sessions enable row level security;
alter table rally.session_participants enable row level security;
alter table rally.questions enable row level security;
alter table rally.answers enable row level security;
alter table rally.scores enable row level security;

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on all tables in schema rally from %I', role_name);
      execute format('revoke all on all sequences in schema rally from %I', role_name);
      execute format('revoke all on all functions in schema rally from %I', role_name);
      execute format('revoke all on schema rally from %I', role_name);
    end if;
  end loop;
end;
$$;
