# 90X Ürün Denetimi — Değerlendirme ve Detaylı Uygulama Planı

Bu doküman iki parçadan oluşuyor: (1) 2026-07-18 tarihli kapsamlı Türkçe
ürün/UX denetimine verilen değerlendirme, (2) kod tabanında doğrulanmış,
dosya/satır seviyesinde somutlaştırılmış, hiçbir maddeyi atlamayan detaylı
uygulama planı. Plan, gerçek kod tabanı taraması (migration'lar, API route
şablonları, i18n sistemi, feed mimarisi, analytics, composer, onboarding)
sonucunda yazıldı — varsayım değil, doğrulanmış bulgu içeriyor.

İlgili diğer belge: repo kökündeki `AUDIT.md` (İngilizce, mimari/güvenlik/
performans odaklı teknik denetim). Bu ikisi birlikte okunmalı; CSP ve rate
limit bulguları her iki belgede de aynı.

---

## Genel görüş (özet)

Ana teze katılıyorum: ürün teknik olarak hazır, darboğaz likidite ve
dağıtım. Skorlama tablosu isabetli. Beş kullanıcılık bir üründe feed
algoritması veya E2EE protokolü yeniden yazmak yanlış öncelik olur; P0
listesi bunu doğru şekilde erteliyor.

**Katıldığım noktalar:** North Star metriği doğru çerçevelenmiş; aktivasyon
tanımının güçlendirilmesi gerekiyor; editorial hesap önerisi düşük efor/
yüksek etki; günlük oyunun retention motoru olarak öne çıkarılması (kod
kanıtıyla doğrulandı — nav'da gömülü); moderasyon eksikliğinin P0'a
alınması en kritik tespit.

**Nüans getirdiğim noktalar:** huni event'lerinin hepsini P0'a almak yerine
çekirdek 6 event'le başlamak (event'leri *okuyacak* bir sink/dashboard
olmadan enstrümantasyon gürültü üretir — aşağıda ayrı madde); editorial
hesabın `is_editorial` bayrağıyla şeffaf işaretlenmesi gerektiği (denetimde
yoktu); CSP'nin bu kod tabanında beklenenden daha büyük bir iş olduğu —
576 satırda `style={{}}` kullanımı var (52 dosya), bu da `style-src`
için `'unsafe-inline'` gerekliliği veya çok daha büyük bir Tailwind/CSS
modülü göçü anlamına geliyor (aşağıda P1-CSP maddesinde detaylı).

---

## Kod tabanında doğrulanan mimari gerçekler (planın dayandığı temel)

Bunlar üç ayrı derin kod taraması ile doğrulandı; plandaki her madde bu
gerçeklere göre yazıldı.

