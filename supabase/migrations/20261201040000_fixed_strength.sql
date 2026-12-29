-- A strength fixed per profile (ADR-005). null means the member chooses; with a
-- value, oai-chat writes with it whatever the request asks. A kid keeps its own
-- rule, and "Power" stays for adult and admin, whatever this column says.
-- oai-chat reads this column, so it goes to the server before the function.
--
-- Only postgres changes it (Studio SQL editor): members have no UPDATE on it,
-- and row level security of oai.profiles already covers reading.
alter table oai.profiles
  add column fixed_strength text
  check (fixed_strength in ('fast', 'normal', 'smart', 'power'));

-- Adults write with Claude only. A member added later starts with null.
update oai.profiles set fixed_strength = 'power' where role = 'adult';
