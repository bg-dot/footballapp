// Auto-generated one-line match blurbs.
//
// There is no editorial data for 13k+ matches, so blurbs are written from the
// facts we already store (score, status, round, venue, model prediction, and —
// when available — the BSD incidents feed) at render time. Nothing is stored,
// and future matches get one automatically. The phrase pick is seeded by
// match id so a match always keeps its blurb.
//
// Locale-keyed since Phase 4: every phrase bank carries en + tr variants with
// the SAME bank sizes and the same seed, so English output is byte-identical
// to the pre-i18n version. Turkish authoring rule: team names stay in
// nominative/subject position ("X 3-0 kazandı" shapes) — never translate
// "${home} crushed ${away}" word-for-word, because the object case suffix
// (-'yı/-'yi/-'yu/-'yü) depends on the vowel harmony of the team name.

export type BlurbLocale = 'en' | 'tr'

export type BlurbMatch = {
  id: string
  status: string
  home_score: number | null
  away_score: number | null
  round?: string | null
  venue?: string | null
  home_team?: { name: string } | null
  away_team?: { name: string } | null
}

export type BlurbPrediction = {
  home_win_prob: number
  draw_prob: number
  away_win_prob: number
} | null

// Shape of entries in bsd_match_data.incidents.incidents
export type BlurbIncident = {
  type: string
  minute?: number | null
  is_home?: boolean
  player?: string | null
  player_out?: string | null
  player_in?: string | null
  goal_type?: string | null
  card_type?: string | null
}

type Bank = Record<BlurbLocale, string[]>

function seededPick(phrases: string[], seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return phrases[hash % phrases.length]
}

function pick(bank: Bank, locale: BlurbLocale, seed: string): string {
  return seededPick(bank[locale], seed)
}

