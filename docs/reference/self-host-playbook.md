# Playbook: podigni OAI za svoju porodicu

Ovo je uputstvo za **AI agenta** (Claude Code ili drugi) koji podiže OAI za jednu porodicu. Osoba otvori repo i kaže: „Instaliraj OAI“ (ili „Podesi OAI za moju porodicu po `docs/reference/self-host-playbook.md`“). Obe rečenice znače: radi po ovom uputstvu od koraka 0. Agent vodi razgovor i menja konfiguraciju; osoba odgovara, klikće po tuđim nalozima i sama unosi tajne.

Put: prazni nalozi → baza i funkcije → web aplikacija na tvojoj adresi → aplikacija na telefonima. Svoj domen **nije obavezan**: radi i besplatna `workers.dev` adresa (korak 1). Računaj na nekoliko sati i na to da neki koraci danas traže ručni rad (vidi „Šta danas još ne može“ na kraju). Tajne i članove upisuje `scripts/setup/setup.mjs` (koraci 4, 6 i 7). Koraci se rade redom, od 1 do 13.

> Komande za Supabase i Cloudflare u ovom uputstvu **nisu probane od kraja do kraja na praznom nalogu**. Imena dugmadi u njihovim panelima se menjaju: ako se ne slažu, traži isto u njihovoj dokumentaciji i ne nagađaj.

## 0. Pravila za agenta

1. **Govori jezikom osobe.** Pitanja ispod prevedi. Jedno pitanje po koraku, uz predlog kad postoji razuman.
2. **Nijedna tajna ne ide u chat, repo ni istoriju komandi.** Tajne su: API ključevi (1min, Claude, drugi), lozinke, `service_role` ključ, lozinka baze, privatni VAPID ključ, tajna pregleda. Osoba ih sama unosi u web panel ili u interaktivni upit. Ako ih nalepi u chat: ne koristi ih, reci joj da ih odmah zameni.
3. Ne otvaraj `.env.local`, ne čitaj ekran SQL editora u kome je ključ i ne pokreći komande koje ispisuju tajnu.
4. Komande koje traže prijavu ili lozinku (`supabase login`, `supabase link`, `wrangler login`) pokreće osoba u svom terminalu.
5. Pre svega što troši novac ili se ne može vratiti (upis u bazu, deploy, DNS) reci šta će se desiti i sačekaj „da“.
6. Menjaj samo: `config/`, `apps/web/wrangler.jsonc` (preko `pnpm instance`), `docs/copy.md` i tekstove u `apps/web/src/i18n/messages.ts` (korak 4). Ako test pada samo zato što očekuje primer (`ai.example.com`, izmišljena imena), ispravi očekivanu vrednost u testu. Sve drugo: stani i reci.
7. Korak koji nije prošao proveru ne preskači.

**Reci osobi na početku:** OAI ne zabranjuje deci AI, nego im daje jedan AI pod nadzorom roditelja. Bez kontrole na uređaju (Family Link, Screen Time) dete lako koristi druge AI aplikacije. Deci treba otvoreno reći da roditelji mogu videti pregled razgovora. Ovaj kod **ne zamenjuje roditelja** i niko ne garantuje da model neće pogrešiti.

## 1. Nalozi i odluke

**Agent radi:** objasni tabelu.

| Šta | Zašto | Cena (okvirno, proveri aktuelnu) |
|---|---|---|
| GitHub nalog i **privatna** kopija repoa | Cloudflare gradi iz nje; konfiguracija sadrži imena članova porodice | besplatno |
| Domen na Cloudflare DNS-u (po želji) | svoja adresa, npr. `ai.tvojdomen.com`; bez njega adresa je `<worker>.<nalog>.workers.dev` | domen oko 10–20 USD godišnje; `workers.dev` je besplatan |
| Cloudflare nalog | web aplikacija i zakazani poslovi (Workers) | besplatan plan je dovoljan za porodicu |
| Supabase projekat | nalozi, baza, funkcije, Vault | besplatan plan (projekat se pauzira posle neaktivnosti) ili Pro, oko 25 USD mesečno |
| 1min.ai nalog i ključ **ili** Claude API ključ (bar jedan) | odgovori, naslovi, pregled dece; slike samo 1min | po planu, odnosno po potrošnji |
| Claude API ključ uz 1min (po želji) | jačina „Power“ za odrasle | po potrošnji |
| Računar sa macOS, Linux ili Windows WSL | build i komande | |

