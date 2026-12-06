insert into rally.events (
  slug, opponent, tipoff_at, venue, mode, reward_title, reward_description,
  reward_provider, reward_eligibility, reward_claim_instructions
) values (
  'demo', 'Michigan State', '2027-01-23T19:00:00-05:00', 'XFINITY Center', 'accelerated',
  'Example reward · $25 dining gift card', 'Fictional dining reward for the demonstration.',
  'Example provider', 'Demo participants', 'Example only. No redemption value.'
) on conflict (slug) do nothing;
