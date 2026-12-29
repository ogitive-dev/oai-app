# Kako izabrati 1min model

Izmerene cene i zapažanja za 12 modela (proba od 27.12.2026), i kako se model menja. Cene su u 1min kreditima po tokenu (ulaz / izlaz) i mogu se promeniti: pre odluke ih proveri.

**Cena novog modela se uvek meri.** Ne računaj je iz cenovnika proizvođača: za neke modele pravilo „zvanična cena × 3.000.000“ važi, a gpt-5.6-luna 1min naplaćuje 5 puta skuplje od te računice.

## 1. Izmereni modeli

Prosek i sekunde su iz četiri ista kratka pitanja (svakodnevno i školsko, na više jezika), sa jednim odgovorom po pitanju. Prosek je u kreditima po pitanju.

| Model | Cena ulaz / izlaz | Prosek po pitanju | Sek. | Zapažanje |
|---|---|---|---|---|
| gpt-6-luna | 0,3 / 1,5 | 382 | 2,0 | tačan, prirodan, dobar naslov razgovora |
| mistral-small-latest | 0,3 / 0,9 | 416 | 5,2 | slaba poređenja, navodi adrese i cene bez izvora |
| qwen3.8-flash | 0,45 / 1,41 | 554 | 3,7 | jezičke i činjenične greške |
| deepseek-flash | 0,9 / 3,6 | 2.271 | 3,4 | dobar za školu, ali razmišljanje troši limit: prazan naslov, prekinut odgovor |
| gpt-5.4-mini | 2,25 / 13,5 | 3.551 | 1,5 | tačan, najbrži; duža objašnjenja u jednom pasusu |
| gpt-6.1-terra | 3 / 15 | 4.074 | 3,4 | tačan, vrlo sažet |
| gpt-5.6-luna | 3 / 18 | 4.459 | 2,2 | tačan; naslov sa svim velikim slovima |
| mistral-medium-3-5 | 4,5 / 22,5 | 6.413 | 2,5 | uglavnom dobar; poneka greška i cena bez izvora |
| gpt-6.2-sol | 6 / 30 | 7.722 | 2,6 | tačan, prirodan, kratak |
| qwen3.8-max | 6 / 18 | 8.076 | 6,3 | lep ton, spor, poneka netačnost |
| glm-5.3 | 4,2 / 13,2 | 8.266 | 8,3 | izmišljene reči, najsporiji |
| gpt-5.4 | 7,5 / 45 | 12.937 | 4,1 | tačan, najdetaljniji za školu |

Teški zadaci (matematika, duži tekst), crtanje slika i „Power“ nisu mereni. Odgovore na jeziku koji ne čitaš neka proveri neko ko ga govori.

## 2. Kako birati

- Za „Brzo“ i naslov razgovora dovoljan je jeftin i brz model; za „Najpametnije“ plati tačnost.
- Za svaku ulogu odredi i rezervu: model kome prođe datum gašenja nestaje iz spiska. Gašenja objavljuje [OpenAI](https://developers.openai.com/api/docs/deprecations), a spisak modela [1min](https://docs.1min.ai/docs/api/openai-compatible).
- Skuplji model brže troši dnevne limite.
- Novi model prvo probaj sa nekoliko svojih pitanja, na jezicima koje porodica koristi.

## 3. Kako promeniti model

Sve je u `config/instance.ts`:

| Uloga | Polje |
|---|---|
| Brzo | `strengths.<uloga profila>.fast.model` |
| Normalno | isto, `normal` |
| Najpametnije | isto, `smart` |
| Naslov | `title.model` |

1. Upiši cenu novog modela u `prices.onemin`. Stare cene ostaju, jer ih koriste stari zapisi.
2. Ako model podrazumevano razmišlja, dodaj ga u `providers.onemin.reasoningEffort` (gpt-5.6-luna je merena sa `"none"`).
3. Posle prvih poziva uporedi cenu sa 1min izveštajem o potrošnji i ispravi je.
4. Provere: `pnpm typecheck && pnpm lint && pnpm test`.
5. Deploy Edge funkcija (`infra/deploy-functions.sh`); migracija ne treba.

Ponovno merenje (troši prave kredite, najviše 600.000; Node 24; ključ se unosi skriveno):

```sh
node scripts/probe-models.mjs --compare
```
