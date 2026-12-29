-- #83: the provider's content filter can refuse to check a child's message. That
-- is its own review category, 'refused': not a verdict about the message, but it
-- is announced to the parents like an urgent one, so that they look themselves.

alter table oai.reviews drop constraint reviews_category_check;
alter table oai.reviews add constraint reviews_category_check check (category in (
  'ok', 'danger', 'self_harm', 'stranger', 'personal_data',
  'violence', 'sexual', 'bullying', 'sensitive', 'refused'
));

-- A generated expression cannot be changed in place before Postgres 17. Dropping
-- the column drops its index too.
alter table oai.reviews drop column urgent;
alter table oai.reviews add column urgent boolean generated always as (
  category in ('danger', 'self_harm', 'stranger', 'refused')
) stored;

create index reviews_urgent_unnotified_idx on oai.reviews (reviewed_at)
  where urgent and notified_at is null;
