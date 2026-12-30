# CLAUDE.md

OAI: porodična AI chat PWA. Pregled i komande su u `README.md`, API ugovor u
`docs/api-contract.md`, tekstovi u `docs/copy.md`, boje u `docs/design-tokens.json`.

Za postavljanje za novu porodicu (i kad osoba kaže samo „Instaliraj OAI“) vodi se po
`docs/reference/self-host-playbook.md`.

## Pravila

- Tajne nikad u kodu, testovima, logovima ni commit-ima. `.env.local` se ne čita i ne commit-uje.
- Baza: samo šema `oai`, RLS u istoj migraciji, migracije su samo nove datoteke.
- UI tekst samo kroz i18n ključeve (`sr-Latn`, `sr-Cyrl`, `tr`, `en`).
- Vrednosti jedne porodice (imena, domen, provajderi) idu u `config/`, ne u kod.
- Pre predaje: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm build`.
- Svaka izmena dodaje red u `CHANGELOG.md` pod „Sledeća objava“.
