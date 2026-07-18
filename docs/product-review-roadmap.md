# 90X Ürün Denetimi — Değerlendirme ve Uygulama Planı

Bu doküman, 2026-07-18 tarihli kapsamlı Türkçe ürün/UX denetimine verilen
yanıttır: hangi bulgular kod tabanında doğrulandı, nerede katılıyorum/nerede
itiraz ediyorum, ve somut bir uygulama sırası. Amaç yeni bir "büyük fikir"
eklemek değil — mevcut denetimi mühendislik açısından uygulanabilir hale
getirmek.

## Genel görüş

Denetimin ana tezine katılıyorum: **ürün artık teknik olarak kullanılabilir,
darboğaz ürün değil dağıtım/likidite.** Skorlama tablosu isabetli — özellikle
"Topluluk likiditesi: 1/10" ve "Retention: 2/10" doğru teşhis. Beş kullanıcılık
bir üründe feed sıralama algoritması veya E2EE protokolü yeniden yazmak
gerçekten yanlış öncelik olurdu; P0 listesi bunu doğru şekilde erteliyor.

Kod tabanında spot-check yaptım, iddiaların çoğu doğrulandı:

- **Günün Skoru hâlâ ikincil menüde.** `components/Navbar.tsx:92-97` — `game`
  linki `exploreLinks` (yani "Diğer"/"more" `<details>` menüsü) içinde,
  `primaryLinks` değil. Denetimin en kesin bulgusu.
- **CSP yok.** `next.config.ts:4-7` bunu kendi yorumunda itiraf ediyor:
  "no Content-Security-Policy yet". Repodaki ayrı `AUDIT.md` (İngilizce, daha
  önceki bir teknik denetim) bunu H-2 olarak zaten işaretlemiş ve hâlâ açık.
- **Moderasyon şeması tamamen yok.** `supabase/migrations/` içinde block,
  mute, report ile ilgili tek satır yok (5 migration dosyası var, hiçbiri
  bunu kapsamıyor). Bu gerçekten P0 seviyesinde bir güvenlik/retention açığı.
- **Hardcoded İngilizce string'ler doğrulandı.** `components/RecentMatchesSection.tsx:63`
  ("Recent Matches"), `components/PopularThisWeek.tsx:70` ("Popular this week"),
  `components/LeaguesSection.tsx:37` ("Browse by League") — anasayfa
  bileşenlerinde `messages/*.json` sözlüğüne bağlı olmayan sabit metinler var.
- **Event seti dar.** `lib/analytics.ts` yalnızca 11 event içeriyor
  (`signup_completed`, `first_log`, `log_match`, `rate_match`, `comment_added`,
  `daily_played`, `prediction_made`, `share_clicked`, `follow_user`,
  `post_created`, `post_replied`). Denetimin işaret ettiği huni event'leri
  (`landing_viewed`, `signup_started`, `feed_viewed`, `notification_opened`
  vb.) gerçekten eksik.
- **Migration kaynağı ikiliği doğrulandı.** `scripts/migrate-*.sql` altında 21
  eski script hâlâ repoda duruyor, yeni değişiklikler `supabase/migrations/`
  altında ilerliyor. Drift riski gerçek.
- **İki ayrı denetim belgesi var.** Repoda zaten İngilizce bir `AUDIT.md`
  (mimari/güvenlik/performans odaklı) mevcut. Bu doküman onu tekrarlamıyor,
  ürün/aktivasyon/retention tarafını tamamlıyor. İkisi birlikte okunmalı.

## Katıldığım noktalar

- **North Star metriği doğru çerçevelenmiş**: "haftada en az bir maç/futbol
  konuşmasıyla anlamlı etkileşim". Sayfa görüntüleme veya pasif takip
  saymamalı — buna katılıyorum.
- **Aktivasyon tanımının güçlendirilmesi gerekiyor.** Şu anki "kayıt sonrası
  herhangi bir aksiyon" ölçütü çok gevşek; "favori takım + en az bir
  maç + üç takip" önerisi doğru bar.
- **Editorial/resmi hesap önerisi düşük efor, yüksek etki.** Sahte kullanıcı
  üretmeden feed'i doldurmanın tek dürüst yolu bu. Katılıyorum.
- **Günlük oyunun retention motoru olarak öne çıkarılması** — kod
  kanıtıyla da doğrulandığı gibi (nav'da gömülü durumda) bu gerçekten en
  ucuz, en yüksek etkili tek değişikliklerden biri.
- **Moderasyon eksikliğinin P0'a alınması.** Bu bence denetimin en kritik
  tespiti; block/mute/report olmadan gerçek kullanıcı davetiyle büyümeye
  başlamak sorumsuzluk olur.

## Nüans / kısmen katılmadığım noktalar

- **Ölçümleme dediği "huni event'lerinin hepsi P0'a girsin" önerisine kısmen
  itiraz ediyorum.** Event enstrümantasyonu ucuz ama *okunması* pahalı —
  15+ yeni event eklemek, onları görselleştirecek bir dashboard olmadan
  gürültü üretir. Önce North Star + aktivasyon huninin 5-6 event'i (landing,
  signup_started, favorite_team_selected, first_follow, feed_viewed,
  activation_completed), gerisi P1'e kaysın.
