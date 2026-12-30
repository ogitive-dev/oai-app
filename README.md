# OAI

![Naslovni slajd: OAI, jedna jednostavna AI aplikacija za celu porodicu. Tri telefona: crtanje, razgovor i pregled za roditelje.](docs/images/oai-naslov.jpg)

**Porodični AI na vašoj adresi, sa roditeljima uključenim.**

Deca već koriste AI: za domaći, iz radoznalosti, iz dosade. Pitanje je samo gde i da li iko od
odraslih to vidi. OAI je aplikacija za razgovor sa AI koju porodica postavlja za sebe. Svako ima
svoj nalog, deca dobijaju odgovore prilagođene uzrastu, a roditelji imaju pregled onoga o čemu
deca pitaju.

## Šta porodica dobija

- **Nalog za svakog člana.** Svako ima svoje razgovore. Odrasli ne vide tuđe razgovore odraslih.
- **Odgovore po uzrastu** za decu od 6 do 8, od 9 do 12 i od 13 do 17 godina, uz bezbednosna
  pravila koja se iz aplikacije ne mogu isključiti. Kako AI piše i kako pomaže oko domaćeg,
  roditelj može sam da doradi.
- **Pregled za roditelje.** Nedeljom uveče stiže sažetak: koliko je dete pitalo, o kojim temama i
  šta je označeno. Kada poruka ukazuje na opasnost, samopovređivanje ili nepoznatu osobu,
  obaveštenje stiže na telefon (kad su obaveštenja uključena), obično u roku od petnaestak
  minuta. Iz označene poruke roditelj
  može da otvori ceo razgovor, samo za čitanje.
- **Slike po opisu.** „Nacrtaj robota koji igra košarku.“
- **Potrošnju na uvid.** Vidi se koliko je ko potrošio. Mesečni plan je orijentir, a ne uvek
  tvrda granica.
- **Aplikaciju na telefonu**, bez prodavnice aplikacija, na srpskom (latinica i ćirilica),
  turskom i engleskom.

**Pregled je pomoć, a ne garancija.** Radi ga AI i može da pogreši u oba smera: da propusti nešto
važno ili da označi nešto bezazleno. Ne zamenjuje razgovor sa detetom. Poruke idu AI servisu koji
ste izabrali, pa pre nego što aplikaciju date detetu pročitajte njegove uslove, naročito starosnu
granicu.

Deci je pošteno reći da roditelji imaju ovaj pregled. Razgovor koji dete obriše nestaje iz
njegove liste, ali ga roditelj i dalje može videti ako je u njemu nešto označeno. Dečji razgovori
se čuvaju 12 meseci.

Dečji tekst ide samo AI servisu koji to dozvoljava (Claude, uz zaštite) ili koji je vlasnik
aplikacije sam prihvatio. Tu odluku, kontakt za pomoć, državu dece i modele čuva baza, pa se menjaju bez nove
objave.

## Jedan dan sa OAI

Posle škole, devetogodišnjak pita: „Objasni mi razlomke na primeru pice.“ Dobija objašnjenje
rečima koje razume, a za domaći ga AI vodi prema pravilima koja je roditelj podesio.
Kasnije traži kviz o fudbalu i crtež robota. Uveče mama koristi isti OAI, sa svog telefona i
svog naloga, da sroči ljubaznu poruku i smisli šta za večeru. U nedelju roditeljima stiže
nedeljni pregled, pa imaju povod da pitaju: „Vidim da te zanimaju vulkani?“

## Šta košta

Sama aplikacija je besplatna za nekomercijalnu upotrebu. Plaćate ono što ona koristi: AI
potrošnju i, po želji, svoj domen i jači plan za bazu. Okvirne cene su u tabeli ispod.

## Šta treba unapred

Potreban je neko u porodici (ili prijatelj) kome terminal nije stran. Ostalo radi AI agent.

| Šta | Okvirni trošak (proverite aktuelne cene) |
|---|---|
| Adresa: besplatna `….workers.dev` ili, po želji, svoj domen na Cloudflare DNS-u | besplatno, odnosno oko 10–20 USD godišnje za domen |
| Cloudflare nalog | besplatan plan je dovoljan za porodicu |
| Supabase projekat (Cloud ili svoj server) | besplatan plan, ili Pro oko 25 USD mesečno |
| 1min.ai nalog sa kreditima ili Claude API ključ (bar jedan) | po 1min planu, odnosno po potrošnji |
| GitHub nalog i vaša **privatna** kopija ovog repoa (ne „Fork“) | besplatno |
| Računar sa macOS, Linux ili Windows WSL i Node 24 | besplatno |

Šta dobijate zavisi od ključa: **crtanje slika** radi samo uz 1min, a jačina **„Power“** za odrasle
samo uz Claude.

## Kako se postavlja

Otvorite repo u svom AI agentu za programiranje (Claude Code ili drugi) i recite:

> Instaliraj OAI

Isto znači i duže: „Postavi OAI za moju porodicu po `docs/reference/self-host-playbook.md`.“

**Napravite svoju privatnu kopiju, ne „Fork“.** Fork javnog repoa je i sam javan, a u
konfiguraciji su podaci vaše porodice. Tačni koraci su u vodiču (korak 2).

[Vodič za postavljanje](docs/reference/self-host-playbook.md) je napisan za agenta: on radi,
pita vas redom i proverava svaki korak, od praznih naloga do aplikacije na telefonu. Ključeve i
članove upisuje skripta, a ostale korake na Supabase-u i Cloudflare-u radite uz agenta ručno.
Lozinke i ključeve unosite sami, nikad u razgovor sa agentom. Postavljanje još niko nije prošao od
kraja do kraja na praznim nalozima, pa računajte na zastoje.

## Isprobavanje bez servera

```sh
pnpm install
VITE_MOCK_API=1 pnpm dev
```

Otvorite `http://localhost:5173`. Probni nalozi su `luka@`, `kid@`, `adult@`, `admin@` i
`inactive@example.test`, lozinka `local-dev-only`. Odgovori su lažni, a porodica i domen
`example.com` u ovom repou su izmišljeni.

## Za programere

```
PWA (Vite + React), servira je Cloudflare Worker
  └─ JWT ─> Supabase Edge Function oai-chat: proverava člana i plan, dodaje personu
              ├─ AI servis
              └─ Postgres, šema oai, row level security; slike u Storage
Cloudflare Cron ─> Edge Function oai-review (pregled za roditelje)
```

API ključevi ostaju na serveru, u Supabase Vault-u.

| Putanja | Šta je |
|---|---|
| `apps/web` | PWA (Vite, React, Tailwind, shadcn/ui) |
| `supabase` | migracije (šema `oai`) i Edge Functions |
| `packages/shared` | tipovi API ugovora (`docs/api-contract.md`) |
| `config` | instanca (ime, domen, modeli, cene) i persone |

Provere: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm build`, `pnpm e2e`. Komentari u
kodu pominju brojeve odluka i tiketa (`D-xxx`) iz razvoja; ti dokumenti nisu deo javnog repoa.

## Licenca

Besplatno za nekomercijalnu upotrebu, pod licencom
[PolyForm Noncommercial 1.0.0](LICENSE). Vidi [NOTICE](NOTICE) i
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Softver se daje bez garancije.