1. **Migration ikiliği gerçek ve kaynağı belli.** `supabase/migrations/`
   (5 dosya, `YYYYMMDDHHMMSS_snake_case.sql`, `scripts/check-migrations.mjs`
   ile CI'de doğrulanıyor) yalnızca dosya adı kuralını kontrol ediyor —
   check script'in kendi uyarısı: *"the bulk of the schema lives in
   hand-applied scripts/migrate-*.sql files that this check does NOT
   validate"*. `20260716143630_emergency_rls_hardening.sql` dosyasının
   başındaki not bunu resmen doğruluyor: **`scripts/` gerçek şema kaynağı**,
   `supabase/migrations/` yeni üstüne inşa ediyor. 21 script dosyası hiçbir
   tooling/CI tarafından referans alınmıyor, elle Supabase SQL editöründe
   çalıştırılıyor.
2. **Canonical migration SQL kuralları** (yeni moderasyon migration'ı bunu
   taklit etmeli): `(select auth.uid())` (bare `auth.uid()` değil),
   `drop policy if exists ... ; create policy ...`, politika adı formatı
   `"<tablo>: <fiil/açıklama>"`, `to authenticated`/`to anon, authenticated`
   açık rol hedefleme, index adı `<tablo>_<açıklama>_idx`, trigger
   fonksiyonları `SECURITY DEFINER SET search_path = pg_catalog, public`,
   `begin;`/`set local lock_timeout='5s';`/`commit;` sarmalama.
3. **API route şablonu net.** `lib/api-auth.ts::requireUser(rateKey, limit,
   windowMs)` her mutating route'ta kullanılıyor; `getUser()` ile JWT
   doğrulanıyor (`getSession()` değil). Toggle-tarzı aksiyonlar (follow,
   like) `30-60/dk`, içerik üretimi (post) `5/dk` alıyor. `lib/rate-limit.ts`
   Upstash Redis varsa dağıtık, yoksa in-memory fallback — yeni action'lar
   için ek kod gerekmiyor, sadece `requireUser('block', N, ms)` çağrısı.
4. **Bildirimler yalnızca `SECURITY DEFINER` trigger ile yazılabiliyor**,
   client hiçbir zaman doğrudan insert edemiyor — moderasyon bildirimleri
   de bu deseni izlemeli.
5. **Feed 4-6 kaynağı ayrı sorgulayıp uygulama katmanında birleştiriyor**
   (`lib/feed-server.ts`), her kaynak `admin` (service-role) client
   kullanıyor, cursor = son öğenin timestamp'i, her kaynağa ayrı ayrı
   uygulanıyor ("fan-out cursor"). Following/Discover tab çözümleme mantığı
   hem `app/[locale]/feed/page.tsx` hem `app/api/feed/route.ts`'de
   **tekrarlanmış** — drift riski, P0/P1'de küçük bir refactor fırsatı.
6. **i18n sistemi hand-rolled, `messages/en.ts` + `messages/tr.ts`**
   (JSON değil, `.ts`), `satisfies Dictionary` ile derleme zamanı anahtar
   paritesi garantili — ama bu yalnızca *yapısal* pariteyi yakalıyor,
   dictionary dışında kalan hardcoded string'leri değil. **Dört paralel
   i18n mekanizması** tespit edildi: (a) gerçek dictionary sistemi,
   (b) satır içi `locale === 'tr' ? x : y` ternary'ler (~15+ tek dosyada),
   (c) bileşen-içi kopya `{en:{},tr:{}}` objeleri (MessagesClient,
   NotificationsBell, not-found), (d) düz hardcoded İngilizce (çoğunluk).
7. **Realtime yalnızca `direct_messages` tablosunda açık**
   (`alter publication supabase_realtime add table`). `notifications`
   tablosunda realtime yok — bildirim paneli 60 saniyelik polling kullanıyor.
8. **Composer'da rotating prompt için hazır bir config-array deseni yok**
   ama `match_reference` toggle'ı (`components/PostComposer.tsx`) taklit
   edilebilecek bir örnek sunuyor. Placeholder tek sabit string, dizi değil.
9. **Anasayfa herkes için aynı statik/ISR sayfa** (`revalidate = 300`),
   bilinçli olarak auth'a göre dallanmıyor (yorum: "forking on auth would
   break ISR for no gain"). Giriş yapmış kullanıcıya özel içerik yalnızca
   `YourTeamSection.tsx` gibi client-side kendini gizleyen bileşenlerle
   ekleniyor. Yeni signed-in içerik de bu deseni izlemeli.
10. **Onboarding tek seferlik, kalıcı durum yok.** `welcome/page.tsx` her
    ziyarette yeniden hesaplanıyor, DB'de "onboarding tamamlandı" diye bir
    alan yok. Aktivasyon checklist kartı için ya yeni bir `users` kolonu
    (`onboarding_completed_at`) ya da tamamen türetilmiş (DB'den hesaplanan)
    bir gösterim gerekiyor.
11. **`AnalyticsEvent` union'da `comment_added`, `follow_user`,
    `prediction_made` tanımlı ama hiçbir call site'ı yok** — gerçek
    kullanıcı aksiyonları track edilmiyor. Event'ler yalnızca Vercel
    Analytics'e gidiyor, **sorgulanabilir hiçbir sink/dashboard yok**.

---

## Bağımlılık sırası (neden bu sıra)

```
Moderasyon şeması (0.1) ──┬─→ Moderasyon UI (0.1b) ──→ [gerçek kullanıcı daveti güvenli]
                          │
Nav reorder (0.2) ────────┼─→ [bağımsız, hemen yapılabilir]
                          │
Aktivasyon event'leri(0.4)┼─→ Aktivasyon checklist kartı (0.3) ─→ P1 kişisel anasayfa
                          │
Editorial hesap (0.6) ────┴─→ Seed içerik ─→ [Discover boş görünmüyor] ─→ P1 composer prompt'ları
                                                                        └─→ P2 "bu maçı izleyenler"

i18n envanteri (0.5) ── bağımsız, paralel yürütülebilir, CI guard'ı P1'e sarkabilir
CSP report-only (P1) ── moderasyon/nav'dan bağımsız ama inline-style envanteri gerektirir (büyük iş)
Migration konsolidasyonu (P3) ── moderasyon migration'ı YENİ ve supabase/migrations/'da olacağından
                                  bu maddeyi engellemiyor, paralel yürütülebilir
```

---

## P0 — Likidite ve güvenli beta (1-2 hafta)

### 0.1 — Moderasyon sistemi: blocked_users, muted_users, reports

**Migration** — yeni dosya `supabase/migrations/<timestamp>_add_moderation_tables.sql`,
`20260717083635_add_ephemeral_e2ee_messages.sql`'in stilini birebir taklit
ederek (self-contained, scripts/'e bağımlı değil):

- [ ] `blocked_users(id, blocker_id → users, blocked_id → users, created_at, UNIQUE(blocker_id, blocked_id), CHECK(blocker_id <> blocked_id))`
- [ ] `muted_users(id, muter_id → users, muted_id → users, created_at, UNIQUE(muter_id, muted_id), CHECK(muter_id <> muted_id))`
- [ ] `reports(id, reporter_id → users, target_type CHECK IN ('user','post','comment'), target_id uuid, reason CHECK IN ('spam','harassment','inappropriate','other'), detail text, status CHECK IN ('open','reviewed','dismissed') DEFAULT 'open', created_at, reviewed_at, reviewed_by → users nullable)`
- [ ] RLS: `blocked_users`/`muted_users` — insert/delete yalnızca `blocker_id = (select auth.uid())`; select yalnızca kendi listeni görebilme (herkese açık değil — `user_follows`'un aksine, engelleme listesi gizli kalmalı, aksi halde kimin kimi engellediği ifşa olur)
- [ ] RLS: `reports` — insert yalnızca `reporter_id = (select auth.uid())`; select **hiç kimseye açık değil client tarafında** (yalnızca admin/service-role okur) — `notifications` tablosunun "yalnızca trigger yazar" desenine benzer şekilde, burada "yalnızca sahibi insert eder, kimse select edemez" deseni
- [ ] Index: `blocked_users_blocker_idx`, `blocked_users_blocked_idx`, `muted_users_muter_idx`, `reports_target_idx`, `reports_status_idx`
- [ ] **Feed/görünürlük entegrasyonu — kritik, denetimde atlanmış**: engellenen/beni engelleyen kullanıcının içeriği feed'den, arama sonuçlarından ve profil ziyaretinden nasıl filtrelenecek? İki seçenek: (a) `lib/feed-server.ts`'deki her kaynak sorgusuna `NOT IN (SELECT blocked_id ...)` filtresi eklemek (basit ama 6 sorgunun hepsine dokunmak gerekir), (b) bir `is_blocked_pair(uid, other_uid)` SQL fonksiyonu yazıp uygulama katmanında post-filter yapmak. Öneri: (a) — feed zaten admin-client ile 6 ayrı sorgu yapıyor, filtre eklemek marjinal maliyet.
- [ ] Sessize alınan (muted) kullanıcının içeriği feed'de **görünsün ama bildirim üretmesin** mi, yoksa tamamen mi gizlensin? Ürün kararı gerekiyor — Twitter modeli (gizle) öneriyorum, denetimde netleştirilmemiş.

**API route'lar** (`app/api/block-user/route.ts`, `app/api/mute-user/route.ts`,
`app/api/report/route.ts`) — `app/api/follow-user/route.ts` toggle deseni
block/mute için, `app/api/post/route.ts` validasyon deseni report için:

- [ ] `POST /api/block-user` — `requireUser('block', 30, 60_000)`, toggle (var olan kaydı sil, yoksa ekle), `userId === session.user.id` reddi, **block edilince otomatik unfollow her iki yönde de** (ürün kararı, çoğu platformun standardı)
- [ ] `POST /api/mute-user` — `requireUser('mute', 30, 60_000)`, aynı toggle deseni
- [ ] `POST /api/report` — `requireUser('report', 5, 300_000)` (5 dk'da 5 — toggle'dan çok daha sıkı, kitlesel-raporlama istismarına karşı), `target_type`/`target_id`/`reason` validasyonu, `target_id`'nin gerçekten var olduğunu FK-hata-yerine-temiz-400 deseniyle önceden kontrol et (post/comment/user route'larındaki gibi)
- [ ] Rate limit anahtarlarının `lib/rate-limit.ts`'e yeni kod eklemesi gerekmiyor, sadece yeni `rateKey` string'leri

**UI entegrasyonu — denetimde "components/ ve API route'lara entegre et"
denmiş ama şu an hiçbir yerde "..." / kebab-menu bileşeni yok, sıfırdan
inşa gerekiyor:**

- [ ] Yeni paylaşılabilir `PostActionsMenu` bileşeni (post/comment kartlarının
      sağ üstüne "..." menü) — Rapor Et seçeneği (post/comment için)
- [ ] Profil sayfasına (`app/[locale]/members/[username]/page.tsx`) Engelle/
      Sessize Al/Rapor Et aksiyonları — mevcut Takip Et/Mesaj butonlarının
      yanına, muhtemelen aynı "..." menü deseniyle
- [ ] Engellenen kullanıcı listesi + geri alma — `app/[locale]/settings/page.tsx`
      içine yeni bir bölüm ("Engellenen Kullanıcılar")
- [ ] Rapor gönderim formu (kısa modal: sebep seçimi + opsiyonel detay metni)
- [ ] Engellenmiş bir kullanıcının profilini ziyaret edince gösterilecek
      boş/engellenmiş durumu ekranı

**Test:**

- [ ] Engelleme sonrası feed/arama/profilde karşılıklı görünmezlik
- [ ] Kendi kendini engelleme/rapor etme reddi
- [ ] Rate limit aşımı 429
- [ ] RLS: başka bir kullanıcının `reports` satırlarını select edemediğinin doğrulanması

### 0.2 — Günün Skoru'nu primary nav'a taşı

- [ ] `components/Navbar.tsx:86-97` — `game` linkini `exploreLinks`'ten
      `primaryLinks`'e taşı (5 öğe olacak: Maçlar, Akış, Günün Skoru, Üyeler,
      Listeler — sırayı denetimdeki önericiye göre ayarla, "Diğer" altında
      Oyuncular/Ligler/Dünya Kupası kalsın)
- [ ] `mobileLinks` zaten `[...primaryLinks, ...exploreLinks]` olduğundan
      mobil menü otomatik güncellenir — ek iş yok
- [ ] i18n: `nav.game` zaten mevcut (messages/en.ts, messages/tr.ts), yeni
      çeviri gerekmiyor
- [ ] Görsel kontrol: 5 primary link genişlikte taşma yapıyor mu (mobil
      breakpoint'te `nav-desktop` class'ı zaten gizleniyor, sorun sadece
      geniş ekran orta genişliklerde olabilir — manuel kontrol gerekli)

### 0.3 — Mevcut kullanıcılar için aktivasyon checklist kartı

- [ ] Yeni `users.onboarding_dismissed_at timestamptz null` kolonu (kart
      kapatılabilir olmalı, denetimin talebi) — migration
- [ ] Kart durumu tamamen türetilmiş veriden hesaplanacak (persisted "adım
      tamamlandı" state'i yok, `welcome/page.tsx`'in zaten yaptığı gibi):
      favori takım var mı (`users.favorite_team_id`), en az 1 maç
      kaydı/puanı var mı (`user_match_logs`/`user_match_ratings`), en az 3
      takip var mı (`user_follows` count), en az 1 post/yorum var mı
- [ ] Yeni `ActivationChecklist` client bileşeni — `YourTeamSection.tsx`'in
      "static SSR shell + client-side kendini gizleme" desenini izlemeli
      (ISR'ı bozmamak için), tamamlanma yüzdesi progress bar, "Kapat"
      butonu → `onboarding_dismissed_at` set eder
- [ ] Yerleşim: anasayfa (`YourTeamSection`'ın yanına/altına) VEYA
      `feed/page.tsx` üstüne — denetim ikisini de öneriyor, ikisine de
      koymak yerine feed üstüne koymak öneriyorum (anasayfa zaten kalabalık,
      bkz. 0.5 altındaki anasayfa sadeleştirme notu)
- [ ] %100 tamamlanınca kart otomatik kaybolmalı (dismissed olmasa bile)

### 0.4 — Aktivasyon huninin çekirdek event'leri

- [ ] `lib/analytics.ts`'teki `AnalyticsEvent` union'ına ekle: `landing_viewed`,
      `signup_started`, `favorite_team_selected`, `first_follow_completed`,
      `feed_viewed`, `activation_completed`
- [ ] Call site'lar: `app/[locale]/page.tsx` (landing_viewed — ama sayfa ISR
      statik, client-side bir mount effect'i gerekiyor, server component'te
      track çağrılamaz), `SignupClient.tsx` (signup_started, form submit
      anında), `setup-profile/page.tsx` (favorite_team_selected, zaten
      `signup_completed` var oraya ek), `welcome/page.tsx` veya
      `FollowSuggestions.tsx` (first_follow_completed), `feed/page.tsx`
      client mount (feed_viewed), yeni `ActivationChecklist` bileşeninin
      %100 olduğu an (activation_completed)
- [ ] **Dead event'leri canlandır**: `comment_added` → `MatchActions.tsx`
      yorum submit noktasına, `follow_user` → `FollowButton.tsx`'e,
      `prediction_made` zaten `PredictionForm.tsx`'te olmalı ama agent
      raporunda call site bulunamadı — doğrulanıp eklenmeli
- [ ] **Sink kararı (P0'da netleştirilmesi gereken açık nokta):** şu an
      hiçbir event sorgulanamıyor (yalnızca Vercel Analytics dashboard'u,
      uygulama içi değil). Huni raporu üretebilmek için ya (a) basit bir
      `analytics_events` Supabase tablosu + admin-only sorgu sayfası (P0'da
      küçük, ~1 günlük iş) ya da (b) Vercel Analytics'in kendi paneline
      güvenip P1'e PostHog geçişini planlamak. **Öneri: (a)** — aksi halde
      "Signup → activation hunisi ölçülebilir" başarı kriteri karşılanamaz.

### 0.5 — Türkçe hardcoded string temizliği + CI guard

Üçüncü ajan taramasında bulunan **kesin liste** (öncelik sırasına göre,
etki/görünürlüğe göre gruplu):

**Tier 1 — en yüksek trafik, en görünür (bu sprintte bitmeli):**
- [ ] `components/PageBanner.tsx` — `SECTIONS` map'i (Feed, Matches, Beat
      the Model, Leagues, Members, Lists, My Tickets, Settings, Search,
      Daily Challenge, Notifications, Players, About, Contact, Privacy,
      Terms) — hemen hemen her sayfanın başlığını besliyor, TR kullanıcı
      her sayfada İngilizce başlık görüyor
- [ ] `components/MatchActions.tsx` — en çok kullanılan etkileşim bileşeni,
      ~25 hardcoded string (liste yukarıdaki araştırmada tam)
- [ ] `app/[locale]/settings/page.tsx` + `components/EmailPreferences.tsx`
      — hiç i18n import'u yok, tamamen İngilizce
- [ ] `app/[locale]/match/[id]/page.tsx` — 946 satırlık dosyada 20+ hardcoded
      string ("Half Time" gibi zaten var olan bir dict key'i kullanmayanlar
      dahil — bug niteliğinde)
- [ ] `components/FollowButton.tsx` — "Follow"/"Following"/"Unfollow", app
      genelinde onlarca yerde kullanılıyor

**Tier 2 — orta trafik:**
- [ ] `app/[locale]/world-cup/page.tsx` — sayfa gövdesi %100 İngilizce
- [ ] `app/[locale]/leagues/page.tsx`, `leagues/[slug]/page.tsx` (Fixtures/
      Standings/MP-W-D-L-GD başlıkları)
- [ ] `app/[locale]/players/page.tsx`, `players/[slug]/page.tsx`
- [ ] `app/[locale]/lists/[id]/page.tsx`, `lists/create/page.tsx`
- [ ] `app/[locale]/tickets/page.tsx`
- [ ] `app/[locale]/members/[username]/page.tsx` — ~20 satır içi ternary +
      ternary'siz kalan İngilizce parçalar; `followers/page.tsx`,
      `following/page.tsx` sıfır i18n
- [ ] `app/[locale]/game/PredictionForm.tsx`
- [ ] `components/RecentReviewsSection.tsx`, `FeaturedMatches.tsx`,
      `WorldCupBanner.tsx`, `YourTeamSection.tsx` (anasayfa, Tier-1'e yakın
      önem)
- [ ] `components/MatchTicket.tsx`, `MatchTimeline.tsx`, `MatchLineups.tsx`,
      `RoundSchedule.tsx`, `WeeklySchedule.tsx`, `PlayerRating.tsx`

**Tier 3 — düşük trafik / düşük risk ama tutarlılık için gerekli:**
- [ ] `app/[locale]/about/page.tsx`, `contact/page.tsx` — ternary bile yok,
      sıfırdan i18n gerekiyor
- [ ] `lib/email-templates.ts` — transactional e-postalar (streak reminder,
      weekly digest) TR kullanıcıya da İngilizce gidiyor — locale parametresi
      hiç yok, `users.locale` veya tarayıcı tercihi kaydı gerekebilir
- [ ] `app/opengraph-image.tsx`, `match/[id]/opengraph-image.tsx` — OG
      görselleri locale'siz
- [ ] Parallel-sistem temizliği: `components/MessagesClient.tsx`,
      `NotificationsBell.tsx`, `not-found.tsx` içindeki bağımsız
      `{en:{},tr:{}}` objelerini merkezi `messages/` sözlüğüne taşı (mimari
      tutarlılık, acil değil ama borç)
- [ ] **Bug not**: `MessagesClient.tsx` satır ~203'te `device_name` her
      zaman `'Mobil tarayıcı'/'Web tarayıcısı'` TR yazıyor, kullanıcının
      gerçek locale'ine bakmıyor — düzeltilmeli

**CI guard:**
- [ ] Hazır bir i18n eslint plugin'i yok (`eslint-plugin-i18next` vb.
      kurulu değil) ve bu kod tabanında `style={{}}` çok yoğun olduğundan
      hazır "no-literal-string" kuralları çok fazla yanlış pozitif üretir.
      Öneri: **özel bir script** (`scripts/check-hardcoded-strings.mjs`) —
      JSX text node'larını ve `placeholder=`/`aria-label=`/`title=`/`alt=`
      attribute'larını AST ile tarayıp bilinen İngilizce kelime
      pattern'lerine (büyük harfle başlayan çok kelimeli string'ler vb.)
      karşı kontrol eden, whitelist dosyası olan bir script. CI'de
      `check:migrations` gibi ayrı bir adım olarak eklenmeli
      (`.github/workflows/ci.yml`). Bu script'i baştan sıfır-hata ile
      başlatmak imkansız (yukarıdaki envanter çok büyük) — önce mevcut
      ihlalleri bir "known issues" whitelist'e alıp, whitelist'te olmayan
      YENİ ihlalleri CI'de kırmalı (regresyon kilidi, retroaktif temizlik
      değil).