- **"Password policy Supabase Auth platform ayarında doğrulanmalı" doğru ama
  bu bir kod değişikliği değil, bir Supabase Dashboard/CLI config kontrolü.**
  Bunu ayrı bir operasyonel checklist maddesi olarak işaretliyorum, PR ile
  çözülecek bir mühendislik görevi değil.
- **Feed sorgu mimarisinin yeniden yazımını (`feed_events` projection) P3'e
  itmesine katılıyorum ama daha ucuz bir ara adım var**: mevcut çoklu-kaynak
  sorguyu bozmadan, cursor tutarsızlığını azaltacak tek bir "en eski dahil
  edilen timestamp" alt sınırı eklemek. Bu bir günlük iş, tam projection
  değil.
- **"90X Resmî" editorial hesabı önerisine katılıyorum ama** bunun gerçek bir
  kullanıcı hesabı değil, `is_editorial` bayraklı, UI'da rozetle işaretlenmiş
  bir hesap olması gerekir — aksi halde şeffaflık sorunu olur (kullanıcılar
  organik içerikle editorial içeriği ayırt edemez). Denetim bunu belirtmemiş,
  ekliyorum.

## Uygulama planı

### P0 — Likidite ve güvenli beta (önerilen: 1-2 hafta, sıralı)

| # | İş | Dokunulan alan | Efor |
|---|----|----|------|
| 1 | Moderasyon şeması: `blocked_users`, `muted_users`, `reports` tabloları + RLS | yeni migration | Orta |
| 2 | Block/mute/report UI: profil ve gönderi aksiyon menüsüne entegrasyon | `components/`, ilgili API route'lar | Orta |
| 3 | Günün Skoru'nu `primaryLinks`'e taşı (Navbar.tsx:86-91) | `components/Navbar.tsx` | Düşük |
| 4 | Mevcut kullanıcılar için favori takım tamamlama kartı (soft nudge, kapatılabilir) | profil/feed üstü banner | Düşük-Orta |
| 5 | Aktivasyon huninin çekirdek event'leri (6 event, yukarıda listelendi) | `lib/analytics.ts` + call site'lar | Düşük-Orta |
| 6 | Anasayfa hardcoded İngilizce string temizliği (en az 3 doğrulanan dosya) + CI'de kalan taraması | `components/RecentMatchesSection.tsx`, `PopularThisWeek.tsx`, `LeaguesSection.tsx`, `messages/*.json` | Düşük |
| 7 | `90X Resmî` editorial hesap + `is_editorial` bayrağı + ilk 30 seed içerik | migration + seed script | Orta |

Bu fazda yeni büyük özellik yok — denetimin kendi önerisiyle hemfikirim.

### P1 — İlk geri dönüş döngüsü (2-4 hafta)

- Signed-in kişiselleştirilmiş anasayfa (Günün Skoru + favori takım maçı +
  takip akışı + tamamlanmamış onboarding kartı)
- Composer boş-durum prompt'ları (editoryal olarak değiştirilebilir liste)
- Bildirim merkezi ("Tüm bildirimler" sayfası + zaman gruplaması + gerçekten
  görüntülenince okundu sayma)
- Kalan huni event'leri (notification_opened, reply_received, day1/day7
  return)
- CSP'yi report-only modda etkinleştirme (mevcut `next.config.ts` yorumunda
  zaten planlanmış — H-2'yi kapatmanın ilk adımı)

### P2 — Topluluk büyümesi (1-2 ay, ön koşul: 50-100 HAK)

Denetimdeki sıralamaya aynen katılıyorum: davet linki, takım bazlı keşif,
feed ranking v1, gerçek zamanlı bildirim. Bunları erken başlatmak israf olur.

### P3 — Ölçek ve sertleştirme

`feed_events` projection/RPC, migration kaynağını tek noktaya indirme
(`scripts/migrate-*.sql` arşivleme), RLS policy konsolidasyonu, CSP
enforcement, mesajlaşmada cihaz doğrulama/güvenlik numarası.

## Şimdilik yapılmaması gerekenler

Denetimin listesine katılıyorum (AI feed algoritması, yeni E2EE protokolü,
grup sohbeti, mikroservisler, premium özellikler vb.) — hiçbiri likidite
sorununu çözmüyor.

## Sıradaki adım

Bu doküman bir plan, kod değişikliği değil. P0 tablosundaki 7 maddeden
hangisiyle başlanacağı onaylanmalı — önerim sıradaki gibi 1→2→3→5→6→4→7,
çünkü moderasyon şeması olmadan gerçek kullanıcı davet etmek riskli, ve
nav değişikliği (#3) tek satırlık bir dizi yeniden sıralama.