Claude ključ: model za „Power“ (Claude Opus 5.6) traži standardno čuvanje podataka od 30 dana; organizacija sa „zero data retention“ dobija grešku 400, osim ako joj je model posebno odobren.

**Pitanja:**
1. „Imaš li 1min.ai nalog sa kreditima, Claude API ključ, ili oboje?“ Bez ijednog **stani**. Bez 1min-a nema crtanja slika.
2. „Hoćete li aplikaciju na svom domenu (npr. `ai.tvojdomen.com`) ili na besplatnoj Cloudflare adresi?“ Uz svoj domen: „Da li je već na Cloudflare DNS-u?“ (vidi **Adresa** ispod).
3. „Supabase Cloud ili svoj Supabase server?“ Predlog: Cloud.
4. „Ko će koristiti OAI: koliko odraslih i dece, koliko deca imaju godina i kojim jezikom i pismom pišu?“ Podržano: srpski latinica, srpski ćirilica, turski, engleski.
5. „Ko je administrator (vidi i menja podešavanja porodice)?“
6. „U kojoj državi deca idu u školu?“

### Adresa

**Svoj domen:** kraća adresa i Cloudflare ga preporučuje za stalnu upotrebu. Mora biti na Cloudflare DNS-u istog naloga, a za izabranu adresu (npr. `ai.tvojdomen.com`) ne sme već postojati DNS zapis.

**Besplatna `workers.dev` adresa:** `<worker>.<nalog>.workers.dev`, npr. `oai.porodica.workers.dev`. Prvi deo je ime Workera (`worker` iz koraka 4; mala slova, brojevi i crtice), drugi je poddomen Cloudflare naloga. Osoba ga nalazi ovako: Cloudflare panel → **Workers & Pages** → **Your subdomain** (desno na pregledu). Na novom nalogu panel ga napravi sam ili traži da ga izabereš. Menja se dugmetom **Change**, i to **pre** postavljanja. Poddomen se vidi u adresi aplikacije, pa neka ne bude nešto što porodica ne želi da pokaže (npr. deo e-mail adrese).

Adresa se kasnije može promeniti, ali tada: korak 4 (`pnpm instance`), korak 8 (funkcije) i push, a na telefonima ponovo instalacija, prijava i obaveštenja.

### Tri rasporeda ključeva

Od odgovora na prvo pitanje zavisi nekoliko koraka. Aplikacija nudi samo ono za šta postoji ključ.

| | Samo Claude | Samo 1min | Oba |
|---|---|---|---|
| `quota` u `config/instance.ts` (korak 4) | `"usd"` (ili `"off"`, bez ograničenja) | `"credits"` | `"credits"` |
| Ključ odraslog i admina (korak 6 i 7) | zajednički `claude_key` | `onemin_key` za **svakog** | `claude_key` i `onemin_key` po članu |
| Deca | preko Claude-a, uz potvrdu vlasnika | samo ako vlasnik prihvati 1min; inače **bez dečjih profila** | preko Claude-a (bez `onemin_key`), ili preko 1min-a ako ga vlasnik prihvati |
| „Power“ za odrasle | da | ne | da |
| „Nacrtaj“ | ne | da | da |
| Izbor modela po jačini (korak 7b i 12) | ne | da | da |

**Provera:** imaš odgovore na svih šest. **Ako ne uspe:** pomozi da se otvori nalog koji nedostaje; ne idi dalje bez bar jednog AI ključa, adrese (svoj domen ili poddomen `workers.dev`) i Supabase projekta.

**Pre korišćenja za decu** osoba sama proverava uslove provajdera koje izabere (starosna granica, čuvanje podataka). Ne tvrdi da su u redu.

## 2. Računar i repo

**Agent radi:**
```sh
node -v                       # treba 24
corepack enable && pnpm -v
pnpm install
pnpm typecheck && pnpm test:unit
pnpm dlx supabase@2.95.4 --version
```
Koristi baš Supabase CLI 2.95.x: CLI 3.x odbija `supabase/config.toml`. Skripta iz koraka 6 traži da folder bude git repo (vidi niže). `psql` treba ako baza u koraku 6 ide preko `url`.

