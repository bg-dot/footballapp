// Auto-generated one-line match blurbs.
//
// There is no editorial data for 13k+ matches, so blurbs are written from the
// facts we already store (score, status, round, venue, model prediction) at
// render time — nothing is stored, and future matches get one automatically.
// The phrase pick is seeded by match id so a match always keeps its blurb.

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

function seededPick(phrases: string[], seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return phrases[hash % phrases.length]
}

export function matchBlurb(match: BlurbMatch, prediction?: BlurbPrediction): string {
  const home = match.home_team?.name ?? 'The home side'
  const away = match.away_team?.name ?? 'the visitors'

  if (match.status === 'postponed') return 'This fixture has been postponed.'
  if (match.status === 'cancelled') return 'This fixture was cancelled.'

  if (match.status === 'live' || match.status === 'halftime') {
    if (match.home_score !== null && match.away_score !== null) {
      return seededPick([
        `Under way — it's ${match.home_score}–${match.away_score} as things stand.`,
        `Live right now: ${home} ${match.home_score}–${match.away_score} ${away}.`,
        `Being played as we speak — ${match.home_score}–${match.away_score} at the moment.`,
      ], match.id)
    }
    return `Live now — ${home} and ${away} are under way.`
  }

  if (match.status === 'finished' && match.home_score !== null && match.away_score !== null) {
    const hs = match.home_score
    const as = match.away_score
    const total = hs + as
    const margin = Math.abs(hs - as)
    const winner = hs > as ? home : away
    const loser = hs > as ? away : home

    if (margin === 0) {
      if (total === 0) {
        return seededPick([
          'A goalless stalemate — chances were at a premium.',
          'No way through: both defences held firm.',
          'Ninety minutes, no goals — one for the purists.',
        ], match.id)
      }
      if (total >= 4) {
        return seededPick([
          `A ${total}-goal thriller that finished all square.`,
          'Goals at both ends, but neither side could land the knockout blow.',
          `End-to-end stuff — ${home} and ${away} shared the spoils.`,
        ], match.id)
      }
      return seededPick([
        'Honours even after a tight contest.',
        `${home} and ${away} cancelled each other out.`,
        'All square — a point apiece.',
      ], match.id)
    }

    if (margin === 1) {
      return seededPick([
        `${winner} edged it by the odd goal.`,
        `A narrow win for ${winner} in a tense finish.`,
        `${loser} pushed them close, but ${winner} held on.`,
      ], match.id)
    }
    if (margin === 2) {
      return seededPick([
        `A controlled win for ${winner}.`,
        `${winner} kept ${loser} at arm's length.`,
        `Two goals the difference — ${winner} comfortable in the end.`,
      ], match.id)
    }
    return seededPick([
      `A statement performance — ${winner} ran riot.`,
      `One-sided: ${loser} had no answer to ${winner}.`,
      `${winner} turned on the style in a ${hs}–${as} rout.`,
    ], match.id)
  }

  // Scheduled
  if (prediction) {
    const { home_win_prob: h, draw_prob: d, away_win_prob: a } = prediction
    const max = Math.max(h, d, a)
    if (max === d || Math.abs(h - a) < 0.08) {
      return seededPick([
        'Too close to call — the model can barely separate them.',
        'A coin-flip according to the numbers.',
        'The model is sitting on the fence for this one.',
      ], match.id)
    }
    const fav = h > a ? home : away
    const pct = Math.round(max * 100)
    return seededPick([
      `The model fancies ${fav} here (${pct}%).`,
      `${fav} start as favourites — the model gives them ${pct}%.`,
      `The numbers lean towards ${fav} at ${pct}%.`,
    ], match.id)
  }

  const venuePart = match.venue ? ` at ${match.venue}` : ''
  return seededPick([
    `${home} host ${away}${venuePart}.`,
    `Next up: ${home} take on ${away}.`,
    `${home} and ${away} renew acquaintances${venuePart}.`,
  ], match.id)
}
