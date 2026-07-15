import type { Dictionary } from '@/lib/i18n/dictionaries'

// Türkçe sözlük — anahtar yapısı messages/en.ts ile birebir aynı olmalı
// (`satisfies Dictionary` bunu derleme sırasında garanti eder).
//
// Sözlük tutarlılığı (glossary): Fikstür, Puan durumu, Maç günlüğü,
// Ev sahibi/Deplasman, Beraberlik, Devre arası/Maç sonu, Canlı, Kadrolar,
// İstatistikler, Dakika dakika, Topluluk, Hafta, Stadyum, Giriş yap/Çıkış yap,
// Hesap oluştur, Seri, Tahmin, Ligler/Üyeler/Listeler/Oyuncular, Günlük oyun.
// Butonlarda cümle düzeni (sentence case).

const tr = {
  common: {
    signIn: 'Giriş yap',
    signOut: 'Çıkış yap',
    createAccount: 'Hesap oluştur',
    getStarted: 'Hemen başla, ücretsiz',
    openFeed: 'Akışını aç',
    share: 'Paylaş',
    copied: 'Kopyalandı!',
    menu: 'Menü',
  },
  nav: {
    feed: 'Akış',
    matches: 'Maçlar',
    players: 'Oyuncular',
    game: 'Oyun',
    leagues: 'Ligler',
    members: 'Üyeler',
    lists: 'Listeler',
    wc26: 'DK 26',
    viewProfile: 'Profilim',
    myTickets: 'Biletlerim',
    settings: 'Ayarlar',
    signIn: 'Giriş yap',
    signOut: 'Çıkış yap',
    createAccount: 'Hesap oluştur',
    menu: 'Menü',
  },
  footer: {
    about: 'Hakkında',
    contact: 'İletişim',
    privacy: 'Gizlilik',
    terms: 'Koşullar',
    copyright: '© 2026 90X',
  },
  home: {
    hero: {
      kicker: 'Futbolun Sosyal Medyası',
      titleLine1: 'Futbolu Takip Et.',
      titleLine2: 'Futbolu Paylaş.',
      description:
        '90X senin maç günlüğün. İzlediğin her maçı kaydet, beş üzerinden puanla, yorumunu yaz, listeler oluştur, yapay zekâmıza karşı skor tahmin et ve futbolu senin gibi izleyen taraftarları takip et.',
      statMatches: 'maç',
      statClubs: 'kulüp',
      statCompetitions: 'turnuva',
      statCountries: 'ülke',
    },
    features: {
      heading: 'Bir futbol taraftarının ihtiyacı olan her şey',
      sub: '90X, taraftarların kendileri için önemli olan maçları puanladığı, yorumladığı, tahmin ettiği ve tartıştığı yer.',
      cards: [
        {
          title: 'İzlediğin her maçı kaydet',
          description:
            'Maçlara beş yıldız üzerinden puan ver, izledim olarak işaretle ve futbol hayatının günlüğünü oluştur. Profilin senin futbol kimliğin olsun.',
        },
        {
          title: 'Modeli Yen',
          description:
            'Maç başlamadan skoru tahmin et, her doğru tahminde puan kazan. Sıralama her hafta sıfırlanır ve yapay zekâ tahmincimiz de aynı tabloda yarışır. Çoğu kişi onu yenemiyor. Ya sen?',
        },
        {
          title: 'Yapay zekâ maç tahminleri',
          description:
            'Binlerce sonuçla eğitilen model, yaklaşan maçlar için kazanma olasılıklarını ve en olası skoru verir. Yeni sonuçlar geldikçe her hafta yeniden öğrenir.',
        },
        {
          title: 'Sadece takımları değil, taraftarları takip et',
          description:
            'Akışında takip ettiğin kişilerin ne izlediğini, neye puan verdiğini ve ne söylediğini görürsün. Keşfet sekmesi topluluğun en iyi yorumlarını öne çıkarır.',
        },
        {
          title: 'Yorum yaz, tartışma başlat',
          description:
            'Herhangi bir maç hakkında görüşünü yaz. En keskin yorumları beğen, katılmadıklarına cevap ver. Her büyük maç bir tartışmayı hak eder.',
        },
        {
          title: 'Her şey için liste yap',
          description:
            'En büyük finaller, en dramatik geri dönüşler, kalbini kıran maçlar. Dilediğin temada listeler oluştur ve dünyayla paylaş.',
        },
      ],
    },
  },
  match: {
    breadcrumbHome: 'Ana sayfa',
    breadcrumbMatches: 'Maçlar',
    tabs: {
      community: 'Topluluk',
      stats: 'İstatistikler',
      lineups: 'Kadrolar',
      timeline: 'Dakika dakika',
    },
    status: {
      fullTime: 'Maç sonu',
      halfTime: 'Devre arası',
      live: 'Canlı',
    },
  },
  daily: {
    title: 'Günün skoru',
    intro:
      'Her gün arşivden bir maç — herkese aynısı. Nasıl bitti? Doğru skor 2 puan, doğru sonuç 1 puan. Seriyi bozma.',
    noMatch: 'Henüz arşiv maçı yok. Yakında tekrar bak.',
    streakBanner: '🔥 {n} günlük seri — bugün oyna, seri bozulmasın',
    perfect: 'Mükemmel! Skoru tam tutturdun.',
    close: 'Yaklaştın! Sonuç doğru, skor yanlış.',
    miss: 'Bu sefer olmadı. Yarın yeni bir maç var.',
    couldNotSubmit: 'Gönderilemedi',
    checking: 'Kontrol ediliyor…',
    lockIn: 'Tahminimi kilitle',
    shareResult: 'Sonucunu paylaş',
    copied: 'Kopyalandı!',
    yourGuess: 'Senin tahminin:',
    point: 'puan',
    points: 'puan',
    dayStreak: '{n} günlük seri',
    seeFullMatch: 'Maç detayına git →',
    signIn: 'Giriş yap',
    signInSuffix: ' — oyna ve serini oluştur.',
  },
  leagues: {
    breadcrumbHome: 'Ana sayfa',
    breadcrumbLeagues: 'Ligler',
    club: 'Kulüp',
    pts: 'P',
    fixtures: 'Fikstür',
    loadingFixtures: 'Fikstür yükleniyor…',
    intro:
      '{league} fikstürü, sonuçları ve puan durumu{season}{leader}. Her maçı 90X’te takip et: izlediğin maçları kaydet, puanla ve topluluğun ne düşündüğünü gör.',
    introSeason: ' ({year} sezonu)',
    introLeader: ' — şu anda lider {team}',
  },
  meta: {
    siteTitle: '90X - Futbolu Takip Et. Futbolu Paylaş.',
    siteDescription:
      'Futbol maç günlüğü. İzlediğin her maçı takip et, puanla, yorumla ve paylaş.',
    matchDescription:
      '{home} - {away}: maç detayları, kadrolar, istatistikler ve taraftar puanları 90X’te.',
  },
  notFound: {
    title: 'Sayfa bulunamadı',
    body: 'Böyle bir sayfa yok — belki maç ertelenmiştir.',
    backHome: 'Ana sayfaya dön',
  },
} satisfies Dictionary

export default tr
