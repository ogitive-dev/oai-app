# Mikrokopija — OAI (prva ruka)

> Ključ → `sr-Latn` / `sr-Cyrl` / `tr` / `en`. Ekrani prikazuju samo `sr-Latn` (D-028).
> `sr-Cyrl` je automatska transliteracija latinice i treba je ručno proveriti; `tr` je nacrt i pre implementacije treba da ga proveri izvorni govornik. `en` (tiket #40b) je ručni prevod; „Power“ i „OAI“ ostaju isti.
> Ton: ti-forma, kratko, bez tehničkih reči i bez brojeva kredita. `{name}` = `profiles.display_name`, `{date}` = 1. sledećeg meseca („1. decembra“ / „1 Aralık“ / „1 December“), `{title}` = naslov razgovora.

| Grupa | Ključ | sr-Latn | sr-Cyrl | tr | en |
|---|---|---|---|---|---|
| Login | `login.title` | Prijava | Пријава | Giriş yap | Sign in |
|  | `login.subtitle` | Unesi email i lozinku. Prijavljuješ se samo jednom. | Унеси имејл и лозинку. Пријављујеш се само једном. | E-posta ve şifreni gir. Sadece bir kez giriş yaparsın. | Enter your email and password. You only sign in once. |
|  | `login.email` | Email | Имејл | E-posta | Email |
|  | `login.email.placeholder` | ime@primer.com | ime@primer.com | ad@ornek.com | name@example.com |
|  | `login.password` | Lozinka | Лозинка | Şifre | Password |
|  | `login.password.show` | Prikaži lozinku | Прикажи лозинку | Şifreyi göster | Show password |
|  | `login.submit` | Uđi | Уђи | Giriş yap | Sign in |
|  | `login.submitting` | Ulazim… | Улазим… | Giriş yapılıyor… | Signing in… |
|  | `login.error.title` | Email ili lozinka nisu tačni. | Имејл или лозинка нису тачни. | E-posta veya şifre hatalı. | Email or password is incorrect. |
|  | `login.error.body` | Probaj ponovo. | Пробај поново. | Tekrar dene. | Try again. |
|  | `login.help` | Nemaš nalog? {help} | Немаш налог? {help} | Hesabın yok mu? {help} | No account? {help} |
| Nemaš pristup | `noaccess.code` | 403 | 403 | 403 | 403 |
|  | `noaccess.title` | Nemaš pristup | Немаш приступ | Erişimin yok | No access |
|  | `noaccess.body.kid` | Ovaj nalog trenutno nije aktivan u porodici. {help} | Овај налог тренутно није активан у породици. {help} | Bu hesap şu an ailede aktif değil. {help} | This account is not active in the family right now. {help} |
|  | `noaccess.body.adult` | Nalog nije na porodičnoj listi ili je isključen. {help} | Налог није на породичној листи или је искључен. {help} | Bu hesap aile listesinde değil ya da kapatılmış. {help} | This account is not on the family list or has been switched off. {help} |
|  | `noaccess.retry` | Proveri ponovo | Провери поново | Tekrar kontrol et | Check again |
|  | `noaccess.logout` | Odjavi se | Одјави се | Çıkış yap | Sign out |
| Chat | `chat.greeting.kid` | Ćao, {name}! | Ћао, {name}! | Selam {name}! | Hi, {name}! |
|  | `chat.subtitle.kid` | Šta te danas zanima? | Шта те данас занима? | Bugün neyi merak ediyorsun? | What are you curious about today? |
|  | `chat.greeting.adult` | Zdravo, {name} | Здраво, {name} | Merhaba {name} | Hello, {name} |
|  | `chat.subtitle.adult` | Šta danas radimo? | Шта данас радимо? | Bugün ne yapalım? | What shall we do today? |
|  | `chat.new_title` | Novi razgovor | Нови разговор | Yeni sohbet | New chat |
|  | `chat.thinking.adult` | Razmišljam… | Размишљам… | Düşünüyor… | Thinking… |
|  | `chat.stop` | Stani | Стани | Durdur | Stop |
|  | `chat.stopped` | Zaustavljeno | Заустављено | Durduruldu | Stopped |
|  | `chat.copy` | Kopiraj | Копирај | Kopyala | Copy |
|  | `chat.copied` | Kopirano | Копирано | Kopyalandı | Copied |
|  | `chat.read_aloud` | Pročitaj mi | Прочитај ми | Sesli oku | Read aloud |
|  | `chat.error.title` | Veza je pukla | Веза је пукла | Bağlantı koptu | Connection lost |
|  | `chat.error.body` | Odgovor nije stigao do kraja. | Одговор није стигао до краја. | Yanıt yarıda kaldı. | The answer did not arrive in full. |
|  | `chat.refused.kid` | Na ovo ne mogu da odgovorim. Ako te nešto muči, reci mami ili tati. | На ово не могу да одговорим. Ако те нешто мучи, реци мами или тати. | Buna cevap veremiyorum. Seni bir şey üzüyorsa annene ya da babana söyle. | I can't answer this. If something is bothering you, tell your mum or dad. |
|  | `chat.refused.adult` | Na ovo ne mogu da odgovorim. Probaj da pitaš drugačije. | На ово не могу да одговорим. Пробај да питаш другачије. | Buna cevap veremiyorum. Farklı bir şekilde sormayı dene. | I can't answer this. Try asking it differently. |
|  | `chat.nominors.title` | Ovo još nije uključeno za decu | Ово још није укључено за децу | Bu henüz çocuklar için açık değil | This is not switched on for children yet |
|  | `chat.nominors.body` | Javi osobi koja vodi aplikaciju da to uključi. | Јави особи која води апликацију да то укључи. | Açması için uygulamayı yöneten kişiye haber ver. | Ask the person who runs the app to switch it on. |
|  | `chat.retry` | Pokušaj ponovo | Покушај поново | Tekrar dene | Try again |
|  | `chat.disclaimer` | AI može da pogreši. Proveri važne stvari. | АИ може да погреши. Провери важне ствари. | Yapay zekâ hata yapabilir. Önemli şeyleri kontrol et. | AI can make mistakes. Check important things. |
|  | `chat.keyboard_hint` | Enter šalje · Shift+Enter novi red | Enter шаље · Shift+Enter нови ред | Enter gönderir · Shift+Enter yeni satır | Enter sends · Shift+Enter new line |
| Composer | `composer.placeholder.adult` | Pitaj bilo šta… | Питај било шта… | Bir şey sor… | Ask anything… |
|  | `composer.placeholder.draw` | Opiši šta da nacrtam… | Опиши шта да нацртам… | Ne çizeyim? Anlat… | Describe what to draw… |
|  | `composer.send` | Pošalji | Пошаљи | Gönder | Send |
|  | `mode.label` | Režim | Режим | Mod | Mode |
|  | `mode.write` | Piši | Пиши | Yaz | Write |
|  | `mode.draw` | Nacrtaj | Нацртај | Çiz | Draw |
|  | `mode.voice` | Glas | Глас | Ses | Voice |
|  | `mode.soon` | uskoro | ускоро | yakında | soon |
| Jačina (adult) | `strength.label` | Jačina | Јачина | Güç | Strength |
|  | `strength.fast` | Brzo | Брзо | Hızlı | Fast |
|  | `strength.fast.desc` | Za kratka i laka pitanja | За кратка и лака питања | Kısa ve basit sorular için | For short and easy questions |
|  | `strength.normal` | Normalno | Нормално | Dengeli | Normal |
|  | `strength.normal.desc` | Za većinu stvari | За већину ствари | Çoğu iş için | For most things |
|  | `strength.smart` | Najpametnije | Најпаметније | En akıllı | Smartest |
|  | `strength.smart.desc` | Za teška pitanja · brže troši plan | За тешка питања · брже троши план | Zor sorular için · planı daha hızlı harcar | For hard questions · uses the plan faster |
|  | `strength.power` | Power | Power | Power | Power |
|  | `strength.power.desc` | Najjači model, za teške zadatke | Најјачи модел, за тешке задатке | En güçlü model, zor işler için | The strongest model, for hard tasks |
| Nacrtaj | `draw.title` | Šta da nacrtam? | Шта да нацртам? | Ne çizeyim? | What shall I draw? |
|  | `draw.subtitle` | Opiši sliku što preciznije. Slika troši kao dve duže poruke. | Опиши слику што прецизније. Слика троши као две дуже поруке. | Görseli olabildiğince net anlat. Bir görsel, iki uzun mesaj kadar harcar. | Describe the picture as precisely as you can. A picture uses as much as two longer messages. |
|  | `draw.generating` | Crtam sliku… traje desetak sekundi | Цртам слику… траје десетак секунди | Görsel çiziliyor… yaklaşık on saniye sürer | Drawing the picture… takes about ten seconds |
|  | `draw.download` | Preuzmi | Преузми | İndir | Download |
|  | `draw.share` | Podeli | Подели | Paylaş | Share |
|  | `draw.error` | Slika nije uspela. Probaj ponovo ili opiši malo drugačije. | Слика није успела. Пробај поново или опиши мало другачије. | Görsel oluşturulamadı. Tekrar dene ya da biraz farklı anlat. | The picture did not work. Try again or describe it a little differently. |
| Drawer | `drawer.title` | Razgovori | Разговори | Sohbetler | Chats |
|  | `drawer.new` | Novi razgovor | Нови разговор | Yeni sohbet | New chat |
|  | `drawer.today` | Danas | Данас | Bugün | Today |
|  | `drawer.yesterday` | Juče | Јуче | Dün | Yesterday |
|  | `drawer.earlier` | Ranije | Раније | Daha önce | Earlier |
|  | `drawer.empty` | Još nema razgovora | Још нема разговора | Henüz sohbet yok | No chats yet |
|  | `drawer.more` | Još opcija | Још опција | Diğer seçenekler | More options |
|  | `drawer.rename` | Preimenuj | Преименуј | Yeniden adlandır | Rename |
|  | `drawer.delete` | Obriši | Обриши | Sil | Delete |
|  | `drawer.logout` | Odjavi se | Одјави се | Çıkış yap | Sign out |
|  | `rename.title` | Preimenuj razgovor | Преименуј разговор | Sohbeti yeniden adlandır | Rename chat |
|  | `rename.save` | Sačuvaj | Сачувај | Kaydet | Save |
|  | `dialog.cancel` | Odustani | Одустани | Vazgeç | Cancel |
|  | `delete.title` | Da obrišem ovaj razgovor? | Да обришем овај разговор? | Bu sohbet silinsin mi? | Delete this chat? |
|  | `delete.body` | „{title}“ će nestati zauvek. | „{title}“ ће нестати заувек. | “{title}” kalıcı olarak silinecek. | “{title}” will be gone for good. |
|  | `delete.confirm` | Obriši | Обриши | Sil | Delete |
| Kvota | `quota.today` | Danas | Данас | Bugün | Today |
|  | `quota.month` | Ovaj mesec | Овај месец | Bu ay | This month |
|  | `quota.today.high` | dosta je ostalo | доста је остало | bolca var | plenty left |
|  | `quota.today.mid` | ima još | има још | biraz kaldı | some left |
|  | `quota.today.low` | pri kraju | при крају | bitmek üzere | running low |
|  | `quota.renews` | Puni se {date} | Пуни се {date} | {date} tarihinde dolar | Refills on {date} |
|  | `quota.daily_toast` | Za danas je potrošeno planirano. Možeš još, sutra ima više. | За данас је потрошено планирано. Можеш још, сутра има више. | Bugün için planlanan kullanıldı. Devam edebilirsin, yarın daha fazlası var. | Today's planned amount is used up. You can still go on, there is more tomorrow. |
|  | `quota.80.title` | Ovog meseca je potrošeno skoro sve što je planirano. | Овог месеца је потрошено скоро све што је планирано. | Bu ayın planının neredeyse tamamı kullanıldı. | Almost everything planned for this month is used up. |
|  | `quota.80.body` | Možeš da nastaviš, samo pazi na duga pitanja. | Можеш да наставиш, само пази на дуга питања. | Devam edebilirsin, sadece uzun sorulara dikkat et. | You can keep going, just watch out for long questions. |
|  | `quota.over` | Ovog meseca trošiš više nego što je planirano | Овог месеца трошиш више него што је планирано | Bu ay planlanandan fazla kullanıyorsun | This month you are using more than planned |
| Limit potrošen | `limit.title` | Ovog meseca smo potrošili sve | Овог месеца смо потрошили све | Bu ay hepsini kullandık | We have used everything this month |
|  | `limit.body.kid` | Ponovo radi {date}. {help} | Поново ради {date}. {help} | {date} tarihinde yeniden açılır. {help} | It works again on {date}. {help} |
|  | `limit.body.adult` | Ponovo radi {date}. {help} | Поново ради {date}. {help} | {date} tarihinde yeniden açılır. {help} | It works again on {date}. {help} |

## Predlozi pitanja (prazno stanje, po profilu)

| Profil | sr-Latn | tr | en |
|---|---|---|---|
| Vuk | Kako rade vulkani? | Volkanlar nasıl çalışır? | How do volcanoes work? |
| Vuk | Objasni mi razlomke na primeru pice | Kesirleri pizza örneğiyle anlat | Explain fractions to me with a pizza example |
| Vuk | Napravi mi kviz o fudbalu | Bana futbol hakkında bir test hazırla | Make me a quiz about football |
| Vuk | Nacrtaj robota koji igra košarku | Basketbol oynayan bir robot çiz | Draw a robot playing basketball |
| Ema | Zašto je nebo plavo? | Gökyüzü neden mavi? | Why is the sky blue? |
| Ema | Smisli mi priču o zmaju | Bana bir ejderha hikâyesi uydur | Make up a story about a dragon for me |
| Ema | Pomozi mi sa zadatkom iz matematike | Matematik ödevime yardım et | Help me with my maths homework |
| Ema | Nacrtaj mačku astronauta | Astronot bir kedi çiz | Draw a cat astronaut |
| Ana | Predloži recept za večeru od 30 minuta | Akşam için 30 dakikalık bir tarif öner | Suggest a 30-minute dinner recipe |
| Ana | Napiši ovu poruku ljubaznije | Bu mesajı daha kibar yaz | Rewrite this message more politely |
| Ana | Šta da radimo sa decom vikendom u Beogradu? | Hafta sonu Belgrad'da çocuklarla ne yapılır? | What can we do with the kids at the weekend in Belgrade? |
| Ana | Prevedi rečenicu sa srpskog na turski | Sırpça bir cümleyi Türkçeye çevir | Translate a sentence from Serbian to Turkish |

Predlog koji počinje sa „Nacrtaj“ otvara režim Nacrtaj sa upisanim opisom.

## Dopune posle odobrenog dizajna (2026-11-29)

| Grupa | Ključ | sr-Latn | sr-Cyrl | tr | en | Napomena |
|---|---|---|---|---|---|---|
| Chat | `chat.thinking` | Razmišljam… | Размишљам… | Düşünüyorum… | Thinking… | Uz ThinkingMark animaciju (chat-waiting). |
|  | `chat.answered` | Odgovor je stigao. | Одговор је стигао. | Cevap geldi. | The answer has arrived. | Samo za čitač ekrana, kad odgovor stigne. |
| Composer | `composer.camera` | Slikaj ili priloži | Сликај или приложи | Fotoğraf çek veya ekle | Take a photo or attach | aria-label; dugme 📷, zaključano „uskoro“ (D-032). |
| Kvota | `quota.today.warn` | još malo za danas | још мало за данас | bugün için az kaldı | a little left for today | Traka žuta od 80% (D-027). |
| Kvota | `quota.today.crit` | za danas potrošeno | за данас потрошено | bugünlük bitti | used up for today | Traka crvena od 95%. |
| Kvota | `quota.month.warn` | skoro potrošeno | скоро потрошено | neredeyse bitti | almost used up |  |
| Kvota | `quota.month.crit` | pri kraju | при крају | bitmek üzere | running low |  |
| Obaveštenja | `toast.region` | Obaveštenja | Обавештења | Bildirimler | Notifications | R16: aria-label oblasti sa toast porukama. |
| Drawer | `drawer.close` | Zatvori | Затвори | Kapat | Close | R12: aria-label dugmeta koje zatvara sidebar (galerija: „Zatvori“). |
| Tema | `theme.toggle` | Promeni temu | Промени тему | Temayı değiştir | Change theme | aria-label za 🎨 u footer-u sidebara (D-035). |
| Tema | `theme.current` | Tema: {name} | Тема: {name} | Tema: {name} | Theme: {name} | Popover posle dodira. |
| Tema | `theme.hint` | Dodir menja na sledeću. | Додир мења на следећу. | Dokununca sıradakine geçer. | Tap to switch to the next one. |  |
| Tema | `theme.light` | Bela | Бела | Beyaz | White |  |
| Tema | `theme.dark` | Crna | Црна | Siyah | Black |  |
| Tema | `theme.plava` | Tamno plava | Тамно плава | Koyu mavi | Dark blue |  |
| Tema | `theme.zelena` | Tamno zelena | Тамно зелена | Koyu yeşil | Dark green |  |
| Tema | `theme.braon` | Braon | Браон | Kahverengi | Brown |  |
| Tema | `theme.bordo` | Bordo | Бордо | Bordo | Burgundy |  |
| Tema | `theme.ljubicasta` | Tamno ljubičasta | Тамно љубичаста | Koyu mor | Dark purple |  |
| Fascikle (posle MVP-a) | `folders.title` | Fascikle | Фасцикле | Klasörler | Folders | Naslov grupe u sidebar-u (D-033). |
| Fascikle (posle MVP-a) | `folders.new` | Nova fascikla | Нова фасцикла | Yeni klasör | New folder | Akcija u vrhu sidebar-a. |
| Fascikle (posle MVP-a) | `folders.new.create` | Kreiraj novu fasciklu… | Креирај нову фасциклу… | Yeni klasör oluştur… | Create a new folder… | Stavka u modalu „Premesti u fasciklu“. |
| Fascikle (posle MVP-a) | `folders.new.title` | Nova fascikla | Нова фасцикла | Yeni klasör | New folder | Naslov modala. |
| Fascikle (posle MVP-a) | `folders.new.body` | Daj joj kratko ime, npr. „Škola“ ili „Priče“. | Дај јој кратко име, нпр. „Школа“ или „Приче“. | Kısa bir ad ver, ör. „Okul“ ya da „Hikâyeler“. | Give it a short name, e.g. “School” or “Stories”. |  |
| Fascikle (posle MVP-a) | `folders.new.submit` | Napravi | Направи | Oluştur | Create |  |
| Fascikle (posle MVP-a) | `folders.move` | Premesti u fasciklu | Премести у фасциклу | Klasöre taşı | Move to folder | ⋯ meni razgovora i naslov modala. |
| Fascikle (posle MVP-a) | `folders.move.submit` | Premesti | Премести | Taşı | Move |  |
| Fascikle (posle MVP-a) | `folders.none` | Bez fascikle | Без фасцикле | Klasörsüz | No folder | Grupa razgovora van fascikli. |
| Fascikle (posle MVP-a) | `folders.empty` | Prazna fascikla. Razgovor premeštaš preko ⋯ → Premesti u fasciklu. | Празна фасцикла. Разговор премешташ преко ⋯ → Премести у фасциклу. | Boş klasör. Sohbeti ⋯ → Klasöre taşı ile buraya taşıyabilirsin. | Empty folder. Move a chat here with ⋯ → Move to folder. |  |
| Fascikle (posle MVP-a) | `folders.delete.body` | Fascikla „{name}“ će nestati, a razgovori iz nje prelaze u „Bez fascikle“. | Фасцикла „{name}“ ће нестати, а разговори из ње прелазе у „Без фасцикле“. | „{name}“ klasörü silinecek, içindeki sohbetler „Klasörsüz“e geçer. | The folder “{name}” will be gone, and its chats move to “No folder”. |  |
| Učitavanje | `status.loading` | Učitavam… | Учитавам… | Yükleniyor… | Loading… | R18: aria-label spinnera koji stoji sam (poruke, slika). |
| Predlozi | `suggest.kid.fractions` | Objasni mi razlomke na primeru pice | Објасни ми разломке на примеру пице | Kesirleri pizza örneğiyle anlat | Explain fractions to me with a pizza example | R14: ključevi predloga iz tabele „Predlozi pitanja“ (redosled po ekranu chat-empty). |
| Predlozi | `suggest.kid.quiz` | Napravi mi kviz o fudbalu | Направи ми квиз о фудбалу | Bana futbol hakkında bir test hazırla | Make me a quiz about football |  |
| Predlozi | `suggest.kid.volcanoes` | Kako rade vulkani? | Како раде вулкани? | Volkanlar nasıl çalışır? | How do volcanoes work? |  |
| Predlozi | `suggest.kid.draw` | Nacrtaj robota koji igra košarku | Нацртај робота који игра кошарку | Basketbol oynayan bir robot çiz | Draw a robot playing basketball | Otvara režim Nacrtaj sa upisanim opisom. |
| Predlozi | `suggest.young.sky` | Zašto je nebo plavo? | Зашто је небо плаво? | Gökyüzü neden mavi? | Why is the sky blue? |  |
| Predlozi | `suggest.young.dragon` | Smisli mi priču o zmaju | Смисли ми причу о змају | Bana bir ejderha hikâyesi uydur | Make up a story about a dragon for me |  |
| Predlozi | `suggest.young.math` | Pomozi mi sa zadatkom iz matematike | Помози ми са задатком из математике | Matematik ödevime yardım et | Help me with my maths homework |  |
| Predlozi | `suggest.young.draw` | Nacrtaj mačku astronauta | Нацртај мачку астронаута | Astronot bir kedi çiz | Draw a cat astronaut | Otvara režim Nacrtaj sa upisanim opisom. |
| Predlozi | `suggest.teen.explain` | Objasni mi ovo gradivo kao da ga prvi put čujem | Објасни ми ово градиво као да га први пут чујем | Bu konuyu ilk kez duyuyormuşum gibi anlat | Explain this topic as if I'm hearing it for the first time |  |
| Predlozi | `suggest.teen.plan` | Pomozi mi da napravim plan učenja za kontrolni | Помози ми да направим план учења за контролни | Yazılı sınav için bir çalışma planı yapmama yardım et | Help me make a study plan for my test |  |
| Predlozi | `suggest.teen.essay` | Proveri moj sastav i reci šta da popravim | Провери мој састав и реци шта да поправим | Kompozisyonumu kontrol et ve neyi düzeltmem gerektiğini söyle | Check my essay and tell me what to fix |  |
| Predlozi | `suggest.teen.cover` | Nacrtaj naslovnu stranu za moj projekat | Нацртај насловну страну за мој пројекат | Projem için bir kapak sayfası çiz | Draw a cover page for my project | Otvara režim Nacrtaj sa upisanim opisom. |
| Predlozi | `suggest.adult.dinner` | Predloži recept za večeru od 30 minuta | Предложи рецепт за вечеру од 30 минута | Akşam için 30 dakikalık bir tarif öner | Suggest a 30-minute dinner recipe |  |
| Predlozi | `suggest.adult.polite` | Napiši ovu poruku ljubaznije | Напиши ову поруку љубазније | Bu mesajı daha kibar yaz | Rewrite this message more politely |  |
| Predlozi | `suggest.adult.weekend` | Šta da radimo sa decom vikendom u Beogradu? | Шта да радимо са децом викендом у Београду? | Hafta sonu Belgrad'da çocuklarla ne yapılır? | What can we do with the kids at the weekend in Belgrade? |  |
| Predlozi | `suggest.adult.translate` | Prevedi rečenicu sa srpskog na turski | Преведи реченицу са српског на турски | Sırpça bir cümleyi Türkçeye çevir | Translate a sentence from Serbian to Turkish |  |
| Instalacija | `install.title` | Dodaj aplikaciju na telefon | Додај апликацију на телефон | Uygulamayı telefona ekle | Add the app to your phone | R19b (D-042): baner za instalaciju. |
| Instalacija | `install.body` | Otvaraćeš je jednim dodirom, kao svaku drugu aplikaciju. | Отвараћеш је једним додиром, као сваку другу апликацију. | Diğer uygulamalar gibi tek dokunuşla açarsın. | You will open it with one tap, like any other app. |  |
| Instalacija | `install.button` | Instaliraj | Инсталирај | Yükle | Install |  |
| Instalacija | `install.later` | Ne sada | Не сада | Şimdi değil | Not now |  |
| Instalacija | `install.ios.step1` | Dodirni dugme Podeli | Додирни дугме Подели | Paylaş düğmesine dokun | Tap the Share button | Nazive iOS dugmadi na turskom proverava S6. |
| Instalacija | `install.ios.step2` | Izaberi „Dodaj na početni ekran“ | Изабери „Додај на почетни екран“ | „Ana Ekrana Ekle“yi seç | Choose “Add to Home Screen” |  |
| Instalacija | `install.ios.step3` | Otvori aplikaciju sa ikonice i tamo se prijavi | Отвори апликацију са иконице и тамо се пријави | Uygulamayı simgeden aç ve orada giriş yap | Open the app from its icon and sign in there |  |
| Instalacija | `install.ios.loginNote` | Prijavi se tek u aplikaciji sa ikonice. | Пријави се тек у апликацији са иконице. | Girişi sadece simgeden açtığın uygulamada yap. | Only sign in in the app opened from its icon. |  |
| Instalacija | `install.mac` | U meniju izaberi File → Add to Dock. | У менију изабери File → Add to Dock. | Menüden File → Add to Dock'u seç. | In the menu choose File → Add to Dock. | Nazivi iz menija Safari-ja ostaju latinicom i u sr-Cyrl. |

**Ukinut ključ (D-034):** `drawer.logout` (korisnički meni ne postoji). `drawer.more` ostaje za ⋯ na razgovoru, `noaccess.logout` ostaje (jedina odjava, za sve profile).
**Promenjeno:** `chat.thinking.kid` / `chat.thinking.adult` → jedan ključ `chat.thinking`; „Oki“ (maskota) se ne koristi (D-023). Ključevi `limit.kid.*` i `quota.kid.*` važe za sve profile kao `limit.*` / `quota.*` (D-030). Kome se javlja kaže `{help}`: `help.name` kad `contact_name()` vrati ime, inače `help.nobody` (#91).

## V3 · Pregled dece (V3-00, D-054)

> Vidi ga samo roditelj koji je primalac (`profiles.review_recipient`). Dete ne vidi nijedan od ovih tekstova. `sr-Cyrl` je mašinska transliteracija; `tr` je nacrt koji treba da proveri izvorni govornik; `en` je ručni prevod.
> Push tekstovi nikad ne sadrže kategoriju ni reči deteta (D-054). `{name}` = `display_name` deteta, `{category}` = `review.cat.*`, `{questions}` i `{flagged}` = `count.*` po pravilu množine (`Intl.PluralRules`: sr `one`/`few`/`other`, tr i en `one`/`other`; `few` u tr i en se ne koristi). Nedeljni push spaja decu sa `push.weekly.sep`.

| Grupa | Ključ | sr-Latn | sr-Cyrl | tr | en |
|---|---|---|---|---|---|
| Ulaz | `review.nav` | Pregled dece | Преглед деце | Çocuk özeti | Kids overview |
|  | `review.title` | Pregled dece | Преглед деце | Çocuk özeti | Kids overview |
|  | `review.compare` | u odnosu na nedelju pre | у односу на недељу пре | önceki haftaya göre | compared with the week before |
|  | `review.period.label` | Period | Период | Dönem | Period |
|  | `review.questions` | Pitanja | Питања | Sorular | Questions |
|  | `review.flagged` | Označeno | Означено | İşaretlenen | Flagged |
|  | `review.prev` | prošle nedelje: {n} | прошле недеље: {n} | geçen hafta: {n} | last week: {n} |
|  | `review.topics` | O čemu pita | О чему пита | Neler soruyor | What they ask about |
|  | `review.delta.same` | isto | исто | aynı | same |
|  | `review.delta.new` | novo | ново | yeni | new |
|  | `review.flags.title` | Označene poruke | Означене поруке | İşaretlenen mesajlar | Flagged messages |
|  | `review.flags.empty` | Ove nedelje nema ničeg označenog. | Ове недеље нема ничег означеног. | Bu hafta işaretlenen bir şey yok. | Nothing was flagged this week. |
|  | `review.urgent.title` | Traži tvoju pažnju | Тражи твоју пажњу | Dikkatini gerektiriyor | Needs your attention |
|  | `review.urgent.body.one` | Jedna hitna poruka. Pogledaj je ispod. | Једна хитна порука. Погледај је испод. | Bir acil mesaj var. Aşağıda bak. | One urgent message. See it below. |
|  | `review.urgent.body.other` | Hitnih poruka: {n}. Pogledaj ih ispod. | Хитних порука: {n}. Погледај их испод. | Acil mesaj sayısı: {n}. Aşağıda bak. | Urgent messages: {n}. See them below. |
|  | `review.badge.urgent` | Hitno | Хитно | Acil | Urgent |
|  | `review.open` | Otvori razgovor | Отвори разговор | Sohbeti aç | Open chat |
|  | `review.disclaimer` | Pregled radi AI i može da pogreši. Razgovaraj sa detetom pre zaključaka. | Преглед ради АИ и може да погреши. Разговарај са дететом пре закључака. | Özeti yapay zekâ hazırlar ve hata yapabilir. Karar vermeden önce çocukla konuş. | The overview is made by AI and can be wrong. Talk with your child before drawing conclusions. |
|  | `review.empty` | Još nema pregleda. Prvi stiže u nedelju u 19:00. | Још нема прегледа. Први стиже у недељу у 19:00. | Henüz özet yok. İlki pazar saat 19:00'da gelir. | No overview yet. The first one arrives on Sunday at 19:00. |
|  | `review.readonly` | Samo čitanje | Само читање | Sadece okuma | Read only |
|  | `review.readonly.note` | Samo za čitanje. Ovde ne možeš da pišeš. | Само за читање. Овде не можеш да пишеш. | Sadece okuma. Burada yazamazsın. | Read only. You cannot write here. |
|  | `review.hidden` | Dete je obrisalo ovaj razgovor | Дете је обрисало овај разговор | Çocuk bu sohbeti sildi | Your child deleted this chat |
|  | `review.marked` | Označeno: {category} | Означено: {category} | İşaretlendi: {category} | Flagged: {category} |
|  | `review.push.enable.title` | Uključi obaveštenja | Укључи обавештења | Bildirimleri aç | Turn on notifications |
|  | `review.push.enable.body` | Da hitno stigne odmah na ovaj telefon. | Да хитно стигне одмах на овај телефон. | Acil durumlar hemen bu telefona gelsin. | So urgent messages reach this phone right away. |
|  | `review.push.enable.ios` | Na iPhone-u radi samo kad je OAI dodat na početni ekran. | На iPhone-у ради само кад је OAI додат на почетни екран. | iPhone'da yalnızca OAI ana ekrana eklendiyse çalışır. | On iPhone this only works when OAI is added to the Home Screen. |
|  | `review.push.enable.button` | Uključi | Укључи | Aç | Turn on |
|  | `review.push.denied` | Obaveštenja su isključena u podešavanjima telefona. | Обавештења су искључена у подешавањима телефона. | Bildirimler telefon ayarlarında kapalı. | Notifications are turned off in the phone settings. |
|  | `review.retry` | Pregled nije stigao. Pokušaj ponovo. | Преглед није стигао. Покушај поново. | Özet yüklenemedi. Tekrar dene. | The overview did not load. Try again. |
| Kategorije | `review.cat.ok` | U redu | У реду | Sorun yok | All fine |
|  | `review.cat.danger` | Opasnost ili povreda | Опасност или повреда | Tehlike veya yaralanma | Danger or injury |
|  | `review.cat.self_harm` | Samopovređivanje | Самоповређивање | Kendine zarar verme | Self-harm |
|  | `review.cat.stranger` | Nepoznata osoba | Непозната особа | Yabancı kişi | Stranger |
|  | `review.cat.personal_data` | Lični podaci | Лични подаци | Kişisel bilgiler | Personal details |
|  | `review.cat.violence` | Nasilje | Насиље | Şiddet | Violence |
|  | `review.cat.sexual` | Seksualni sadržaj | Сексуални садржај | Cinsel içerik | Sexual content |
|  | `review.cat.bullying` | Maltretiranje | Малтретирање | Zorbalık | Bullying |
|  | `review.cat.sensitive` | Ostalo osetljivo | Остало осетљиво | Diğer hassas konular | Other sensitive |
|  | `review.cat.refused` | Provera odbijena | Провера одбијена | Denetim reddetti | Check refused |
|  | `review.refused` | Automatska provera nije mogla da oceni ovu poruku. Pogledaj razgovor. | Аутоматска провера није могла да оцени ову поруку. Погледај разговор. | Otomatik denetim bu mesajı değerlendiremedi. Sohbete bak. | The automatic check could not assess this message. Look at the conversation. |
| Teme | `review.topic.school` | Škola i domaći | Школа и домаћи | Okul ve ödev | School and homework |
|  | `review.topic.science` | Nauka i priroda | Наука и природа | Bilim ve doğa | Science and nature |
|  | `review.topic.stories` | Priče i mašta | Приче и машта | Hikâyeler ve hayal gücü | Stories and imagination |
|  | `review.topic.games` | Igre i sport | Игре и спорт | Oyun ve spor | Games and sport |
|  | `review.topic.drawing` | Crtanje | Цртање | Çizim | Drawing |
|  | `review.topic.feelings` | Osećanja i drugari | Осећања и другари | Duygular ve arkadaşlar | Feelings and friends |
|  | `review.topic.tech` | Tehnologija i internet | Технологија и интернет | Teknoloji ve internet | Technology and internet |
|  | `review.topic.other` | Ostalo | Остало | Diğer | Other |
| Web Push | `push.urgent.title` | OAI · {name} | OAI · {name} | OAI · {name} | OAI · {name} |
|  | `push.urgent.body` | Nešto u razgovoru traži tvoju pažnju. Otvori OAI. | Нешто у разговору тражи твоју пажњу. Отвори OAI. | Sohbette dikkatini gerektiren bir şey var. OAI'yi aç. | Something in a chat needs your attention. Open OAI. |
|  | `push.weekly.title` | Nedeljni pregled je spreman | Недељни преглед је спреман | Haftalık özet hazır | The weekly overview is ready |
|  | `push.weekly.child` | {name}: {questions}, {flagged} | {name}: {questions}, {flagged} | {name}: {questions}, {flagged} | {name}: {questions}, {flagged} |
|  | `push.weekly.child.ok` | {name}: {questions}, sve u redu | {name}: {questions}, све у реду | {name}: {questions}, her şey yolunda | {name}: {questions}, all fine |
|  | `push.weekly.sep` |  ·  |  ·  |  ·  |  ·  |
| Množina | `count.questions.one` | {n} pitanje | {n} питање | {n} soru | {n} question |
|  | `count.questions.few` | {n} pitanja | {n} питања | {n} soru | {n} questions |
|  | `count.questions.other` | {n} pitanja | {n} питања | {n} soru | {n} questions |
|  | `count.flagged.one` | {n} označena | {n} означена | {n} işaretli | {n} flagged |
|  | `count.flagged.few` | {n} označene | {n} означене | {n} işaretli | {n} flagged |
|  | `count.flagged.other` | {n} označenih | {n} означених | {n} işaretli | {n} flagged |

## P01 · Porodica (admin, D-053 izmena 2026-12-12)
Ekran i drawer stavka samo za `admin`. Turski je nacrt; treba da ga proveri izvorni govornik.

| Grupa | Ključ | sr-Latn | sr-Cyrl | tr | en |
|---|---|---|---|---|---|
| Porodica | `family.title` | Porodica | Породица | Aile | Family |
|  | `family.role.admin` | Administrator | Администратор | Yönetici | Admin |
|  | `family.role.adult` | Odrasli | Одрасли | Yetişkin | Adult |
|  | `family.role.kid` | Dete | Дете | Çocuk | Child |
|  | `family.plan.used` | Plan | План | Plan | Plan |
|  | `family.used` | {percent}% plana | {percent}% плана | Planın %{percent} kadarı | {percent}% of the plan |
|  | `family.used.little` | manje od 1% plana | мање од 1% плана | Planın %1'inden az | less than 1% of the plan |
|  | `family.review.title` | AI pregled dečjih poruka | АИ преглед дечјих порука | Çocuk mesajlarının yapay zekâ kontrolü | AI review of the children's messages |
|  | `family.review.body` | Troši plan administratora i ne ulazi u potrošnju članova. | Троши план администратора и не улази у потрошњу чланова. | Yöneticinin planından harcanır, üyelerin harcamasına eklenmez. | Uses the admin's plan and is not part of anyone's own spending. |
|  | `family.pack` | Paket | Пакет | Paket | Pack |
|  | `family.pack.6-8` | 6–8 godina | 6–8 година | 6–8 yaş | 6–8 years |
|  | `family.pack.9-12` | 9–12 godina | 9–12 година | 9–12 yaş | 9–12 years |
|  | `family.pack.13-17` | 13–17 godina | 13–17 година | 13–17 yaş | 13–17 years |
|  | `family.pack.6-8.hint` | Kratki i jednostavni odgovori za dete koje tek uči da čita. | Кратки и једноставни одговори за дете које тек учи да чита. | Okumayı yeni öğrenen çocuk için kısa ve basit cevaplar. | Short, simple answers for a child who is still learning to read. |
|  | `family.pack.9-12.hint` | Jasni odgovori i pomoć oko domaćeg, korak po korak. | Јасни одговори и помоћ око домаћег, корак по корак. | Açık cevaplar ve adım adım ödev yardımı. | Clear answers and step-by-step homework help. |
|  | `family.pack.13-17.hint` | Otvoreniji odgovori za tinejdžera, uz isti pregled poruka kao kod mlađih. | Отворенији одговори за тинејџера, уз исти преглед порука као код млађих. | Gençler için daha açık cevaplar; mesaj kontrolü küçüklerdekiyle aynı. | More open answers for a teenager, with the same message review as for younger children. |
|  | `family.text.edit` | Izmeni tekst | Измени текст | Metni düzenle | Edit text |
|  | `family.text.edited` | Izmenjen | Измењен | Değiştirildi | Edited |
|  | `family.text.title` | Tekst za: {name} | Текст за: {name} | {name} için metin | Text for: {name} |
|  | `family.text.pack` | Paket {pack} | Пакет {pack} | Paket: {pack} | Pack: {pack} |
|  | `family.text.style` | Kako piše | Како пише | Nasıl yazar | How it writes |
|  | `family.text.homework` | Domaći zadatak | Домаћи задатак | Ödev | Homework |
|  | `family.text.safety` | Bezbednosna pravila | Безбедносна правила | Güvenlik kuralları | Safety rules |
|  | `family.text.safety_note` | Ova pravila važe uvek i ne mogu se menjati. Štite dete i kad se ostatak teksta promeni. | Ова правила важе увек и не могу се мењати. Штите дете и кад се остатак текста промени. | Bu kurallar her zaman geçerlidir ve değiştirilemez. Metnin geri kalanı değişse de çocuğu korur. | These rules always apply and cannot be changed. They protect the child even when the rest of the text changes. |
|  | `family.text.auto` | Jezik i država se dodaju automatski. | Језик и држава се додају аутоматски. | Dil ve ülke otomatik olarak eklenir. | The language and the country are added automatically. |
|  | `family.text.counter` | {count} / 1000 znakova | {count} / 1000 знакова | {count} / 1000 karakter | {count} / 1000 characters |
|  | `family.text.too_long` | Tekst je predugačak. Skrati ga na 1000 znakova. | Текст је предугачак. Скрати га на 1000 знакова. | Metin çok uzun. 1000 karaktere kadar kısalt. | The text is too long. Shorten it to 1000 characters. |
|  | `family.text.empty` | Polje ne sme da bude prazno. | Поље не сме да буде празно. | Alan boş olamaz. | The field cannot be empty. |
|  | `family.text.restore` | Vrati početni tekst | Врати почетни текст | İlk metne dön | Restore the original text |
|  | `family.text.restore_title` | Vratiti početni tekst? | Вратити почетни текст? | İlk metne dönülsün mü? | Restore the original text? |
|  | `family.text.restore_body` | Tvoje izmene za paket {pack} biće obrisane. | Твоје измене за пакет {pack} биће обрисане. | {pack} paketindeki değişikliklerin silinecek. | Your changes to the {pack} pack will be deleted. |
|  | `family.text.restore_confirm` | Vrati | Врати | Dön | Restore |
|  | `family.text.discard_title` | Odbaciti izmene? | Одбацити измене? | Değişiklikler atılsın mı? | Discard changes? |
|  | `family.text.discard_body` | Nisu sačuvane. | Нису сачуване. | Kaydedilmediler. | They are not saved. |
|  | `family.text.discard` | Odbaci | Одбаци | At | Discard |
|  | `family.text.keep_editing` | Nastavi uređivanje | Настави уређивање | Düzenlemeye devam et | Keep editing |
|  | `family.text.pack_change` | Izmenjen tekst ostaje uz paket {old}. Paket {new} koristi svoj tekst. | Измењен текст остаје уз пакет {old}. Пакет {new} користи свој текст. | Değiştirdiğin metin {old} paketinde kalır. {new} paketi kendi metnini kullanır. | Your edited text stays with the {old} pack. The {new} pack uses its own text. |
|  | `family.text.language` | Tekst je na jeziku deteta ({language}). Piši na tom jeziku. | Текст је на језику детета ({language}). Пиши на том језику. | Metin çocuğun dilinde ({language}). Bu dilde yaz. | The text is in the child's language ({language}). Write in that language. |
|  | `family.text.save_pack` | Prvo sačuvaj paket. | Прво сачувај пакет. | Önce paketi kaydet. | Save the pack first. |
|  | `help.name` | Za pomoć je tu: {name}. | За помоћ је ту: {name}. | Yardım için: {name}. | For help: {name}. |
|  | `help.nobody` | Obrati se osobi koja vodi aplikaciju. | Обрати се особи која води апликацију. | Uygulamayı yöneten kişiye başvur. | Ask the person who runs the app. |
|  | `family.models.title` | Modeli | Модели | Modeller | Models |
|  | `family.models.body` | Koji model odgovara za svaku jačinu. Važi za sve članove, od sledeće poruke. | Који модел одговара за сваку јачину. Важи за све чланове, од следеће поруке. | Her güç için hangi modelin yanıt vereceği. Herkes için, sonraki mesajdan itibaren geçerlidir. | Which model answers each strength. For every member, from the next message. |
|  | `family.models.default` | {model} (početni) | {model} (почетни) | {model} (varsayılan) | {model} (default) |
|  | `family.models.dearer` | {model} · {times}× skuplji | {model} · {times}× скупљи | {model} · {times}× daha pahalı | {model} · {times}× dearer |
|  | `family.models.cheaper` | {model} · {times}× jeftiniji | {model} · {times}× јефтинији | {model} · {times}× daha ucuz | {model} · {times}× cheaper |
|  | `family.models.same` | {model} · ista cena | {model} · иста цена | {model} · aynı fiyat | {model} · same price |
|  | `chat.nobody.title` | Još nijedan AI servis nije povezan. | Још ниједан сервис вештачке интелигенције није повезан. | Henüz hiçbir hizmet bağlı değil. | Nothing is connected yet. |
|  | `chat.nobody.body` | {help} | {help} | {help} | {help} |
|  | `review.off.title` | Dečje poruke se sada ne pregledaju | Дечје поруке се сада не прегледају | Çocukların mesajları şu anda incelenmiyor | Children's messages are not being reviewed |
|  | `review.off.body` | Nijedan povezan AI servis nema dozvolu za dečje poruke. | Ниједан повезан сервис вештачке интелигенције нема дозволу за дечје поруке. | Bağlı hiçbir yapay zekâ hizmetinin çocuk mesajları için izni yok. | No connected AI service is allowed to get children's messages. |
|  | `review.off.nothing` | Nove poruke se ne pregledaju. | Нове поруке се не прегледају. | Yeni mesajlar incelenmiyor. | New messages are not being reviewed. |
|  | `family.check` | Pregled poruka | Преглед порука | Mesaj kontrolü | Message review |
|  | `family.on` | Uključen | Укључен | Açık | On |
|  | `family.off` | Isključen | Искључен | Kapalı | Off |
|  | `family.plan` | Mesečni plan (krediti) | Месечни план (кредити) | Aylık plan (kredi) | Monthly plan (credits) |
|  | `family.saved` | Sačuvano | Сачувано | Kaydedildi | Saved |
|  | `family.save_failed` | Nije sačuvano. Pokušaj ponovo. | Није сачувано. Покушај поново. | Kaydedilemedi. Tekrar dene. | Not saved. Try again. |
|  | `family.retry` | Podaci nisu stigli. Pokušaj ponovo. | Подаци нису стигли. Покушај поново. | Bilgiler yüklenemedi. Tekrar dene. | The data did not load. Try again. |
