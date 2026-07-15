// English dictionary — the source of truth for keys. messages/tr.ts declares
// `satisfies Dictionary`, so any key drift between the two fails the build.
// Interpolation: '{name}' placeholders filled via lib/i18n/interpolate.ts.

const en = {
  common: {
    signIn: 'Sign in',
    signOut: 'Sign out',
    createAccount: 'Create account',
    getStarted: "Get started, it's free",
    openFeed: 'Open your feed',
    share: 'Share',
    copied: 'Copied!',
    menu: 'Menu',
  },
  nav: {
    feed: 'Feed',
    matches: 'Matches',
    players: 'Players',
    game: 'Game',
    leagues: 'Leagues',
    members: 'Members',
    lists: 'Lists',
    wc26: 'WC26',
    viewProfile: 'View profile',
    myTickets: 'My tickets',
    settings: 'Settings',
    signIn: 'Sign in',
    signOut: 'Sign out',
    createAccount: 'Create account',
    menu: 'Menu',
  },
  footer: {
    about: 'About',
    contact: 'Contact',
    privacy: 'Privacy',
    terms: 'Terms',
    copyright: '© 2026 90X',
  },
  home: {
    hero: {
      kicker: 'The Football Social Media',
      titleLine1: 'Track Football.',
      titleLine2: 'Share Football.',
      description:
        '90X is your football match diary. Log every match you watch, rate it out of five, write your take, build lists, predict scores against our AI and follow fans who watch the game like you do.',
      statMatches: 'matches',
      statClubs: 'clubs',
      statCompetitions: 'competitions',
      statCountries: 'countries',
    },
    features: {
      heading: 'Everything a football fan needs',
      sub: '90X is where football fans rate, review, predict and argue about the matches that matter to them.',
      cards: [
        {
          title: 'Log every match you watch',
          description:
            'Rate matches out of five stars, mark them as watched and build a diary of your football life. Your profile becomes your football identity.',
        },
        {
          title: 'Beat the Model',
          description:
            "Call the exact score before kickoff and earn points for every correct pick. Rankings reset weekly, and our AI predictor plays in the same table. Most people can't beat it. Can you?",
        },
        {
          title: 'AI match predictions',
          description:
            'A model trained on thousands of results gives win probabilities and the most likely score for upcoming fixtures. It learns again every week as new results come in.',
        },
        {
          title: 'Follow fans, not just teams',
          description:
            'Your activity feed shows what the people you follow are watching, rating and saying. The Discover tab surfaces the best reviews from the rest of the community.',
        },
        {
          title: 'Write reviews, spark debates',
          description:
            'Drop your take on any match. Like the sharpest comments, reply to the wrong ones. Every great game deserves an argument.',
        },
        {
          title: 'Build lists for everything',
          description:
            'Greatest finals, most dramatic comebacks, matches that broke your heart. Curate lists around any theme and share them with the world.',
        },
      ],
    },
  },
  match: {
    breadcrumbHome: 'Home',
    breadcrumbMatches: 'Matches',
    tabs: {
      community: 'Community',
      stats: 'Stats',
      lineups: 'Lineups',
      timeline: 'Timeline',
    },
    status: {
      fullTime: 'Full time',
      halfTime: 'Half time',
      live: 'Live',
    },
  },
  daily: {
    title: 'Daily score',
    intro:
      'One match from the archive, every day, same for everyone. How did it finish? Exact score is 2 points, right result is 1. Keep the streak alive.',
    noMatch: 'No archive matches available yet. Check back soon.',
    streakBanner: '🔥 {n}-day streak — play today to keep it alive',
    perfect: 'Perfect! You nailed the exact score.',
    close: 'Close! Right result, wrong score.',
    miss: 'Not this time. Tomorrow is a new match.',
    couldNotSubmit: 'Could not submit',
    checking: 'Checking…',
    lockIn: 'Lock it in',
    shareResult: 'Share your result',
    copied: 'Copied!',
    yourGuess: 'Your guess:',
    point: 'point',
    points: 'points',
    dayStreak: '{n} day streak',
    seeFullMatch: 'See the full match →',
    signIn: 'Sign in',
    signInSuffix: ' to play and build your streak.',
  },
  leagues: {
    breadcrumbHome: 'Home',
    breadcrumbLeagues: 'Leagues',
    club: 'Club',
    pts: 'Pts',
    fixtures: 'Fixtures',
    loadingFixtures: 'Loading fixtures…',
    intro:
      '{league} fixtures, results and standings{season}{leader}. Follow every match on 90X: log the games you watch, rate them and see what the community thinks.',
    introSeason: ' for the {year} season',
    introLeader: ' — {team} currently top the table',
  },
  meta: {
    siteTitle: '90X - Track Football. Share Football.',
    siteDescription:
      'The football match diary. Track every match you watch, rate it, review it and share it.',
    matchDescription:
      '{home} vs {away} — match details, lineups, stats and fan ratings on 90X.',
  },
  notFound: {
    title: 'Page not found',
    body: "This page doesn't exist — maybe the match got postponed.",
    backHome: 'Back to home',
  },
}

export default en
