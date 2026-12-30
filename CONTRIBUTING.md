# Kako da učestvujete u razvoju OAI

Za korišćenje aplikacije ovaj dokument vam ne treba: krenite od [README.md](README.md). Ovde je
opisano kako da prijavite grešku, predložite ideju ili pošaljete izmenu koda.

## Dve različite kopije

| Šta želite | Kakva kopija | Zašto |
|---|---|---|
| Da koristite OAI u porodici | **privatna** kopija, ne „Fork“ | u podešavanjima su podaci vaše porodice |
| Da menjate kod za sve | **Fork**, samo za razvoj | Fork je javan i iz njega se šalje Pull Request |

U Fork nikad ne upisujte podatke svoje porodice, svoj domen ni ključeve. Imena i adrese u ovom repou
su izmišljeni i takvi treba da ostanu.

## Greška ili ideja

Otvorite Issue i napišite šta ste uradili, šta ste očekivali i šta se desilo. Uz grešku pomažu
verzija (piše pored logotipa u aplikaciji), uređaj i pregledač.

Issue je javan. Ne lepite razgovore dece, imena, adrese, ključeve ni snimke ekrana na kojima se to vidi.

**Bezbednosni propust ne prijavljujte kroz Issue.** Koristite „Report a vulnerability“ na kartici
„Security“ ovog repoa.

## Izmena koda

1. Za sve što je veće od sitne ispravke prvo otvorite Issue, da se dogovorimo pre nego što uložite vreme.
2. Napravite Fork i novu granu. Jedna grana je jedna izmena.
3. Za rad bez servera i bez ključeva:

   ```sh
   pnpm install
   VITE_MOCK_API=1 pnpm dev
   ```

   Probni nalozi su u [README.md](README.md).
4. Držite se pravila iz [CLAUDE.md](CLAUDE.md). Važe i za ljude i za AI agente:
   - tajne nikad u kodu, testovima, logovima ni commit-ima
   - baza: samo šema `oai`, RLS u istoj migraciji, postojeće migracije se ne menjaju
   - tekst u aplikaciji samo kroz i18n ključeve, na sva četiri jezika (`sr-Latn`, `sr-Cyrl`, `tr`, `en`)
   - vrednosti jedne porodice idu u `config/`, ne u kod
5. Dodajte red u [CHANGELOG.md](CHANGELOG.md) pod „Sledeća objava“, običnim rečima.
6. Pokrenite provere:

   ```sh
   pnpm typecheck
   pnpm lint
   pnpm test:unit
   pnpm build
   ```

7. Pošaljite Pull Request ka grani `main`. Napišite šta se menja i zašto, i kako ste proverili. Uz izmenu
   izgleda dodajte snimak ekrana sa telefona. Ako nešto niste mogli da proverite, na primer bazu, napišite
   i to.

Možete da koristite AI za pisanje koda. Pre slanja pročitajte izmenu: za nju odgovarate vi.

## Izmene koje traže više pažnje

OAI koriste deca. Zato se unapred dogovaramo o svemu što dira:

- bezbednosna pravila i instrukcije koje AI dobija za decu
- pregled dečjih poruka i obaveštenja roditeljima
- ko šta sme da vidi (prijava, RLS, čuvanje i brisanje razgovora)

Izmena koja slabi zaštitu dece ili od deteta krije da nadzor postoji neće biti prihvaćena.

## Šta se dešava posle

Vlasnik repoa pregleda Pull Request i odlučuje. Ovo je projekat iz slobodnog vremena, pa odgovor može
da potraje.

Razvoj se vodi u posebnom, privatnom repou, a ovaj se iz njega osvežava. Zato se prihvaćena izmena prvo
prenese tamo, a ovde stiže sa sledećom objavom, sa vašim imenom u commit-u. Pull Request se tada zatvara
uz vezu ka toj objavi, umesto da se spoji dugmetom „Merge“.

Ko redovno učestvuje može da dobije ulogu saradnika. I tada izmene idu kroz Pull Request.

## Licenca

OAI je pod licencom [PolyForm Noncommercial 1.0.0](LICENSE): besplatno za nekomercijalnu upotrebu. Slanjem
izmene potvrđujete da je smete podeliti i da se objavljuje pod istom licencom.
