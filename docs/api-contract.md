# API ugovor: `oai-chat`

> Tiket R07 (PLAN 3.1). Osnova: ADR-003, ADR-004, ADR-005 (jačina `power`, §11).
> **Tipovi su u [`packages/shared/src/index.ts`](../packages/shared/src/index.ts)**; web i Edge Function ih uvoze, ne prepisuju. Pri izmeni ugovora isti commit menja i tipove i ovaj dokument.

## 1. Uvoz

| Ko | Kako |
|---|---|
| Web (`apps/web`) | `import { … } from "@oai/shared"` |
| Edge Function | `import { … } from "../_shared/contract/index.ts"` |

`supabase/functions/_shared/contract` je **symlink** na `packages/shared/src`. Zato `packages/shared/src` nema zavisnosti, koristi samo relativne uvoze sa `.ts` i radi i u browseru i na Deno-u. `docker-host.sh` kopira sadržaj linka, a isto mora i deploy skripta (R11: `rsync -L` ili `tar -h`).

## 2. Zajedničko

- Adresa: `<SUPABASE_URL>` + `CHAT_FUNCTION_PATH` (`/functions/v1/oai-chat`).
- Header-i: `Authorization: Bearer <access token>`, `apikey: <anon key>`, a za `POST` i `Content-Type: application/json`. Klijent koristi `fetch`, ne `supabase.functions.invoke` i ne `EventSource`.
- CORS: dozvoljeni origin-i su `https://ai.example.com` i `http://localhost:5173`; metode `GET`, `POST`, `OPTIONS`; header-i `authorization`, `apikey`, `content-type`, `x-client-info`. CORS header-i idu i uz odgovore sa greškom i uz stream. Tuđi origin nema `Access-Control-Allow-Origin` (R11). `OPTIONS` (preflight) sa dozvoljenog origin-a je `204` (`Access-Control-Max-Age: 86400`), a sa tuđeg ili bez `Origin`-a `403` bez tela. Svaki odgovor ima `Vary: Origin`. CORS drži funkcija (`oai-chat/cors.ts`); lokalni gateway (Kong) ga prepisuje (`*`), pa se lokalno proverava direktno nad funkcijom (`chat-smoke`).
- **Redosled provera:** JWT (`auth.getUser`) → profil i `active` → (samo `POST`) telo i vlasništvo nad razgovorom i porukom → fiksna jačina profila (§11.5) → (samo `power`) pravo i USD plan → ključevi (1min, a za `power` i Claude; `kid` + `power` ne čita nijedan, §11). Funkcija radi sa `service_role`, pa vlasništvo proverava sama.
- **Bez automatskih retry-ja** ni na jednoj strani: svaki `POST` je nov, naplaćen poziv.
- Klijent nikad ne dobija ime modela, kredite, plan, 1min ni Claude ključ.

## 3. `GET`: kvota

Za trake „Danas“ i „Ovaj mesec“ pri otvaranju aplikacije i posle prekinutog odgovora. Ne troši ništa.

```
GET /functions/v1/oai-chat
→ 200  { "quota": Quota }        (QuotaResponse)
→ 401 / 403 / 502                (§6.1)
```

## 4. `POST`: poruka

**Deca i provajderi (D-050, V4-10).** Za `kid` profil se pre ijednog ključa i poziva proverava `allowsMinors` provajdera koji bi odgovorio (za `draw`: provajder crtanja). Sme ako je u katalogu `true` ili ga je vlasnik instance naveo u `accepted_for_minors` iz podešavanja instance (§10); inače: `meta`, pa `error` `MINORS_NOT_ALLOWED`; snima se samo korisnikova poruka, bez naplate. Naslov se tada pravi od reči pitanja, a `oai-review` ništa ne šalje i to upisuje u log.

### 4.1 Nova poruka (`NewMessageRequest`)
```json
{ "thread_id": null, "mode": "write", "strength": "normal", "message": "Zašto je nebo plavo?" }
```