**Privatna kopija, ne Fork.** Fork javnog repoa je i sam javan, a u `config/` i `docs/copy.md` idu podaci porodice.

**Osoba radi:** na GitHub-u **New repository** → ime (npr. `oai-porodica`) → **Private** → bez README-a, licence i `.gitignore` → **Create**. Ne koristi dugme **Fork**. Agentu kaže ime naloga i repoa.

**Agent radi.** Folder mora biti klon javnog repoa (`git remote -v` ga pokazuje). Preuzet ZIP nema istoriju, pa se novija verzija ne može spojiti: tada prvo `git clone <ADRESA_JAVNOG_REPOA>`, `pnpm install`, i sve dalje radi iz klona.
```sh
git remote rename origin upstream
git remote add origin https://github.com/<NALOG>/<REPO>.git
```
Posle „da“: `git push -u origin main`. Prijavu na GitHub osoba radi sama. **Provera:** stranica repoa pored imena piše **Private**. Novije verzije se kasnije uzimaju sa `git pull --no-rebase upstream main`; u sukobu zadrži porodične vrednosti. Posle toga pročitaj `CHANGELOG.md` i uradi šta piše pod **Posle ažuriranja**.

**Provera:** testovi prolaze na neizmenjenom kodu. **Ako ne uspe:** ne menjaj kod; prikaži grešku i proveri verziju Node-a.

Po želji, probaj aplikaciju bez ikakvog servera: `VITE_MOCK_API=1 pnpm dev`, pa `http://localhost:5173` (lažni nalozi su u `README.md`).

## 3. Supabase projekat

**Osoba radi:** pravi projekat na supabase.com (region blizu porodice) i **lozinku baze** čuva u svom upravljaču lozinki. Iz podešavanja projekta uzima tri javne vrednosti i sme da ih da agentu: **Project URL**, **project ref** i **anon (publishable) ključ**. `service_role` ključ ne daje nikome; na Supabase Cloud-u ga funkcije dobijaju same.

**Self-hosted umesto toga:** treba server sa Supabase-om (Postgres 17, Vault, Storage, Edge Runtime), HTTPS adresa i neko ko njime upravlja. Ovo uputstvo ne pokriva njegovo postavljanje.

**Provera:** `curl -s -o /dev/null -w '%{http_code}\n' <PROJECT_URL>/auth/v1/health -H "apikey: <ANON>"` vraća `200`.

## 4. Konfiguracija porodice

**Pitanja, redom:**
1. „Kako se aplikacija zove?“ (predlog: `OAI`)
2. „Hoće li aplikaciju koristiti deca?“ Ako hoće, odmah posle ovoga radi **Deca i AI servisi** (ispod); upis ide u koraku 7b.

**Agent radi:**
- `config/instance.ts`: `name`, `domain` (bez `https://`; svoj domen ili cela `<worker>.<nalog>.workers.dev`), `worker` (ime Workera; uz `workers.dev` mora biti prvi deo adrese), `supabaseUrl` i `quota`. Zatim `pnpm instance`, koji ime i adresu upiše u `apps/web/wrangler.jsonc` (za `workers.dev` bez rute i sa `workers_dev: true`); CORS i deploy skripta čitaju iste vrednosti. `quota` upiši po tabeli iz koraka 1, ali **tek posle provere ispod**. Kontakt, država, modeli i provajderi za decu nisu u kodu nego u bazi (korak 7b). `prices` diraj samo kad menjaš model.
- `config/personas.md`: ton i pravila po ulozi, jeziku i uzrastu (paketi 6–8, 9–12, 13–17). Prilagodi državu i primere, **bezbednosne pasuse ne slabi**. Pokaži roditelju tekstove za njegovu decu i traži odobrenje. `config/review-prompt.md` pominje uzrast deteta; prilagodi ga.

```sh
pnpm instance
pnpm personas && pnpm format
pnpm typecheck && pnpm lint && pnpm test:unit && pnpm build
node scripts/setup/setup.mjs check
```
**Provera:** sve komande prolaze, a `check` svuda kaže `ok` (`note` za `psql` smeta samo ako ga koristiš). **Ako ne uspe:** test obično imenuje red koji se ne slaže.

Ako je raspored **samo Claude**, sada promeni `quota` i pokreni `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm build`.

