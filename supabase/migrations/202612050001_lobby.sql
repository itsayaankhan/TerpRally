create schema rally;
revoke all on schema rally from public;

create table rally.events (
  slug text primary key,
  opponent text not null,
  tipoff_at timestamptz not null,
  venue text not null,
  simulated boolean not null default true,
  mode text not null check (mode in ('accelerated', 'standard')),
  reward_title text not null,
  reward_description text not null,
  reward_provider text not null,
  reward_image_url text,
  reward_eligibility text not null,
  reward_claim_instructions text not null,
  halftime_at timestamptz
);

create table rally.participants (
  id uuid primary key default gen_random_uuid(),
  event_slug text not null references rally.events(slug),
  session_hash text not null check (length(session_hash) = 64),
  display_name text not null check (char_length(display_name) between 2 and 24),
  joined_at timestamptz not null default clock_timestamp(),
  unique (event_slug, session_hash)
);

alter table rally.events enable row level security;
alter table rally.participants enable row level security;

create function rally.join_event(event_id text, identity_hash text, name text)
returns boolean language plpgsql as $$
declare
  starts_at timestamptz;
begin
  select halftime_at into strict starts_at from rally.events
    where slug = event_id for update;
  if exists (select 1 from rally.participants
    where event_slug = event_id and session_hash = identity_hash) then
    return true;
  end if;

  if starts_at is not null and clock_timestamp() >= starts_at then
    return false;
  end if;

  insert into rally.participants (event_slug, session_hash, display_name)
    values (event_id, identity_hash, name);
  return true;
end;
$$;
revoke all on function rally.join_event(text, text, text) from public;