### 0.6 — 90X Resmî editorial hesabı + seed içerik

- [ ] `users` tablosuna `is_editorial boolean not null default false` kolonu
      (migration, `supabase/migrations/`)
- [ ] Editorial hesap oluşturma (elle veya seed script) + UI'da rozet
      (profil, post kartları, member listesi — `is_editorial` true ise
      küçük bir "Resmî" etiketi) — **denetimde eksikti, şeffaflık için
      zorunlu**
- [ ] Seed içerik script'i (`scripts/seed-editorial-content.js` benzeri,
      `scripts/sync.js`'in operasyonel script deseniyle tutarlı):
  - [ ] 30 başlangıç genel gönderisi
  - [ ] 20 kaliteli maç değerlendirmesi (geçmiş büyük maçlara `comments`
        tablosuna, `match_reference` kullanarak)
  - [ ] 10 liste (`lists` + `list_matches`)
  - [ ] Her büyük fikstür için 1 tartışma başlığı (post, `match_id` etiketli)
- [ ] Editoryal prompt havuzu (composer için, bkz. P1 0.4) burada da
      hazırlanmalı — aynı metin kaynağı iki yerde kullanılacak

---

## P1 — İlk geri dönüş döngüsü (2-4 hafta)

- [ ] **1.1 Kişiselleştirilmiş signed-in anasayfa** — mevcut ISR/statik
      anasayfa deseni korunarak (bkz. mimari gerçek #9), yeni client-side
      kendini gizleyen bileşenler: Günün Skoru widget'ı, favori takımın
      son/gelecek maçı (zaten `YourTeamSection.tsx` var, genişletilebilir),
      takip akışından son içerikler, paylaşım prompt'u, tamamlanmamış
      onboarding kartı (0.3'ten taşınabilir/genişletilebilir)
- [ ] **1.2 Composer prompt rotasyonu** — `messages/en.ts`/`tr.ts`'e
      `composerPrompts: string[]` dizisi ekle (0.6'daki editoryal prompt
      havuzuyla aynı kaynak), `PostComposer.tsx`'e küçük bir rotasyon
      `useEffect`'i (bileşen zaten `'use client'`, mevcut state plumbing'i
      var — mimari engel yok, agent raporunda doğrulandı)
- [ ] **1.3 Bildirim merkezi** — yeni `app/[locale]/notifications/page.tsx`
      (şu an hiç yok), zaman gruplaması (bugün/bu hafta/daha eski),
      `NotificationsBell.tsx`'teki "panel açılınca hepsini okundu say"
      mantığını "gerçekten görüntülenince okundu say" ile değiştir
      (IntersectionObserver, `FeedTimeline.tsx`'in zaten kullandığı
      pattern), 15 kayıt limitini kaldırıp sayfalama ekle
- [ ] **1.4 Kalan huni event'leri** — `notification_opened`,
      `reply_received`, `composer_opened`, `match_tagged`,
      `post_detail_opened`, `daily_game_viewed`; `day1`/`day7` dönüş oranı
      bir client event değil, 0.4'teki `analytics_events` tablosundan
      (veya seçilen sink'ten) hesaplanan bir **sorgu/rapor**, ayrı bir kod
      maddesi olarak planlanmalı
- [ ] **1.5 CSP report-only** — `next.config.ts`'in kendi yorumunda zaten
      planlanmış (H-2). **Kritik teknik not**: 576 satırda inline
      `style={{}}` kullanımı (52 dosya) var — React'in `style` attribute'u
      CSP `style-src` tarafından kısıtlanır. Ya `style-src 'unsafe-inline'`
      ile başlanır (script-src yine de sıkı tutulabilir, kısmi savunma) ya
      da inline style'ları CSS class'larına taşımak gerekir (bu proje zaten
      Tailwind kurulu ama neredeyse hiç kullanılmıyor — büyük bir refactor,
      P3'e kayabilir). **Öneri**: `style-src 'self' 'unsafe-inline'` ile
      report-only başlat, `script-src`/`connect-src`/`img-src` sıkı tut
      (Supabase URL + wss:, image proxy, hero video kaynağı allowlist'e
      eklenmeli), inline-style temizliği ayrı ve daha sonraki bir iş olarak
      not edilsin — hepsini aynı PR'da çözmeye çalışmak CSP'yi hiç
      göndermemekle sonuçlanır
- [ ] **1.6 Resmî haftalık tartışma/liste akışı** — 0.6'daki editorial
      hesabın devamı, haftalık kadans (cron/manuel)
- [ ] **1.7 Dinamik OG görselleri** — `app/opengraph-image.tsx` ve
      `match/[id]/opengraph-image.tsx` zaten var ama locale'siz; post/liste
      için de dinamik OG üretimi + locale desteği eklenmeli (0.5 Tier-3 ile
      birleştirilebilir)
- [ ] **1.8 Profil tamamlama göstergesi** — 0.3'ün profil sayfasındaki
      karşılığı (checklist anasayfada/feed'de zaten var, profilde küçük bir
      yüzde rozeti yeterli)
- [ ] **1.9 Editorial moderasyon nöbeti** — ilk yanıtları hızlı üretmek
      için süreç/operasyon maddesi, kod değişikliği değil

---

## P2 — Topluluk büyümesi (1-2 ay, ön koşul: 50-100 haftalık aktif kullanıcı)

- [ ] Davet linki (yeni `invites` tablosu + `/signup?ref=` işleme)
- [ ] Takım bazlı keşif sayfaları (`app/[locale]/teams/[slug]` gibi,
      şu an yok — yalnızca `leagues/[slug]` var)
- [ ] "Bu maçı izleyenler" sosyal keşfi (`match_watch_summary` tablosu zaten
      var, üzerine kullanıcı listesi UI'ı eklenebilir)
- [ ] Haftanın en iyi review/post/list derlemesi (editorial süreç + basit
      bir "en çok beğenilen" sorgusu)
- [ ] Feed ranking v1 — mimari gerçek #5'teki fan-out cursor korunarak,
      sıralamaya beğeni/favori takım/geçmiş davranış ağırlığı eklenmesi
      (tam yeniden yazım değil)
- [ ] Gerçek zamanlı bildirim — `notifications` tablosuna
      `alter publication supabase_realtime add table public.notifications;`
      (deseni `direct_messages`'ten zaten biliniyor, mimari gerçek #7)
- [ ] Paylaşılabilir günlük oyun kartı (`MatchTicket.tsx`'in canvas-çizim
      desenine benzer bir yaklaşım kullanılabilir)
- [ ] Üye profilinde gönderi konuşmalarına doğrudan bağlantı
- [ ] Takip önerilerinin ortak takım + ortak maç davranışıyla geliştirilmesi
      (`FollowSuggestions.tsx` üzerine)

---

## P3 — Ölçek ve güvenlik sertleştirme

- [ ] **Feed projection/RPC** — mimari gerçek #5'teki 4-6 kaynaklı fan-out
      sorguyu tek bir `feed_events` projection tablosuna veya güvenli bir
      SQL RPC'ye taşımak; aynı zamanda `app/[locale]/feed/page.tsx` ve
      `app/api/feed/route.ts` arasındaki tekrarlanan tab-çözümleme
      mantığını tek bir paylaşılan fonksiyona indirmek
- [ ] Cursor modelinin standardize edilmesi (yukarıdakiyle birlikte)
- [ ] RLS policy konsolidasyonu — `scripts/migrate-hardening.sql`'deki
      `user_follows_no_self` kısıtı `NOT VALID` olarak eklenmiş,
      `VALIDATE CONSTRAINT` ile doğrulanmalı; aynı aksiyon için birden
      fazla permissive policy olan tablolar taranmalı
- [ ] Eksik/duplicate foreign-key index temizliği (Supabase advisor
      çıktısına göre)
- [ ] CSP report-only → enforcement (1.5'in devamı, inline-style
      temizliğinin ardından)
- [ ] Yapılandırılmış request logging + hata izleme (Sentry/OpenTelemetry)
      — `AUDIT.md` M-4 ile aynı madde
- [ ] E2E test paketi (Playwright) — öncelikli senaryolar: kayıt → profil
      → takım seçimi → welcome; maç kaydetme/puanlama; genel gönderi;
      maç etiketli istatistik/kadro referansı; yanıt → bildirim →
      konuşmaya dönüş; takip/keşfet infinite scroll; mesaj cihaz kaydı →
      şifreleme → çözme → expiry; TR/EN locale geçişi; mobil navigasyon;
      canonical/hreflang doğrulaması; **yeni: block/mute sonrası
      görünmezlik, rapor akışı**
- [ ] Şema migration replay testi (temiz DB'de `scripts/` + 
      `supabase/migrations/` sırayla uygulanıp doğrulanması, CI'ye eklenmesi)
- [ ] `scripts/migrate-*.sql`'i arşivleme — tüm production şemayı
      `supabase/migrations/` zincirinde temsil etme (büyük, dikkatli
      planlanması gereken bir iş; moderasyon migration'ı zaten doğru
      dizinde başladığı için bu maddeyi engellemiyor)
- [ ] Mesajlaşmada cihaz doğrulaması ve güvenlik numarası/QR
- [ ] Veri dışa aktarma ve KVKK/GDPR süreçleri

---

## Operasyonel checklist (kod değişikliği değil — dashboard/config)

- [ ] Supabase Auth platform password policy doğrulaması (Dashboard/CLI):
      minimum 6, uppercase, lowercase, number, mümkünse leaked password
      protection — client tarafındaki kural (`signup` formu) zaten doğru,
      platform ayarının eşleştiği doğrulanmalı
- [ ] `pg_trgm` uzantısının `public` şemadan `extensions` şemasına taşınması
      (Supabase advisor bulgusu)
- [ ] Leaked password protection toggle (Supabase Dashboard)
- [ ] Upstash Redis hesabı + env değişkenleri (`UPSTASH_REDIS_REST_URL`,
      `UPSTASH_REDIS_REST_TOKEN`) — kod zaten hazır (`lib/rate-limit.ts`),
      sadece env eksik; bu tek başına H-3'ü kapatır
- [ ] Erişilebilirlik sweep: `Navbar.tsx:379` `Avatar` bileşeni ham
      `<img>` kullanıyor (next/image değil — performans notu, a11y değil
      ama ilişkili); "içeriğe atla" linki yok; focus-visible tutarlılığı;
      reduced-motion tercihi; kontrast taraması (axe/Lighthouse)

---

## Şimdilik yapılmaması gerekenler

Denetimin listesine aynen katılıyorum: gelişmiş AI feed algoritması, yeni
E2EE protokolü, grup sohbetleri, rozet sistemi genişletme, karmaşık lig/
takım toplulukları, ücretli e-posta/push altyapısı, premium özellikler,
yeni tahmin modelleri, mikroservis mimarisi, ücretli analytics ürünleri.

---

## Önerilen ilk uygulama sırası (P0 içinde)

1. **0.1 Moderasyon şeması + API** — hiçbir şey buna bağlı değil ama her
   şey (gerçek kullanıcı daveti) buna bağımlı; en riskli boşluk
2. **0.2 Nav reorder** — bağımsız, tek dosya, dakikalar sürer
3. **0.1 Moderasyon UI** — şema bitince
4. **0.4 Aktivasyon event'leri + sink** — 0.3'ün önkoşulu
5. **0.3 Aktivasyon checklist kartı**
6. **0.5 i18n Tier 1** (PageBanner, MatchActions, Settings, match/[id],
   FollowButton) — CI guard'ı P1'e bırakılabilir, temizlik hemen başlayabilir
7. **0.6 Editorial hesap + seed içerik** — en son, çünkü içerik kalitesi
   diğer her şeyin (composer prompt'ları, discover feed) üzerine oturuyor

Bu doküman kod değişikliği değil, plandır. Onay sonrası her P0 maddesi
ayrı commit/PR olarak ilerletilecek.