Commit posle provere; `.env.local` i ključevi ne idu u git. Zatim, posle „da“, `git push` u privatni repo iz koraka 2: Cloudflare (korak 9) gradi ono što je na GitHub-u, a ne ono što je na računaru.

### Deca i AI servisi

**Dečji tekst ide samo provajderu koji to dozvoljava** (`allowsMinors` u `config/instance.ts`) ili ga je vlasnik sam prihvatio u podešavanjima instance (`accepted_for_minors`, korak 7b). Claude to dozvoljava uz zaštite (odgovori i pregled poruka, bez crtanja). 1min za decu je podrazumevano isključen. Ako dete nema nijednog dozvoljenog provajdera sa ključem, dobija „Ovo još nije uključeno za decu“, a poruke dece se ne pregledaju.

> **Dečji 1min ključ isključuje Claude za to dete.** Dete koje u koraku 7 dobije `onemin_key` baza vodi preko 1min-a i ne daje mu Claude ključ. Zato detetu upiši `onemin_key` **samo ako je vlasnik prihvatio 1min**; inače polje ostaje prazno.

**Ako postoji Claude ključ,** pre nego što se napravi ijedan dečji profil (korak 7) pitaj vlasnika: „Sa Claude ključem deca dobijaju odgovore od Claude-a. Uslovi: https://support.claude.com/en/articles/9307344. Da li potvrđuješ da praviš dečje profile?“ Vlasnik sam čita uslove i odlučuje. Na „ne“ dečji profil se ne pravi preko Claude-a.

**Ako postoji 1min ključ** i vlasnik želi da deca koriste 1min:

1. Pokaži vlasniku za 1min: ime, `allowsMinors` i link na uslove iz komentara uz provajdera u `config/instance.ts`.
2. Vlasnik **sam čita uslove** i odlučuje. Ne tumači ih umesto njega, ne preporučuj i ne predlaži odgovor.
3. Pitaj: „Da li prihvataš da dečji tekst ide provajderu 1min?“ Tek na izričito „da“ u koraku 7b dodaj `"accepted_for_minors": ["onemin"]`. **Nikad to ne dodaj sam**, ni zato što bez toga nešto ne radi.

**Ako vlasnik ne prihvati 1min,** deca koriste AI samo preko Claude ključa (ako ga ima), a odrasli normalno. Bez Claude ključa dečji profili se ne prave. Reci to jasno i ne traži zaobilazno rešenje.

Provajder neke jačine, naslova ili pregleda koji nema ključ (ili ne sme da dobije dečji tekst) zamenjuje se redom iz `INSTANCE.fallbacks`; za Claude: Haiku za „Brzo“, naslove i pregled, Sonnet za „Normalno“, Opus za „Najpametnije“.

## 5. Baza

**Agent radi:** nabroji fajlove iz `supabase/migrations` i kaže da menjaju samo šemu `oai` i prave privatni Storage bucket za slike. Čeka „da“.

**Osoba radi** (svoj terminal, redom):
```sh
pnpm dlx supabase@2.95.4 login
pnpm dlx supabase@2.95.4 link --project-ref <PROJECT_REF>   # pita lozinku baze
pnpm dlx supabase@2.95.4 db push                            # pokaže listu, potvrdi
```
**Nikad** `--include-seed`, `db reset --linked` ni `config push`: `supabase/seed.sql` pravi test naloge sa javno poznatom lozinkom, a `config push` bi poslao lokalna podešavanja.

Self-hosted: svaki fajl iz `supabase/migrations`, redom po imenu, samo jednom: `psql -h <host> -U postgres -d postgres -v ON_ERROR_STOP=1 -1 -f <fajl>` (lozinku pita `psql`).

Zatim, u panelu (tek posle migracija):
- Data API → **Exposed schemas**: dodaj `oai`. (Self-hosted: `PGRST_DB_SCHEMAS`, dodaj, ne briši postojeće.)
- Authentication: **isključi** „Allow new users to sign up“. Prijava e-mailom i lozinkom ostaje uključena.

**Provera (SQL editor):**
```sql
select tablename, rowsecurity from pg_tables where schemaname = 'oai';
```
Ima redova i svaki ima `rowsecurity = true`. **Ako ne uspe:** ne ponavljaj napamet migraciju koja je delom prošla; prikaži grešku (bez lozinke) i nastavi od fajla koji nije prošao.

## 6. Tajne

