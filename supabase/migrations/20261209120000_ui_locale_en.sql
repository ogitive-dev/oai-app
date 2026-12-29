-- English interface (changes D-014): ui_locale accepts 'en'.
-- Nothing is removed: 'tr' stays valid. Apply before oai-chat is deployed and
-- before any profile is switched to 'en'.
alter table oai.profiles drop constraint profiles_ui_locale_check;
alter table oai.profiles
  add constraint profiles_ui_locale_check
  check (ui_locale in ('sr-Latn', 'sr-Cyrl', 'tr', 'en'));
