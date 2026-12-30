# Šta se promenilo u OAI

Najnovije je na vrhu. Svaka stavka kaže šta se promenilo i šta to znači za porodicu. Broj na kraju je zadatak u kome je urađena.

Verzija pored logotipa u aplikaciji sadrži datum: `v1.2912.8` je osma izmena od 29.12. Po tom datumu ovde nađeš šta je u njoj.

**Kako se piše:** svaka izmena dodaje red pod „Sledeća objava“, u odgovarajuću grupu: **Novo**, **Promenjeno**, **Popravljeno**, **Bezbednost** ili **Ispod haube** (ono što porodica ne primećuje). Jedna do dve rečenice, običnim rečima: šta je bilo, šta je sada. Ako posle ažuriranja treba nešto uraditi, to piše pod **Posle ažuriranja**. Bez imena, ključeva i adresa. Pri objavi „Sledeća objava“ dobija datum.

## Sledeća objava

## 30.12.2026, treća objava

**Novo**
- Uputstvo za one koji žele da prijave grešku, predlože ideju ili pošalju izmenu koda (`CONTRIBUTING.md`). (#104)

**Promenjeno**

- U pregledu dečjeg razgovora poruka da je dete obrisalo razgovor sada je narandžasto obaveštenje na vrhu, vidljivo i kad je razgovor dugačak. (#103)

**Ispod haube**
- Na vrhu README fajla sada je slika aplikacije.

## 30.12.2026, druga objava

**Promenjeno**
- Jačina „Power“ sada koristi noviji model, Claude Opus 5.6, po istoj ceni. (#102)

**Posle ažuriranja**
- Ponovo objavi funkcije. Migracije nema. (#102)

## 30.12.2026

**Popravljeno**
- Na nekim sopstvenim serverima postavljanje funkcija je javljalo grešku iako je uspelo. Sada ispiše upozorenje i završi kako treba, a prave greške i dalje zaustavljaju postavljanje. (#101)

## 29.12.2026, druga objava

**Promenjeno**
- Uz upozorenje „Provera odbijena“ sada piše da automatska provera nije mogla da oceni poruku. Ranije je pisalo da ju je odbila, što nije uvek bilo tačno. (#100)

**Popravljeno**
- Kad AI pri pregledu dečje poruke vrati nerazumljiv odgovor, pita se još jednom. Ako ni tada ne uspe, roditelj poruku vidi kao neproverenu. Ranije je mogla ostati nepregledana. (#99)
- Ako obaveštenje o nedeljnom sažetku ne stigne ni na jedan uređaj, šalje se ponovo iste večeri. (#99)
- Roditelj koji pregleda dečje razgovore video ih je i u svom spisku razgovora. Sada su u spisku samo njegovi, a dečji se i dalje čitaju u „Pregledu dece“. (#100)
- Nedovršena poruka, izabrana jačina i režim gubili su se posle odlaska u „Porodica“ ili „Pregled“. Sada ostaju dok je aplikacija otvorena. (#100)
- U veoma dugom razgovoru (više od 1000 poruka) najnovije poruke mogle su da ne budu prikazane. Sada se prikazuju najnovije, a najstarije se izostavljaju. (#100)
- Uz mnogo sačuvanih razgovora aplikacija je nepotrebno radila dok odgovor stiže. Sada je to rasterećeno. (#100)
- Korisnici čitača ekrana sada u pregledu čuju celu oznaku poruke (hitno, razlog, datum) i dobijaju obaveštenje kad odgovor stigne. (#100)

**Bezbednost**
- Slike koje deca nacrtaju sada se čuvaju isto kao i njihovi razgovori. (#99)

**Ispod haube**
- Uklonjen je kod koji se više ne koristi i osveženi su alati i biblioteke. (#99)
- Sređen kod web aplikacije i uklonjeno nepotrebno ponovno upisivanje prijave za obaveštenja. (#100)

**Posle ažuriranja**
- Primeni novu migraciju baze, pa ponovo objavi funkcije. (#99)

## 29.12.2026

**Novo**
- **Domen više nije obavezan.** Porodica može da koristi besplatnu Cloudflare adresu, a svoj domen da doda kad hoće. (#97)
- **Postavljanje počinje jednom rečenicom.** AI agentu se kaže „Instaliraj OAI“, a on vodi kroz ostatak. (#97)
- **OAI je javno dostupan** kao poseban repo, bez ličnih podataka, za nekomercijalnu upotrebu. (#84)

**Popravljeno**
- Uputstvo je preskakalo korak u kome se podešavanja porodice šalju na GitHub pre povezivanja sa Cloudflare-om. Sada ga ima, uz proveru. (#97)

## 28.12.2026

**Novo**
- **Podešavanja porodice su u bazi, a ne u kodu.** Kontakt za pomoć, država, škola i izbor modela menjaju se bez nove objave. (#91)
- **Admin bira AI model za svaku jačinu** na ekranu „Porodica“, među modelima koje smo izmerili. (#91)
- **Nijedan AI provajder nije obavezan.** Ono što izabrani provajder ne može, ne prikazuje se. (#92)
- **Potrošnja se prati onako kako se plaća:** u kreditima, u dolarima ili bez ograničenja. (#71)
- **Skripta za postavljanje** upisuje ključeve i članove porodice iz datoteke koju popuni samo roditelj. (#75)

**Popravljeno**
- Član koji koristi provajdera sa naplatom u dolarima sada vidi tačan deo potrošenog plana. (#94)
- Pogrešan domen ili prekratka lozinka zaustavljaju postavljanje pre nego što se bilo šta upiše. (#95, #96)

**Bezbednost**
- Za svakog AI provajdera piše šta njegovi uslovi kažu o maloletnicima. (#72)

**Ispod haube**
- Domen, ime i adresa servera su u jednoj datoteci sa podešavanjima. (#74)

## 27.12.2026

**Novo**
- **Paketi po uzrastu** (6–8, 9–12, 13–17): ton, dužina odgovora i pomoć oko domaćeg prate godine deteta. (#86)
- **„Izmeni tekst“:** roditelj svojim rečima menja kako AI piše i kako pomaže oko domaćeg. Bezbednosna pravila vidi, ali ne može da ih isključi. (#88)
- **Verzija pored logotipa** pokazuje šta tačno radi. (#89)

**Promenjeno**
- Jačina „Brzo“ koristi noviji model, jer se stari gasi 14.1.2027. (#82)

**Popravljeno**
- Crtanje ponovo radi, pošto je provajder ugasio stari model za slike. (#80)
- Svaki razgovor dobija kratak naslov, i kad je pitanje od jedne reči. (#81)
- Jedno odbijeno pitanje više ne blokira sledeća u istom razgovoru. (#87)

**Bezbednost**
- Kad AI odbije da pregleda dečju poruku, roditelj dobija upozorenje „Provera odbijena“. Ranije je takva poruka ostajala neprimećena. (#83)
- Kad filter odbije pitanje, dete vidi savet da to kaže mami ili tati, umesto tehničke greške. (#85)
- Pregled poruka uzima u obzir uzrast. AI dobija samo raspon godina, ne i ime. (#86)

**Ispod haube**
- Kod podržava pet AI provajdera: 1min, Claude, OpenRouter, OpenAI i DeepSeek. Poslednja tri još nisu isprobana sa pravim nalogom. (#69, #70)

## 25.12.2026

**Ispod haube**
- Uklonjeni su plaćeni delovi dizajna, da kod može da se deli. (#73)

## 12.12.2026

**Novo**
- **Ekran „Porodica“** za admina: potrošnja po članu i podešavanja dece. (#61)
- **Nedeljni sažetak** za roditelje: o čemu deca pitaju i šta se promenilo. (V3)

**Bezbednost**
- Dečje poruke se redovno pregledaju, a za hitne teme roditelj odmah dobija obaveštenje na telefon. (V3)

## 9.12.2026

**Novo**
- Aplikacija dobija ime **OAI** i engleski jezik. (#40)

**Bezbednost**
- Razgovor koji dete obriše nestaje iz njegove liste, ali ostaje dostupan roditelju. (V3-01)

## 30.11 – 1.12.2026

**Novo**
- Claude kao drugi provajder i jačina „Power“ za odrasle, sa posebnim mesečnim planom.

## 29.11.2026

**Novo**
- Prva verzija: prijava, razgovor sa AI, crtanje slika, mesečna potrošnja, srpski (latinica i ćirilica) i turski, instalacija na telefon.