Upis u bazu radi skripta u koraku 7, zajedno sa članovima: tajnu za pregled i VAPID ključeve pravi sama, a ključeve koje ima samo osoba uzima iz lokalne datoteke.

**Agent radi:** `node scripts/setup/setup.mjs init` napravi praznu `.env.setup.json` (git je ne prati, izvoz je ne nosi). Od ovog trenutka agent je **ne otvara i ne ispisuje**.

**Osoba radi**, u svom editoru:
- `database`: jedno od `url` (Supabase panel → Connect → Session pooler, sa lozinkom baze; traži `psql`), `ssh` (self-hosted server) ili `docker` (lokalni kontejner);
- `service_role_key` (Project Settings → API Keys), koji ostaje samo u toj datoteci;
- `claude_key` po tabeli iz koraka 1 (prvo mesečni limit u Anthropic konzoli), `provider_keys` za ostale, npr. `{ "openrouter": "…" }` (tada i jačina u `config/instance.ts`; taj put nije proban na produkciji).

## 7. Članovi porodice

**Za dete:** samo posle vlasnikove izričite potvrde iz **Deca i AI servisi** (korak 4).

**Pitanje za svakog člana:** „Ime za prikaz, e-mail za prijavu, dete ili odrasli, jezik i pismo, a za dete i uzrast (6–8, 9–12, 13–17).“ E-mail može biti i adresa deteta koju roditelj kontroliše; aplikacija ne šalje poštu.

Uloge: `admin` (odrasli koji upravlja porodicom), `adult`, `kid`. Jezici: `sr-Latn`, `sr-Cyrl`, `tr`, `en`.

**Osoba radi**, u `members`, po jedan unos za svakog (šablon ima jedan, ostale kopira): `email`, `name`, `role`, `locale`, `age_group` (samo dete), `password` (najmanje 6 znakova; čuva je roditelj), `onemin_key` (po tabeli iz koraka 1; za dete samo po pravilu iz **Deca i AI servisi**; prvo mesečni limit u 1min-u), `monthly_plan` i `review_recipient` (`true` za roditelja koji dobija pregled, za dete uvek `false`). Ako ima dece, van `members` postavlja i `children_confirmed: true`.

`monthly_plan` su krediti i važi uz `quota` `"credits"`. `monthly_usd_plan` je mesečni plan u dolarima (uz `"usd"`, i za „Power“); prazno znači 20 USD. To je jedina postojeća vrednost koju ponovno pokretanje menja, kada je u datoteci upišeš drugačije. `run` bez `--apply` upozorava (`WARNING`) kad dete gubi Claude zbog 1min ključa ili neće imati nijednog provajdera; reci to vlasniku.

**Agent radi:**
```sh
node scripts/setup/setup.mjs run            # samo pokaže šta bi uradila i gde
node scripts/setup/setup.mjs run --apply    # posle „da“
node scripts/setup/setup.mjs status         # imena tajni i članovi
```
Ponovno pokretanje ne duplira i, osim `monthly_usd_plan` iz datoteke, ne menja ništa postojeće; ključ se menja samo uz `--replace-keys`, a lozinke, tajnu za pregled i VAPID skripta nikad ne menja. Na kraju ispiše **javni** VAPID ključ; `review_secret` za korak 9 osoba čita iz datoteke. Zapiši javni ključ, treba u koraku 9. Posle koraka 9 osoba briše `.env.setup.json` ili je premešta u upravljač lozinki.

**Ako ne uspe:** popravi ono što poruka kaže i pokreni ponovo; urađeni koraci se preskaču.

Gašenje pristupa: `select oai.set_active('<email>', false);`, pa po potrebi Ban u Authentication.

Ako je dete greškom dobilo 1min ključ (SQL editor): `delete from vault.secrets where name = 'oai_onemin_' || (select id from oai.profiles where email = 'dete@example.com');`

**Ručno, ako skripta ne može do baze** (SQL editor; osoba upisuje vrednosti, pa briše upit):
```sql
select oai.set_claude_key('<CLAUDE_KEY>');
select vault.create_secret('<NASUMIČNA_VREDNOST_40+>', 'oai_review_secret');
-- VAPID: node scripts/oai/vapid-sql.mjs | pbcopy   (Linux: xclip -sel clip)
-- član: prvo Authentication → Add user (Auto Confirm), pa
select oai.add_member(p_email => 'ime@example.com', p_display_name => 'Ime', p_role => 'adult',
  p_onemin_key => null, p_ui_locale => 'sr-Latn');   -- za dete i p_age_group => '9-12'
update oai.profiles set review_recipient = true where email = 'roditelj@example.com';
```