// Reconstructs the story of a finished match from the incidents feed:
// who scored when, whether the winner ever trailed, late drama, hat-tricks,
// red cards. Returns null when there's nothing notable to say.
function storyBlurb(
  match: BlurbMatch,
  incidents: BlurbIncident[],
  home: string,
  away: string,
  locale: BlurbLocale,
): string | null {
  const hs = match.home_score
  const as = match.away_score
  if (hs === null || as === null) return null

  const goals = incidents
    .filter(i => i.type === 'goal' && (i.minute ?? -1) >= 0)
    .sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0))
  const reds = incidents.filter(i => i.type === 'card' && i.card_type === 'red')

  const homeWon = hs > as
  const drawn = hs === as
  const winner = homeWon ? home : away
  const loser = homeWon ? away : home

  // Running score to detect comebacks and the decisive moment.
  let h = 0, a = 0
  let winnerTrailed = false
  let decisive: BlurbIncident | null = null // goal that put the winner ahead for good
  for (const g of goals) {
    const ownGoal = g.goal_type === 'own'
    const scoredForHome = ownGoal ? !g.is_home : !!g.is_home
    if (scoredForHome) h++
    else a++
    if (!drawn) {
      const winnerScore = homeWon ? h : a
      const loserScore = homeWon ? a : h
      if (winnerScore < loserScore) winnerTrailed = true
      if (winnerScore > loserScore && decisive === null) decisive = g
      if (winnerScore <= loserScore) decisive = null
    }
  }

  // Last goal that changed the result (winner/equaliser) in the closing stages.
  const lastGoal = goals[goals.length - 1]
  const lateMinute = (lastGoal?.minute ?? 0) >= 85

  // Hat-trick / brace detection (skip own goals).
  const tally = new Map<string, number>()
  for (const g of goals) {
    if (g.goal_type === 'own' || !g.player) continue
    tally.set(g.player, (tally.get(g.player) ?? 0) + 1)
  }
  let topScorer: string | null = null
  let topGoals = 0
  for (const [player, n] of tally) {
    if (n > topGoals) { topScorer = player; topGoals = n }
  }

  // Priority order: comeback > late drama > hat-trick > red-card chaos.
  if (!drawn && winnerTrailed) {
    return pick({
      en: [
        `From the brink: ${winner} were behind, but roared back to win ${hs}–${as}.`,
        `A famous turnaround — ${winner} came from behind to break ${loser} hearts.`,
        `${winner} refused to lie down, overturning the deficit to win ${hs}–${as}.`,
      ],
      tr: [
        `Uçurumun kenarından dönüş: ${winner} geriye düştü ama maçı ${hs}–${as} kazandı.`,
        `Müthiş bir geri dönüş — ${winner} geriden gelip maçı çevirdi, ${loser} yıkıldı.`,
        `${winner} pes etmedi; skoru çevirip sahadan ${hs}–${as} galip ayrıldı.`,
      ],
    }, locale, match.id)
  }

  if (!drawn && lateMinute && decisive === lastGoal && lastGoal) {
    const scorer = lastGoal.player
    const min = lastGoal.minute
    return pick({
      en: [
        scorer
          ? `Drama at the death — ${scorer} struck in the ${min}' to win it for ${winner}.`
          : `Drama at the death — a ${min}' winner snatched it for ${winner}.`,
        `${loser} were seconds from a point until ${winner} landed the killer blow late on.`,
        scorer
          ? `Cue bedlam: ${scorer}'s ${min}' goal settled it for ${winner}.`
          : `Cue bedlam: a goal deep into the closing stages settled it for ${winner}.`,
      ],
      tr: [
        scorer
          ? `Son dakika draması — ${scorer} ${min}. dakikada sahneye çıktı, kazanan ${winner} oldu.`
          : `Son dakika draması — ${min}. dakikada gelen golle kazanan ${winner} oldu.`,
        `${loser} bir puana saniyeler kala yıkıldı; son sözü ${winner} söyledi.`,
        scorer
          ? `${scorer} ${min}. dakikada attı ve maçı bitirdi: kazanan ${winner}.`
          : `Uzatma dakikalarında gelen gol maçı bitirdi: kazanan ${winner}.`,
      ],
    }, locale, match.id)
  }

  if (drawn && lateMinute && lastGoal && hs + as > 0) {
    const scorer = lastGoal.player
    return pick({
      en: [
        scorer
          ? `${scorer} popped up in the ${lastGoal.minute}' to rescue a point.`
          : `A dramatic late equaliser rescued a point in the ${lastGoal.minute}'.`,
        `It looked done — then came the ${lastGoal.minute}' equaliser. ${hs}–${as} it finished.`,
        `Late, late drama: an equaliser in the ${lastGoal.minute}' kept the scores level.`,
      ],
      tr: [
        scorer
          ? `${scorer} ${lastGoal.minute}. dakikada sahneye çıktı ve bir puanı kurtardı.`
          : `${lastGoal.minute}. dakikada gelen dramatik beraberlik golü bir puanı kurtardı.`,
        `Maç bitti derken ${lastGoal.minute}. dakikada beraberlik golü geldi. Skor: ${hs}–${as}.`,
        `Son dakika draması: ${lastGoal.minute}. dakikadaki eşitlik golüyle skorlar dengelendi.`,
      ],
    }, locale, match.id)
  }

  if (topScorer && topGoals >= 3) {
    return pick({
      en: [
        `${topScorer} took the match ball home with a hat-trick in a ${hs}–${as} ${drawn ? 'thriller' : `win for ${winner}`}.`,
        `A one-man show: ${topScorer} hit three as it finished ${hs}–${as}.`,
        `Hat-trick hero ${topScorer} stole the headlines in the ${hs}–${as}.`,
      ],
      tr: [
        `${topScorer} hat-trick yaptı ve maç topunu evine götürdü; maç ${hs}–${as} bitti.`,
        `Tek kişilik şov: ${topScorer} üç gol attı, skor ${hs}–${as}.`,
        `Hat-trick kahramanı ${topScorer}, ${hs}–${as} biten maçta manşetleri topladı.`,
      ],
    }, locale, match.id)
  }

  if (reds.length >= 2) {
    return pick({
      en: [
        `Tempers boiled over — ${reds.length} red cards in a fiery ${hs}–${as}.`,
        `A bad-tempered affair: ${reds.length} sent off as it finished ${hs}–${as}.`,
      ],
      tr: [
        `Tansiyon yükseldi — ${reds.length} kırmızı kartın çıktığı maç ${hs}–${as} bitti.`,
        `Sert bir mücadele: ${reds.length} oyuncu atıldı, skor ${hs}–${as}.`,
      ],
    }, locale, match.id)
  }
  if (reds.length === 1) {
    const red = reds[0]
    const cardTeam = red.is_home ? home : away
    return pick({
      en: [
        red.player
          ? `${red.player} saw red as ${cardTeam} were reduced to ten in a ${hs}–${as}.`
          : `${cardTeam} were reduced to ten men in a feisty ${hs}–${as}.`,
        `A red card turned the contest — it ended ${hs}–${as}.`,
      ],
      tr: [
        red.player
          ? `${red.player} kırmızı kart gördü; ${cardTeam} maçı on kişi tamamladı, skor ${hs}–${as}.`
          : `${cardTeam} on kişi kaldı; çekişmeli maç ${hs}–${as} bitti.`,
        `Kırmızı kart maçın kaderini değiştirdi — sonuç ${hs}–${as}.`,
      ],
    }, locale, match.id)
  }

  if (topScorer && topGoals === 2 && !drawn) {
    return pick({
      en: [
        `A ${topScorer} double did the damage as ${winner} won ${hs}–${as}.`,
        `${topScorer} struck twice to power ${winner} past ${loser}.`,
      ],
      tr: [
        `${topScorer} iki golle yıldızlaştı; ${winner} maçı ${hs}–${as} kazandı.`,
        `${topScorer} iki kez ağları havalandırdı, kazanan ${winner} oldu.`,
      ],
    }, locale, match.id)
  }

  return null
}