| Polje | Pravilo |
|---|---|
| `thread_id` | UUID postojećeg razgovora ili `null` za nov |
| `mode` | `write` ili `draw` |
| `strength` | `fast`, `normal`, `smart` ili `power` (§11); obavezno i u `draw`, gde se ignoriše. Za `kid` server ne gleda poslatu jačinu: uzima `fixed_strength` (§11.5), inače `normal`, a `power` u `write` odbija. Profil sa `fixed_strength` dobija tu jačinu bez obzira na poslatu (§11.5) |
| `message` | Posle `trim()` najmanje 1, najviše `MAX_MESSAGE_LENGTH` = **4000** znakova (`string.length`). Server snima skraćen (trim) tekst |

### 4.2 „Pokušaj ponovo“ (`RetryRequest`)
```json
{ "thread_id": "…", "mode": "write", "strength": "normal", "retry_message_id": "…" }
```
- Ne šalje se `message`, a korisnikova poruka se **ne snima ponovo**. Istorija ka modelu se završava tom porukom (bez starog prekinutog odgovora).
- `retry_message_id` je `user_message_id` iz `meta` (ili `id` poruke iz `oai.messages`). Mora biti **poslednja korisnikova poruka** tog razgovora, i posle nje ne sme biti odgovor sa statusom `complete`. Inače `BAD_REQUEST` (zaštita od duple naplate).
- Stari prekinuti odgovor (`error` ili `stopped`) funkcija briše tek kad snimi nov. Ako nov pokušaj ne da ništa, stari ostaje. Red u `oai.usage` starog pokušaja ostaje uvek.
- `mode` se ne čuva u bazi: klijent šalje režim iz tog pokušaja, a posle ponovnog otvaranja aplikacije režim izabran u composer-u.
- Ako veza pukne **pre** `meta`, klijent ne zna da li je poruka snimljena. Prvo ponovo učita listu razgovora i poruke: ako je poruka tu, šalje `RetryRequest`, inače novu poruku.

Telo koje nije nijedan od ova dva oblika (pogrešan tip, `message` i `retry_message_id` zajedno) je `BAD_REQUEST`.