## 7b. Podešavanja porodice

Kontakt za pomoć, država i škola dece, modeli po jačini i provajderi prihvaćeni za decu čuvaju se u bazi (`oai.settings`), ne u kodu. Izmena važi od sledeće poruke, **bez deploy-a**. Modele za „Brzo“, „Normalno“ i „Najpametnije“ admin bira i u aplikaciji (**Porodica** → **Modeli**); ostalo ide kroz `scripts/settings.mjs`.

**Pitanja, redom:**
1. „Kome se član javlja kad nešto ne radi?“ Slobodno ime ili reč, u nominativu; aplikacija piše „Za pomoć je tu: …“.
2. „U kojoj državi deca idu u školu i koje mere i novac koriste?“
3. Samo ako postoji 1min ključ: „Predlažem postojeće modele po jačinama. U redu?“

**Agent radi:** pripremi `oai-settings.json` **van repoa** (npr. `../oai-settings.json`), da ne uđe u git. `country` ima po jeziku tekst za `6-12` i `13-17`; to je poslednji pasus dečjeg prompta. `accepted_for_minors` dodaje samo po pravilu iz **Deca i AI servisi**.
```json
{
  "contact_name": "Ime",
  "country": { "sr-Latn": { "6-12": "Dete živi u …", "13-17": "Tinejdžer živi u …" } }
}
```

**Osoba radi**, sa admin nalogom (lozinku kuca sama):
```sh
export OAI_SUPABASE_URL=<PROJECT_URL> OAI_SUPABASE_ANON_KEY=<ANON_KEY> OAI_ADMIN_EMAIL=<e-mail admina>
node scripts/settings.mjs set ../oai-settings.json
```
**Provera:** `node scripts/settings.mjs get` pokazuje upisane vrednosti. Za izbor 1min modela pročitaj `docs/reference/1min-models.md`; `prices` u `config/instance.ts` diraj samo kad dodaješ model, a **cena novog modela se uvek meri** u 1min izveštaju o potrošnji.

## 8. Edge Functions

**Agent radi:** kaže da se postavljaju `oai-chat` i `oai-review` i čeka „da“.

**Supabase Cloud** (posle `login` iz koraka 5). `--stage` pravi po jedan samostalan folder po funkciji, sa deljenim kodom i konfiguracijom:
```sh
STAGE=$(mktemp -d)
infra/deploy-functions.sh --stage "$STAGE/supabase/functions"
cp supabase/config.toml "$STAGE/supabase/"
for f in oai-chat oai-review; do
  pnpm dlx supabase@2.95.4 functions deploy "$f" --project-ref <PROJECT_REF> --no-verify-jwt --workdir "$STAGE"
done
```
`--no-verify-jwt` je namerno: funkcije same proveravaju prijavu. Posle svake izmene u `config/` ponovi ceo blok (podešavanja iz 7b to ne traže).

**Self-hosted:** posle „da“ osoba pokreće `OAI_SSH_HOST=<ssh ime> infra/deploy-functions.sh`. Skripta pretpostavlja Supabase u `/root/supabase-project` i kontejner `supabase-edge-functions`, restartuje ga (utiče na sve funkcije na serveru) i proverava CORS za `domain` iz `config/instance.ts`; adresu Supabase-a čita iz `supabaseUrl`. Worker timeout mora biti 150 s.

Ako skripta ispiše `WARNING: the gateway in front of the functions answers CORS for every site`, prolaz ispred funkcija (gateway tvog servera) sam odgovara na CORS za svaki sajt. Funkcije su postavljene i ništa ne treba ponavljati; prijava i dalje štiti funkciju (bez nje vraća 401). Red sa `FAIL` je i dalje prava greška.

**Provera:**
```sh
curl -s -o /dev/null -w '%{http_code}\n' <PROJECT_URL>/functions/v1/oai-chat     # 401
curl -s -o /dev/null -w '%{http_code}\n' <PROJECT_URL>/functions/v1/oai-review   # 401
```
**Ako ne uspe:** 404 znači da funkcija nije postavljena; 500 pogledaj u logovima funkcije (panel → Edge Functions → Logs).