export function matchBlurb(
  match: BlurbMatch,
  prediction?: BlurbPrediction,
  incidents?: BlurbIncident[] | null,
  locale: BlurbLocale = 'en',
): string {
  const home = match.home_team?.name ?? (locale === 'tr' ? 'Ev sahibi' : 'The home side')
  const away = match.away_team?.name ?? (locale === 'tr' ? 'konuk ekip' : 'the visitors')

  if (match.status === 'postponed') {
    return locale === 'tr' ? 'Bu maç ertelendi.' : 'This fixture has been postponed.'
  }
  if (match.status === 'cancelled') {
    return locale === 'tr' ? 'Bu maç iptal edildi.' : 'This fixture was cancelled.'
  }

  if (match.status === 'live' || match.status === 'halftime') {
    if (match.home_score !== null && match.away_score !== null) {
      return pick({
        en: [
          `Happening right now — ${match.home_score}–${match.away_score} and anything could happen.`,
          `Live: ${home} ${match.home_score}–${match.away_score} ${away}. Don't look away.`,
          `The drama is unfolding as we speak — ${match.home_score}–${match.away_score} so far.`,
        ],
        tr: [
          `Şu anda oynanıyor — skor ${match.home_score}–${match.away_score}, her şey olabilir.`,
          `Canlı: ${home} ${match.home_score}–${match.away_score} ${away}. Gözünüzü ayırmayın.`,
          `Heyecan sürüyor — şu ana kadar ${match.home_score}–${match.away_score}.`,
        ],
      }, locale, match.id)
    }
    return locale === 'tr'
      ? `Canlı — ${home} ile ${away} sahada.`
      : `Live now — ${home} and ${away} are under way.`
  }

  if (match.status === 'finished' && match.home_score !== null && match.away_score !== null) {
    if (incidents && incidents.length > 0) {
      const story = storyBlurb(match, incidents, home, away, locale)
      if (story) return story
    }

    const hs = match.home_score
    const as = match.away_score
    const total = hs + as
    const margin = Math.abs(hs - as)
    const winner = hs > as ? home : away
    const loser = hs > as ? away : home

    if (margin === 0) {
      if (total === 0) {
        return pick({
          en: [
            'A goalless arm-wrestle — gripping for the purists, agony for everyone else.',
            'No way through: two defences slammed the door shut.',
            'Ninety minutes of trench warfare and not a single goal to show for it.',
          ],
          tr: [
            'Golsüz bir bilek güreşi — taktik severler için keyif, geri kalan herkes için işkence.',
            'Geçit yok: iki savunma da kapıyı kapattı.',
            'Doksan dakika siper savaşı — gösterecek tek gol bile yok.',
          ],
        }, locale, match.id)
      }
      if (total >= 4) {
        return pick({
          en: [
            `An absolute barnburner — ${total} goals and still nothing to separate them.`,
            'Punch and counter-punch, but neither side could land the knockout blow.',
            `Breathless, end-to-end chaos — ${home} and ${away} walked away with a point each.`,
          ],
          tr: [
            `Tam bir gol düellosu — ${total} gol atıldı ama kazanan çıkmadı.`,
            'Yumruk yumruğa bir maç, ama son darbeyi kimse vuramadı.',
            `Nefes kesen bir maç — ${home} ile ${away} sahadan birer puanla ayrıldı.`,
          ],
        }, locale, match.id)
      }
      return pick({
        en: [
          'Honours even after a cagey, nervy contest.',
          `${home} and ${away} traded blows but cancelled each other out.`,
          'All square — and neither dressing room will be happy with it.',
        ],
        tr: [
          'Temkinli ve gergin bir maçın sonunda puanlar paylaşıldı.',
          `${home} ile ${away} karşılıklı vuruştu ama birbirini yenemedi.`,
          'Skorlar eşit — ve iki soyunma odası da bundan memnun değil.',
        ],
      }, locale, match.id)
    }

    if (margin === 1) {
      return pick({
        en: [
          `${winner} edged a nail-biter by the odd goal.`,
          `Heart-in-mouth stuff to the final whistle — ${winner} just about survived.`,
          `${loser} threw everything at it, but ${winner} clung on.`,
        ],
        tr: [
          `${winner} nefes kesen maçı tek farkla aldı.`,
          `Son düdüğe kadar yürek hoplatan bir maç — ${winner} zor da olsa kazandı.`,
          `${loser} her şeyi denedi ama sonuca tutunan taraf ${winner} oldu.`,
        ],
      }, locale, match.id)
    }
    if (margin === 2) {
      return pick({
        en: [
          `${winner} flexed their muscles and kept ${loser} firmly at arm's length.`,
          `A professional job — ${winner} were always a step ahead.`,
          `Two goals clear and cruising: ${winner} barely broke sweat late on.`,
        ],
        tr: [
          `${winner} kontrolü hiç bırakmadı; ${loser} yaklaşamadı bile.`,
          `Profesyonel bir iş — ${winner} her zaman bir adım öndeydi.`,
          `İki farklı üstünlükle rahat bir galibiyet: kazanan ${winner}.`,
        ],
      }, locale, match.id)
    }
    return pick({
      en: [
        `A demolition job — ${winner} ran absolute riot.`,
        `Men against boys: ${loser} simply had no answer to ${winner}.`,
        `${winner} put on an exhibition in a ${hs}–${as} massacre.`,
      ],
      tr: [
        `Tam bir gövde gösterisi — ${winner} sahada fırtına gibi esti.`,
        `${loser} çaresizdi; ${winner} sahada resital verdi.`,
        `${winner}, ${hs}–${as} biten maçta adeta şov yaptı.`,
      ],
    }, locale, match.id)
  }

  // Scheduled
  if (prediction) {
    const { home_win_prob: h, draw_prob: d, away_win_prob: a } = prediction
    const max = Math.max(h, d, a)
    if (max === d || Math.abs(h - a) < 0.08) {
      return pick({
        en: [
          'Too close to call — the model can barely split them. Strap in.',
          'A genuine coin-flip according to the numbers. These are the good ones.',
          'The model is sitting on the fence — someone has to blink first.',
        ],
        tr: [
          'Kıl payı — model bile ikisini ayıramıyor. Kemerleri bağlayın.',
          'Rakamlara göre tam bir yazı tura. En güzel maçlar böyleleri.',
          'Model kararsız — ilk hamleyi kim yapacak?',
        ],
      }, locale, match.id)
    }
    const fav = h > a ? home : away
    const dog = h > a ? away : home
    const pct = Math.round(max * 100)
    return pick({
      en: [
        `The model fancies ${fav} (${pct}%) — but football loves an upset.`,
        `${fav} start as ${pct}% favourites. ${dog} won't have read the script.`,
        `The numbers lean ${fav} at ${pct}% — now someone tell ${dog}.`,
      ],
      tr: [
        `Modelin favorisi ${fav} (%${pct}) — ama futbol sürprizleri sever.`,
        `${fav} maça %${pct} favori başlıyor. ${dog} ise senaryoyu okumamış olabilir.`,
        `Rakamlar %${pct} ile ${fav} diyor — bakalım ${dog} buna ne cevap verecek.`,
      ],
    }, locale, match.id)
  }

  const venuePart = match.venue
    ? locale === 'tr' ? ` (${match.venue})` : ` at ${match.venue}`
    : ''
  return pick({
    en: [
      `${home} host ${away}${venuePart} — battle lines drawn.`,
      `Next up: ${home} and ${away} go toe to toe.`,
      `${home} and ${away} renew acquaintances${venuePart}.`,
    ],
    tr: [
      `${home} sahasında ${away} ile karşılaşıyor${venuePart} — saflar belli.`,
      `Sıradaki maç: ${home} ile ${away} kozlarını paylaşıyor.`,
      `${home} ile ${away} yeniden karşı karşıya${venuePart}.`,
    ],
  }, locale, match.id)
}
