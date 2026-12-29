-- The monthly USD plan of "Power" (ADR-005 §9). oai-chat counts the spending
-- from the model and the tokens in oai.usage; the 1min plan stays monthly_plan.
-- oai-chat reads this column, so it goes to the server before the function.
--
-- The default is meant for an adult. Only postgres changes it (Studio SQL
-- editor): members have no UPDATE on it, and row level security of oai.profiles
-- already covers reading. A kid never gets "Power", whatever the value.
alter table oai.profiles
  add column monthly_usd_plan numeric(10, 2) not null default 20
  check (monthly_usd_plan > 0);