### 4.3 Šta server radi sa porukom (`write`)
Jačina (poslata ili fiksna, §11.5) → model (`config/models.ts`) → istorija: najviše ~10 poslednjih poruka sa tekstom (~3.000 tokena) → persona (dete sa `age_group`: paket + bezbednost + jezik + država, #86) → 1min stream sa `max_completion_tokens` ~800. Za `power` ide Claude stream (§11). Upstream se prekida posle ~110 s (D-020).

## 5. SSE odgovor

`200`, `Content-Type: text/event-stream`, `Cache-Control: no-cache`. Svaki događaj je `event: <ime>`, **jedan** red `data: <JSON>` i prazan red (`formatSseEvent`). Server sme da pošalje komentar (`: ping`); klijent ga ignoriše. Klijent mora da podnese događaj i UTF-8 znak presečen između dva paketa i da preskoči nepoznat događaj.

| Događaj | `data` | Kada |
|---|---|---|
| `meta` | `{ "thread_id", "user_message_id", "message_id" }` | Uvek prvi, pošto je korisnikova poruka snimljena. Pri retry-ju `user_message_id` = `retry_message_id`. `message_id` je unapred dodeljen ID odgovora; red ne postoji ako ništa nije nastalo |
| `delta` | `{ "text" }` | Samo `write`, 0 ili više; tekst se dodaje na prethodni |
| `image` | `{ "path" }` | Samo `draw`, tačno jednom, pre `done` |
| `done` | `{ "usage": Usage, "quota": Quota }` | Završni; šalje se tek pošto su odgovor i `oai.usage` snimljeni |
| `error` | `{ "code", "message" }` | Završni; `LIMIT_REACHED`, `MODEL_NOT_ALLOWED`, `MINORS_NOT_ALLOWED`, `UPSTREAM` ili `CONTENT_REFUSED` |

Tok ima **tačno jedan završni događaj**. Veza zatvorena bez njega je prekid: klijent prikazuje stanje greške sa „Pokušaj ponovo“.

```
event: meta
data: {"thread_id":"6f1c…","user_message_id":"a83b…","message_id":"c2d9…"}

event: delta
data: {"text":"Zato što "}

event: done
data: {"usage":{"tokens_in":412,"tokens_out":96},"quota":{"day_percent":36,"month_percent":52,"day_over":false,"month_warning":null,"renews_on":"2026-12-01"}}
```

### 5.1 `usage`
`{ "tokens_in", "tokens_out" }` ovog odgovora, iz `usage` provajdera (1min, za `power` Claude); za sliku su oba `0`. Krediti ostaju u `oai.usage` (formula iz RULES §2). UI ovo ne prikazuje; služi za testove i dijagnostiku.

### 5.2 `quota` (`Quota`)

| Polje | Tip | Značenje |
|---|---|---|
| `day_percent` | ceo broj ≥ 0 | Potrošeno danas u odnosu na dnevnu smernicu; može preko 100 (traka se seče na 100) |
| `month_percent` | ceo broj ≥ 0 | Potrošeno ovog meseca u odnosu na `monthly_plan`; može preko 100 |
| `day_over` | boolean | Dnevna smernica je potrošena |
| `month_warning` | `"near"` \| `"over"` \| `null` | `near`: od 80% plana; `over`: preko 100% |
| `renews_on` | `YYYY-MM-DD` | 1. sledećeg meseca (`{date}` u mikrokopiji); važi za oba plana |
| `power` | `QuotaShares`, opciono | Samo `adult` i `admin`: `day_percent`, `month_percent`, `day_over` i `month_warning` za USD plan jačine `power` (V04). Za `kid` ga nema |

Polja van `power` su uvek 1min plan.

**Računanje** (jedno mesto na serveru, isto za `GET` i `done`; D-016, D-030):
- Dan i mesec se računaju po zoni **`Europe/Belgrade`**. Zbrajaju se krediti iz `oai.usage`, a `plan` = `profiles.monthly_plan`.
- `dani` = broj dana do kraja meseca, računajući danas. `smernica` = `max(0, plan − potrošeno_pre_danas) / dani`.
- `day_percent` = `floor(potrošeno_danas × 100 / smernica)`, a `100` ako je smernica 0. `day_over` = `potrošeno_danas ≥ smernica`.
- `month_percent` = `floor(potrošeno_mesec × 100 / plan)`. `month_warning`: `over` ako je `potrošeno_mesec > plan`, inače `near` ako je `≥ 0,8 × plan`, inače `null`. Pragovi se računaju iz potrošenog iznosa, ne iz zaokruženog procenta.
- **USD plan (`power`):** ista računica, a `plan` = `profiles.monthly_usd_plan` (dolari, podrazumevano 20). Potrošnja je `tokens_in × cena_in + tokens_out × cena_out` po `CLAUDE_PRICES_USD` (`config/models.ts`) za svaki Claude red u `oai.usage`; USD se nigde ne upisuje. 1min redovi ne troše dolare, a Claude redovi imaju `credits = 0`, pa nijedan plan ne vidi potrošnju drugog (naslov posle `power` odgovora i dalje troši 1min kredite).

**Prikaz** (R16): boje trake (od 80% žuta, od 95% crvena) i tekstove bira klijent iz procenata. Toast za dnevnu smernicu ide samo kad `day_over` pređe iz `false` u `true` u odnosu na prethodno poznatu kvotu. `near` → Alert iznad composer-a, `over` → tekst umesto disclaimera.

Za 1min „Limit potrošen“ **nije** polje kvote: zna se samo iz `LIMIT_REACHED` (1min nema upit stanja). Klijent tada pamti blokadu do `renews_on` ili do ponovnog otvaranja aplikacije. `LIMIT_REACHED` na zahtev sa `power` blokira **samo `power`** (§11); server ga sam šalje kad je `power.month_percent ≥ 100`.

### 5.3 Šta instanca nudi i vrsta kvote (#92, #71)
`GET` vraća i `offer` (`Offer`), izračunat iz ključeva koji stvarno postoje za tog člana. Ni ključ ni njegov deo ne ide klijentu. Bez `offer` (starija funkcija) klijent nudi sve, kao danas.

| Polje | Značenje |
|---|---|
| `strengths` | Jačine za koje postoji provajder; `power` samo kome je dozvoljena. Ostale se ne prikazuju. Prazno: člana nema ko da odgovori |
| `draw` | Ima li ko da crta; `false`: „Nacrtaj“ se ne prikazuje |
| `review` | Samo `admin`: `false` znači da se dečje poruke **ne pregledaju** (nema provajdera kome smeju da se pošalju); administrator to mora da vidi |
| `models` | Samo `admin`: `false` znači da nema 1min ključa, pa nema ni izbora modela (#91) |
| `quota` | `credits` (kao do sada), `usd` ili `off` (`INSTANCE.quota`) |

- Cene u dolarima za sve plaćene modele računa `claudeMicroUsd` iz `config/models.ts` (i za „Porodicu“, iz tokena po modelu koje daje `family_overview`; pregled dečjih poruka tu nije uračunat, kao ni u kreditima).
- `usd`: `quota` polja su udeo `profiles.monthly_usd_plan` (svi plaćeni pozivi u dolarima), nema `quota.power`, a `LIMIT_REACHED` važi za sve jačine.
- `off`: nema ograničenja; procenti su 0, `day_over` `false`, `month_warning` `null`, a kvota se ne prikazuje.
- Zahtev za jačinu ili crtanje bez provajdera: `error` `MODEL_NOT_ALLOWED`, ništa nije poslato ni naplaćeno.
- Član se dodaje i bez 1min ključa: `oai.add_member(email, ime, uloga)`.

## 6. Greške

### 6.1 HTTP status + JSON `ChatError` (ništa nije snimljeno ni potrošeno)

| HTTP | `code` | Kada | Klijent |
|---|---|---|---|
| 401 | `UNAUTHORIZED` | Nema tokena ili ne važi | Osveži sesiju, inače login |
| 403 | `NO_ACCESS` | Nema profila ili `active = false` | Ekran „Nemaš pristup“ |
| 400 | `BAD_REQUEST` | Neispravno telo, preduga poruka, tuđ ili nepostojeći `thread_id`, nedozvoljen retry | Greška u razgovoru; poruka ostaje u composer-u |
| 405 | `BAD_REQUEST` | Druga metoda | — |
| 502 | `UPSTREAM` | Funkcija ne može da pripremi poziv ili snimi poruku (nema ključa, greška baze) | Greška u razgovoru, „Pokušaj ponovo“ |

Statusi su u `HTTP_ERROR_STATUS`. Odgovor koji nema ovakav JSON (npr. 502/504 od gateway-a) klijent tretira kao `UPSTREAM`, a mrežnu grešku (nema nikakvog odgovora) kao prekid veze. Ako je u tim slučajevima stanje nepoznato, važi poslednje pravilo iz §4.2.

**Veza se okrivljuje samo kad je pukla:** naslov `chat.error.title` („Veza je pukla“) ide uz mrežnu grešku, zatvoren stream bez završnog događaja i istek klijentovog roka. Kad je server odgovorio (HTTP greška ili `event: error`), prikazuje se samo `chat.error.body`, a u `draw` režimu `draw.error`.

### 6.2 `event: error` (korisnikova poruka je snimljena)

| `code` | Uzrok (RULES §1) | UI (`docs/copy.md`) |
|---|---|---|
| `LIMIT_REACHED` | 1min `429 insufficient_quota`; za `power` potrošen USD plan ili Claude krediti (§11.4) | `limit.*`, composer zaključan (za `power` samo ta jačina); bez praznog balona asistenta |
| `MODEL_NOT_ALLOWED` | 1min `404 model_not_found` | `chat.error.body` (bez naslova), u `draw` režimu `draw.error` |
| `UPSTREAM` | `401 invalid_api_key` i sve ostalo, stream bez `data: [DONE]`, istek ~110 s, neuspelo snimanje | `chat.error.body` (bez naslova), u `draw` režimu `draw.error` |
| `MINORS_NOT_ALLOWED` | `kid` profil i provajder koji ne sme da dobije dečji tekst (D-050, V4-10); ništa nije poslato ni naplaćeno | `chat.nominors.title` / `chat.nominors.body`, bez „Pokušaj ponovo“ |
| `CONTENT_REFUSED` | Filter provajdera teksta odbio zahtev (`400 content_policy_violation`, #85); ništa nije naplaćeno. Samo `write` | `chat.refused.kid` / `chat.refused.adult`, bez „Pokušaj ponovo“. Stariji klijent ga prikazuje kao `UPSTREAM`. Ako istorija ima pitanja bez odgovora, funkcija prvo pita još jednom bez njih (#87) |

`message` je tehnički tekst bez tajni i bez sirovog odgovora provajdera; korisnik ga ne vidi. Uzroci za `power` su u §11.4.

### 6.3 Log funkcije
Svaki neuspeo poziv upisuje jedan red: `oai-chat: profile <id>: <write|draw> <model> failed after <ms> ms: <code>: <poruka> [<detalj>]`. Detalj opisuje oblik 1min odgovora (HTTP status, `content-type`, `cf-mitigated`, `cf-ray`, `x-request-id`, mašinski kodovi i imena polja). Za Claude detalj ima samo `error.details.error_code` i `request-id` (status i `error.type` su u poruci), a bez odgovora ime greške. Odbijen `power` upisuje `oai-chat: profile <id>: power refused for role <role>`. Nikad: ključ, potpisana adresa slike, tekst pitanja ili tekst poruke provajdera.

## 7. Šta ostaje snimljeno

| Ishod | Korisnikova poruka | Odgovor (`oai.messages`) | `oai.usage` |
|---|---|---|---|
| HTTP greška (§6.1) | ne | ne | ne |
| `done` | da | `complete` | po `usage` provajdera (slika: fiksna cena; `power`: `credits = 0`) |
| Greška provajdera pre ikakvog teksta | da | nema reda | ne (nije naplaćeno; izuzetak: provajder je ipak javio `usage`) |
| Greška ili istek posle dela teksta | da | `error`, dotadašnji tekst | procena |
| Klijent prekinuo vezu („Stani“ ili mreža), ima teksta | da | `stopped`, dotadašnji tekst | procena |
| Prekid pre ikakvog teksta, a provajder je već pozvan | da | nema reda | procena |

- Procena = iz dužine poslatog ulaza i primljenog teksta, jer prekinut poziv ne vraća `usage`.
- Server ne razlikuje „Stani“ od pada mreže: oba su `stopped`. Posle „Stani“ klijent ne dobija `done`, pa kvotu osvežava sa `GET`.
- Korisnikova poruka bez ijednog odgovora (posle ponovnog otvaranja) znači neuspeo pokušaj: klijent nudi „Pokušaj ponovo“.
- `oai.messages.status`: korisnikove poruke su uvek `complete`; `stopped` prikazuje „Zaustavljeno“, `error` stanje greške.

## 8. Nov razgovor i naslov (R08/R09)

- `thread_id: null`: funkcija pravi razgovor (`title = null`) i vraća njegov ID u `meta`. Dok je naslov `null`, klijent prikazuje `chat.new_title`.
- Naslov: posle `done`, ako je `title` još `null`, funkcija ga pravi na `gpt-6-luna` (3–6 reči, jezikom profila `ui_locale`; duži odgovor modela seče se na 6 reči, a i od 1–2 reči se snima; ako odgovor nema nijednu reč, naslov su prve reči pitanja, najviše 6 i 80 znakova), upisuje poseban red u `oai.usage`, snima naslov i **tek onda zatvara vezu**. Nema posebnog događaja.
- Klijent završava odgovor već na `done`, nastavlja da čita do zatvaranja veze, pa ponovo učita listu razgovora.
- Neuspeo poziv za naslov (greška provajdera ili prekid) se ne prijavljuje klijentu: ostaje `null`, a pravi se posle sledećeg uspelog odgovora. Postojeći naslov se nikad ne prepisuje.

## 9. Nacrtaj (`mode: "draw"`, R10)

Tok: `meta` → (~10 s, korake prikazuje klijent sam) → `image` → `done`, ili `meta` → `error`. HTTP greške i pravila za „Pokušaj ponovo“ su ista kao u `write`.

- 1min Feature API (RULES §1): `n: 1`, `1024x1024`, `quality: "low"`, `output_format: "webp"`; prompt je tekst poruke, bez persone i bez istorije. `strength` se ignoriše.
- Funkcija odmah preuzima `aiRecord.temporaryUrl` (najviše 5 MiB, samo WebP) i snima fajl u `IMAGE_BUCKET` (`oai-images`) na `<owner_id>/<thread_id>/<message_id>.webp`. Redosled: `usage` → fajl → poruka → `image` → `done`. Sve zajedno ima isti rok od ~110 s.
- Odgovor u `oai.messages`: `content = ""`, `image_path` = ista putanja, status uvek `complete` (nepotpuna slika ne postoji, pa nema reda sa `stopped` ili `error`).
- `oai.usage`: jedan red po slici, model `gpt-image-2.5-flare`, tokeni 0, krediti `IMAGE_CREDITS` = 17.745 (`config/models.ts`). `done.usage` je `{ "tokens_in": 0, "tokens_out": 0 }`. Nov razgovor dobija naslov kao i u `write` (§8), iz teksta poruke.
- Klijent sliku preuzima prijavljenom sesijom: `supabase.storage.from(IMAGE_BUCKET).download(path)`. Pre brisanja razgovora briše njegove fajlove (ADR-004). Politike: aktivan član čita i briše samo fajlove u svom folderu; otprema i prepisivanje nisu dozvoljeni.
- Prekid veze pošto je 1min pozvan: nema reda odgovora, `usage` se upisuje po punoj ceni slike. Prekid koji funkcija primeti tek posle crtanja (lokalno za ~10 s) ostavlja snimljenu sliku, pa klijent prvo učita poruke (§4.2).
- Ako `done` ne može da se pošalje jer kvota ne može da se pročita, `image` je već poslat, a sledi `error`; slika je snimljena.

| Ishod 1min poziva | `code` | `usage` |
|---|---|---|
| Nedostatak kredita (`insufficient_quota` ili „insufficient credits“ u kodu, imenu ili poruci greške) | `LIMIT_REACHED` | ne |
| HTTP greška (osim 524), nema veze, zapis sa statusom `FAILURE` | `UPSTREAM` | ne |
| HTTP 524 (1min i dalje crta), `200` bez upotrebljivog zapisa | `UPSTREAM` | da |
| Preuzimanje ne uspe, fajl nije WebP ili je prevelik, snimanje fajla ili poruke ne uspe | `UPSTREAM`, nema reda odgovora | da |
| Istek ~110 s | `UPSTREAM` | da |
| `usage` ne može da se upiše | `UPSTREAM`, ništa se ne snima (može ponovo) | ne |

Format grešaka Feature API-ja: [docs.1min.ai](https://docs.1min.ai/docs/api/get-result) opisuje samo neuspelo generisanje (`200`, `aiRecord.status: "FAILURE"`). Odgovor kad ponestane kredita nije dokumentovan ni izmeren na pravom nalogu, zato se traži po tekstu.

## 10. Šta klijent čita direktno (nije deo funkcije)

Razgovore i poruke klijent čita kroz PostgREST (`db: { schema: 'oai' }`), uz RLS: `threads` (čitanje, `title`, brisanje), `messages` (samo čitanje, po `created_at`), `profiles` (čitanje, uklj. `fixed_strength`; menja samo `theme`). `oai.usage` ne može da čita; kvota dolazi samo iz §3 i §5.2.

Pregled dece (samo primalac): `summaries`, `reviews`, `rpc review_children`, `flagged_messages`; od V3-04 `rpc unread_urgent` (nepročitane hitne oznake), `rpc mark_thread_read(p_thread_id)` i `push_subscriptions` (član upisuje i briše samo svoje uređaje). Push nosi `{title, body, url, tag}`; `url` je `/?review=summary` ili `/?review=thread&thread=<id>&message=<id>` (`apps/web/src/review/target.ts`).

Ekran „Porodica“ (P01, samo aktivan `admin`, ostali dobijaju `42501`):
- `rpc family_overview()`: aktivni članovi sa `monthly_plan`, `monthly_usd_plan`, `review_enabled`, `fixed_strength`, `age_group`, `edited_age_groups` (uzrasti sa izmenjenim tekstom na jeziku člana, #88), i potrošnjom tekućeg meseca (Europe/Belgrade): `credits` (bez pregleda dece), `review_credits` (`purpose = 'review'`) i `tokens` (`[{model, tokens_in, tokens_out}]`; dolare računa klijent iz `config/models.ts`). Bez ijedne poruke, naslova ili oznake.
- `rpc update_kid(p_profile_id, p_review_enabled, p_monthly_plan, p_fixed_strength, p_age_group)`: menja samo aktivan `kid` profil; `22023` za drugi profil ili jačinu, `23514` za nepostojeći uzrast. `p_age_group` je `6-8`, `9-12`, `13-17` ili `null` (bez paketa); izostavljen ne menja ništa (stariji klijent). Raspon se čuva, datum rođenja nikad (#86).
- `rpc get_kid_prompt(p_profile_id)`: jedan red `{ age_group, locale, style, homework }` za paket i jezik deteta; `style` i `homework` su `null` dok tekst nije izmenjen (#88). Početni tekst i bezbednosna pravila klijent uzima iz `config/personas.ts` (`PACKS`, `PERSONAS["safety-…"]`).
- `rpc set_kid_prompt(p_profile_id, p_age_group, p_style, p_homework)`: čuva oba dela, svaki 1–1000 znakova i ne samo razmaci (`22023`, poruka bez teksta, da tekst ne bi ušao u log baze). `rpc reset_kid_prompt(p_profile_id, p_age_group)`: vraća početni tekst.
- Sve tri: samo aktivan administrator (`42501`), samo aktivan `kid` sa paketom, a `p_age_group` mora biti njegov sačuvani paket (`22023`). Tabela `oai.kid_prompts` nema pristup za članove.

### Podešavanja instance (#91)
Vrednosti porodice su u bazi (tabela `oai.settings`, jedan red, bez pristupa za članove), ne u kodu. Tipovi: `InstanceSettings`, `SettingsPatch`.
- `rpc contact_name()` → `text | null`: ime osobe kojoj se član javlja. Sme i `anon` (ekran prijave ga prikazuje). `null`: tekst ne imenuje nikoga. Ime se upisuje slobodno, pa ga UI piše samo u nominativu.
- `rpc get_settings()` → `InstanceSettings`: samo aktivan `admin` (`42501` ostalima).
- `rpc set_settings(p_patch jsonb)` → `InstanceSettings`: samo aktivan `admin`. Ključevi `contact_name`, `country`, `models`, `accepted_for_minors` (lista id-jeva provajdera); poslat ključ zamenjuje sačuvanu vrednost, `null` je briše. `22023` za nepoznat ključ, loš oblik, predug ili prazan tekst i model van `CHOOSABLE_MODELS` (`config/models.ts`).
- `models.fast|normal|smart` važe za sve uloge; izostavljena jačina koristi model iz `config/instance.ts`. Naslov i pregled dece prate `fast` samo ako je model u `HELPER_MODELS`. Izbor važi od sledeće poruke. `power` i crtanje su u kodu.
- Bez reda ili pre migracije: modeli iz `config/`, bez imena i bez pasusa o državi.

## 11. Jačina `power` (V03)

Odluka i razlozi: ADR-005. U UI je još niko ne nudi (V05).

### 11.1 Zahtev i tipovi
```ts
export const STRENGTHS = ["fast", "normal", "smart"] as const // nepromenjeno: StrengthPicker
export const POWER_STRENGTH = "power"
export const REQUEST_STRENGTHS = [...STRENGTHS, POWER_STRENGTH] as const
export type RequestStrength = (typeof REQUEST_STRENGTHS)[number]
// ChatRequestBase.strength: RequestStrength
```
`Strength` ostaje 1min lista. Web od V05 nudi `RequestStrength` (i `power`) samo profilima `adult` i `admin`.

### 11.2 Ko odgovara
| `mode` + `strength` | `adult`, `admin` | `kid` |
|---|---|---|
| `write` + `fast`, `normal`, `smart` | 1min | 1min, uvek `normal` |
| `write` + `power` | Claude (Anthropic Messages API) | `MODEL_NOT_ALLOWED` |
| `draw` + bilo koja | 1min | 1min |

- Pravo se proverava u funkciji (`oai.profiles.role`) i u bazi (`oai.get_claude_key` vraća ključ samo za aktivan `adult` ili `admin`), nikad samo u klijentu.
- `power` traži oba ključa: naslov razgovora uvek pravi 1min.
- Claude zahtev: model, `max_tokens` i `effort` iz `strengths.<uloga>.power` (`config/instance.ts`); persona ide u `system`; istorija je ista kao za 1min, bez vodećih poruka `assistant`.

### 11.3 Odgovor
SSE događaji (§5), `Usage` i kodovi grešaka se **ne menjaju**; `Quota` dobija samo opciono polje `power` (§5.2). Za `power` je `done.usage` iz Claude `usage`: `tokens_in` su svi ulazni tokeni, a `tokens_out` uključuje i razmišljanje modela. Razmišljanje se ne šalje klijentu, pa prvi `delta` može da kasni (veza se drži `: ping` komentarom). Red u `oai.usage` ima `credits = 0`, a USD plan se računa iz modela i tokena (§5.2). Klijent ne dobija ime modela, dolare ni Claude ključ.

### 11.4 Greške
| Ishod | Odgovor | Snimljeno |
|---|---|---|
| `kid` ili profil bez prava | `meta`, pa `error` `MODEL_NOT_ALLOWED`; nijedan ključ se ne čita, nema poziva | Korisnikova poruka; bez odgovora, `oai.usage` i naslova |
| Potrošen mesečni USD plan profila (`power.month_percent ≥ 100`) | `meta`, pa `error` `LIMIT_REACHED`; nijedan ključ se ne čita, nema poziva | Korisnikova poruka; bez odgovora, `oai.usage` i naslova |
| Nema Claude ključa (pre C0) ili 1min ključa | HTTP 502 `UPSTREAM`, kao za 1min ključ | Ništa |
| Potrošeni krediti ili limit potrošnje: 402 `billing_error` (i u stream-u), 429 `enforced_spend_limit_reached`, 400 „You have reached your specified…“ ili „credit balance is too low“ | `error` `LIMIT_REACHED` | Po §7 |
| 404 `not_found_error` (model nije dostupan) | `error` `MODEL_NOT_ALLOWED` | Po §7 |
| 401, privremeni 429, 529 ili `overloaded_error`, ostale greške, nema veze, prekinut stream (kraj bez `message_stop`), istek ~110 s, odbijen odgovor (`refusal`) | `error` `UPSTREAM` | Po §7 |

Nema retry-ja ni rezervnog modela. Oblik odgovora za potrošene kredite nije proveren do C0.

USD plan se proverava pre poziva, pa poslednji odgovor može da ga prekorači (do ~0,10 USD po istovremenom zahtevu). Ostale jačine i „Nacrtaj“ rade dalje.

**Otvoreno za V05:** klijent danas posle `LIMIT_REACHED` zaključava ceo composer (§5.2). Za `power` blokada treba da važi samo za tu jačinu.

### 11.5 Fiksna jačina po profilu (V06)
`oai.profiles.fixed_strength`: `null` (član bira) ili `fast`, `normal`, `smart`, `power`. Klijent je čita sa svojim profilom (§10) i od V07 ne nudi izbor kad nije `null`. Menja je `postgres` (Studio SQL), a za `kid` profil i admin kroz `oai.update_kid` (§10, P01):
```sql
update oai.profiles set fixed_strength = 'power' where email = 'ime@example.com'; -- null vraća izbor
```

| Profil | Jačina za `write` |
|---|---|
| `adult`, `admin` sa `fixed_strength` | Uvek ta, bez obzira na `strength` iz zahteva |
| `adult`, `admin` bez nje (`null`) | `strength` iz zahteva (§11.2) |
| `kid` | `fixed_strength` (`fast`, `normal`, `smart`; `null` i `power` = `normal`), bez obzira na `strength` iz zahteva; `power` u zahtevu se odbija (§11.2) |

- Zahtev se ne menja: `strength` je i dalje obavezno i mora biti jedna od četiri vrednosti.
- Fiksni `power` važi kao poslati: isti USD plan, ključevi i greške (§11.4). Nema prelaska na 1min kad je plan potrošen ili Claude ne radi.
- `draw` ide na 1min kao i do sada.
- Migracija postavlja `power` za sve postojeće `adult` profile; novi član počinje sa `null`.
