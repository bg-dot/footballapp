// Auto-generated one-line match blurbs.
//
// There is no editorial data for 13k+ matches, so blurbs are written from the
// facts we already store (score, status, round, venue, model prediction, and —
// when available — the BSD incidents feed) at render time. Nothing is stored,
// and future matches get one automatically. The phrase pick is seeded by
// match id so a match always keeps its blurb.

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

function seededPick(phrases: string[], seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return phrases[hash % phrases.length]
}

// Reconstructs the story of a finished match from the incidents feed:
// who scored when, whether the winner ever trailed, late drama, hat-tricks,
// red cards. Returns null when there's nothing notable to say.
function storyBlurb(
  match: BlurbMatch,
  incidents: BlurbIncident[],
  home: string,
  away: string,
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
    return seededPick([
      `From the brink: ${winner} were behind, but roared back to win ${hs}–${as}.`,
      `A famous turnaround — ${winner} came from behind to break ${loser} hearts.`,
      `${winner} refused to lie down, overturning the deficit to win ${hs}–${as}.`,
    ], match.id)
  }

  if (!drawn && lateMinute && decisive === lastGoal && lastGoal) {
    const scorer = lastGoal.player
    const min = lastGoal.minute
    return seededPick([
      scorer
        ? `Drama at the death — ${scorer} struck in the ${min}' to win it for ${winner}.`
        : `Drama at the death — a ${min}' winner snatched it for ${winner}.`,
      `${loser} were seconds from a point until ${winner} landed the killer blow late on.`,
      scorer
        ? `Cue bedlam: ${scorer}'s ${min}' goal settled it for ${winner}.`
        : `Cue bedlam: a goal deep into the closing stages settled it for ${winner}.`,
    ], match.id)
  }

  if (drawn && lateMinute && lastGoal && hs + as > 0) {
    const scorer = lastGoal.player
    return seededPick([
      scorer
        ? `${scorer} popped up in the ${lastGoal.minute}' to rescue a point.`
        : `A dramatic late equaliser rescued a point in the ${lastGoal.minute}'.`,
      `It looked done — then came the ${lastGoal.minute}' equaliser. ${hs}–${as} it finished.`,
      `Late, late drama: an equaliser in the ${lastGoal.minute}' kept the scores level.`,
    ], match.id)
  }

  if (topScorer && topGoals >= 3) {
    return seededPick([
      `${topScorer} took the match ball home with a hat-trick in a ${hs}–${as} ${drawn ? 'thriller' : `win for ${winner}`}.`,
      `A one-man show: ${topScorer} hit three as it finished ${hs}–${as}.`,
      `Hat-trick hero ${topScorer} stole the headlines in the ${hs}–${as}.`,
    ], match.id)
  }

  if (reds.length >= 2) {
    return seededPick([
      `Tempers boiled over — ${reds.length} red cards in a fiery ${hs}–${as}.`,
      `A bad-tempered affair: ${reds.length} sent off as it finished ${hs}–${as}.`,
    ], match.id)
  }
  if (reds.length === 1) {
    const red = reds[0]
    const cardTeam = red.is_home ? home : away
    return seededPick([
      red.player
        ? `${red.player} saw red as ${cardTeam} were reduced to ten in a ${hs}–${as}.`
        : `${cardTeam} were reduced to ten men in a feisty ${hs}–${as}.`,
      `A red card turned the contest — it ended ${hs}–${as}.`,
    ], match.id)
  }

  if (topScorer && topGoals === 2 && !drawn) {
    return seededPick([
      `A ${topScorer} double did the damage as ${winner} won ${hs}–${as}.`,
      `${topScorer} struck twice to power ${winner} past ${loser}.`,
    ], match.id)
  }

  return null
}

export function matchBlurb(
  match: BlurbMatch,
  prediction?: BlurbPrediction,
  incidents?: BlurbIncident[] | null,
): string {
  const home = match.home_team?.name ?? 'The home side'
  const away = match.away_team?.name ?? 'the visitors'

  if (match.status === 'postponed') return 'This fixture has been postponed.'
  if (match.status === 'cancelled') return 'This fixture was cancelled.'

  if (match.status === 'live' || match.status === 'halftime') {
    if (match.home_score !== null && match.away_score !== null) {
      return seededPick([
        `Happening right now — ${match.home_score}–${match.away_score} and anything could happen.`,
        `Live: ${home} ${match.home_score}–${match.away_score} ${away}. Don't look away.`,
        `The drama is unfolding as we speak — ${match.home_score}–${match.away_score} so far.`,
      ], match.id)
    }
    return `Live now — ${home} and ${away} are under way.`
  }

  if (match.status === 'finished' && match.home_score !== null && match.away_score !== null) {
    if (incidents && incidents.length > 0) {
      const story = storyBlurb(match, incidents, home, away)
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
        return seededPick([
          'A goalless arm-wrestle — gripping for the purists, agony for everyone else.',
          'No way through: two defences slammed the door shut.',
          'Ninety minutes of trench warfare and not a single goal to show for it.',
        ], match.id)
      }
      if (total >= 4) {
        return seededPick([
          `An absolute barnburner — ${total} goals and still nothing to separate them.`,
          'Punch and counter-punch, but neither side could land the knockout blow.',
          `Breathless, end-to-end chaos — ${home} and ${away} walked away with a point each.`,
        ], match.id)
      }
      return seededPick([
        'Honours even after a cagey, nervy contest.',
        `${home} and ${away} traded blows but cancelled each other out.`,
        'All square — and neither dressing room will be happy with it.',
      ], match.id)
    }

    if (margin === 1) {
      return seededPick([
        `${winner} edged a nail-biter by the odd goal.`,
        `Heart-in-mouth stuff to the final whistle — ${winner} just about survived.`,
        `${loser} threw everything at it, but ${winner} clung on.`,
      ], match.id)
    }
    if (margin === 2) {
      return seededPick([
        `${winner} flexed their muscles and kept ${loser} firmly at arm's length.`,
        `A professional job — ${winner} were always a step ahead.`,
        `Two goals clear and cruising: ${winner} barely broke sweat late on.`,
      ], match.id)
    }
    return seededPick([
      `A demolition job — ${winner} ran absolute riot.`,
      `Men against boys: ${loser} simply had no answer to ${winner}.`,
      `${winner} put on an exhibition in a ${hs}–${as} massacre.`,
    ], match.id)
  }

  // Scheduled
  if (prediction) {
    const { home_win_prob: h, draw_prob: d, away_win_prob: a } = prediction
    const max = Math.max(h, d, a)
    if (max === d || Math.abs(h - a) < 0.08) {
      return seededPick([
        'Too close to call — the model can barely split them. Strap in.',
        'A genuine coin-flip according to the numbers. These are the good ones.',
        'The model is sitting on the fence — someone has to blink first.',
      ], match.id)
    }
    const fav = h > a ? home : away
    const dog = h > a ? away : home
    const pct = Math.round(max * 100)
    return seededPick([
      `The model fancies ${fav} (${pct}%) — but football loves an upset.`,
      `${fav} start as ${pct}% favourites. ${dog} won't have read the script.`,
      `The numbers lean ${fav} at ${pct}% — now someone tell ${dog}.`,
    ], match.id)
  }

  const venuePart = match.venue ? ` at ${match.venue}` : ''
  return seededPick([
    `${home} host ${away}${venuePart} — battle lines drawn.`,
    `Next up: ${home} and ${away} go toe to toe.`,
    `${home} and ${away} renew acquaintances${venuePart}.`,
  ], match.id)
}