## 9. Cloudflare

**Agent radi prvo:** proveri da GitHub ima porodičnu konfiguraciju, inače Cloudflare gradi primer.
```sh
git fetch origin
git diff origin/main -- config apps/web/wrangler.jsonc   # prazno
git show origin/main:config/instance.ts | grep 'domain:' # adresa porodice, ne ai.example.com
```
Ako nije tako: commit, pa posle „da“ `git push`.

**Osoba radi:** uz svoj domen prvo proveri da je na Cloudflare DNS-u i da za izabranu adresu **ne postoji** DNS zapis; uz `workers.dev` nema šta da podešava na DNS-u. Zatim: Workers & Pages → Create → Import repository → njen privatni repo (pristup samo tom repou).

| Polje | Vrednost |
|---|---|
| Ime Workera | `worker` iz `config/instance.ts` |
| Production branch | `main` |
| Root directory | `apps/web` |
| Build command | `pnpm install --frozen-lockfile && pnpm build` |
| Deploy command | `npx wrangler deploy` |

Build variables (sve su javne): `SKIP_DEPENDENCY_INSTALL=1`, `VITE_SUPABASE_URL=<PROJECT_URL>`, `VITE_SUPABASE_ANON_KEY=<ANON>` (**nikad** `service_role`), `VITE_DB_SCHEMA=oai`, `VITE_OAI_VAPID_PUBLIC=<javni ključ iz koraka 7>`.

Posle prvog deploy-a, Worker → Settings → Variables and Secrets, dva **Secret** unosa:
- `OAI_REVIEW_URL` = `<PROJECT_URL>/functions/v1/oai-review`
- `OAI_REVIEW_SECRET` = vrednost iz koraka 6 (`review_secret` iz `.env.setup.json`; lepi je osoba)

U zoni ne uključuj ubacivanje skripti (Web Analytics auto-inject, Rocket Loader): bezbednosna zaglavlja ih blokiraju. Detalji zaglavlja se prave sami pri build-u.

**Provera** (`<domen>` je vrednost `domain`, u oba slučaja):
```sh
curl -sI https://<domen>/t/test | head -1     # 200
curl -s https://<domen>/version.json          # {"commit":"…","version":"v1.DDMM.n"}
```
Vremenska zona `Europe/Belgrade` je upisana u kod (kvote, sažetak, verzija); ne menja se podešavanjem. Verzija je dan poslednjeg commit-a i redni broj commit-a tog dana (po beogradskom vremenu); ista se vidi u aplikaciji pored ikonice. Zakazani poslovi (pregled na 15 minuta, nedeljni sažetak nedeljom u 19 h po Beogradu, brisanje starog noću) vide se ovako: Cloudflare → **Workers & Pages** → Worker → **Settings** → **Trigger Events** → **View events**. Poslednji `*/15` (pregled dečjih poruka) mora biti **Success**; kod tek napravljenog Workera prvi zapis može da se pojavi tek posle 30 minuta.

**Ako ne uspe:** build pada zbog imena Workera ako se razlikuje od `wrangler.jsonc`; svoj domen pada ako već postoji DNS zapis; `workers.dev` adresa koja ne odgovara: proveri poddomen u panelu i `workers_dev: true` u `wrangler.jsonc` (prvi put sačekaj minut, greška 523 tada prolazi); `answered HTTP 401` u zakazanim poslovima znači da tajne u Vault-u i Cloudflare-u nisu iste.

## 10. Završna provera

**Pre toga:** korak 7b je upisan.

**Osoba radi** na `https://<domen>`: prijavi se, pošalje jedno kratko pitanje na „Brzo“, vidi da odgovor stiže deo po deo, da razgovor dobija naslov, zatvori i ponovo ga otvori, pa obriše. Zatim isto sa dečjim nalogom: pitanje na njegovom jeziku i da li ton odgovara uzrastu.

Po želji automatski, sa posebnim `admin` nalogom na `sr-Latn` (troši malo kredita). Lozinku kuca osoba, da ne ostane u istoriji:
```sh
pnpm --filter web exec playwright install chromium
read -r OAI_SMOKE_EMAIL; read -rs OAI_SMOKE_PASSWORD; export OAI_SMOKE_EMAIL OAI_SMOKE_PASSWORD
E2E_BASE_URL=https://<domen> pnpm e2e:smoke
unset OAI_SMOKE_EMAIL OAI_SMOKE_PASSWORD
```
**Ako ne uspe:** „Ovo još nije uključeno za decu“ kod dečjeg naloga, ili pregled dečjih poruka koji ne radi (u logu `oai-review`: `does not allow minors`), znači da provajder nije u `accepted_for_minors`: vrati se na **Deca i AI servisi** (korak 4) i upiši po koraku 7b; ako deca treba da idu preko Claude-a, proveri da dete nema 1min ključ (korak 7). Poruka o ključu znači pogrešan 1min ključ (korak 7); greška mreže ili CORS u konzoli browsera znači da `domain` u `config/instance.ts` nije tačan ili funkcija nije ponovo postavljena. Self-hosted gateway ume sam da odgovara na CORS.

## 11. Telefoni

**Pitanje:** „Koji telefon ima svaki član?“
- **iPhone/iPad:** otvori adresu u **Safari-ju** → Podeli → **Dodaj na početni ekran**. Otvori sa ikonice i **tek tada** se prijavi (prijava iz Safari-ja ne važi u instaliranoj aplikaciji).
- **Android:** otvori u **Chrome-u** → **Instaliraj** (baner ili meni ⋮).
- **Mac:** Safari → File → Add to Dock. **Windows:** ikona za instalaciju u adresnoj traci.

**Obaveštenja** (samo roditelji iz koraka 7): u instaliranoj aplikaciji otvori **Pregled dece** → **Uključi obaveštenja** → Dozvoli. Na iOS-u rade samo iz instalirane aplikacije (iOS 16.4 ili noviji).

**Provera:** aplikacija se otvara sa ikonice bez trake browsera i ostaje prijavljena.

## 12. Šta roditelj podešava u aplikaciji

Administrator, ekran **Porodica**: modeli po jačini (samo uz 1min), potrošnja, mesečni plan (samo uz `quota` `"credits"`), jačina za dete, uključen pregled poruka i **Paket** po uzrastu. Uz paket, **Izmeni tekst** menja kako AI piše i kako pomaže oko domaćeg; bezbednosna pravila se vide, ali se ne mogu menjati. Pregled razgovora dece je na ekranu **Pregled dece**; to je pomoć za razgovor sa detetom, ne garancija da će sve biti uočeno.

## 13. Posle podizanja

- **Novi član:** korak 7. Ako je `.env.setup.json` obrisan, prvo `init`, pa `database`, `service_role_key` i samo novi član.
- **Novi ključ:** napravi nov, upiši ga (korak 6 ili 7), pa stari obriši kod provajdera.
- **Novija verzija koda:** posle povlačenja pročitaj `CHANGELOG.md` i uradi šta piše pod **Posle ažuriranja**; prvo nove migracije (korak 5), zatim funkcije (korak 8), pa push za web.
- **Rezervna kopija:** proveri šta tvoj Supabase plan čuva; besplatan plan ne računaj kao kopiju.

## Šta danas još ne može

Reci osobi, ne preskači:
- **Ništa od ovoga nije probano od kraja do kraja na praznom Supabase i Cloudflare nalogu.** Skripta `setup.mjs` je proverena testovima, ne na pravom Supabase Cloud projektu.
- Skripta upisuje samo tajne i članove; baza, funkcije i Cloudflare (koraci 5, 8 i 9) su ručni.
- Besplatna `workers.dev` adresa nije probana na pravom nalogu.
- Slike crta samo 1min. Claude ključ daje „Power“ samo odraslima.
- Dete ne može istovremeno imati 1min ključ i koristiti Claude.
- Kvalitet pregleda dečjih poruka na srpskom sa `claude-haiku-5-5` nije proban.
- Dan i mesec za kvote, nedeljni sažetak i verzija računaju se po vremenskoj zoni `Europe/Belgrade`.
- Testovi baze (`pnpm test:db`) traže lokalni Supabase i Docker: `scripts/oai/docker-host.sh` je pisan za Docker na drugoj mašini (`OAI_DOCKER_SSH`) ili lokalno (`OAI_DOCKER_LOCAL=1`). Za postavljanje nisu potrebni.
- Nema registracije, reseta lozinke mejlom ni Google prijave: lozinku menja roditelj u panelu.
