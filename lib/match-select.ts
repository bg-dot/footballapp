// Shared `.select()` building blocks for the `matches` table. Column lists
// vary by caller (team names only vs +logo_url, competition slug vs year),
// so this exposes composable fragments rather than one flat string — most
// callers just need MATCH_ROW_SELECT (id/scores/status/kickoff/teams/
// competition), the shape MatchRowData/MatchPosterCard/MatchRow expect.

export const TEAM_FIELDS = 'name'
export const TEAM_FIELDS_WITH_LOGO = 'name, logo_url'

export function teamJoins(fields: string = TEAM_FIELDS): string {
  return `
    home_team:teams!matches_home_team_id_fkey(${fields}),
    away_team:teams!matches_away_team_id_fkey(${fields})
  `
}

export const SEASON_COMPETITION = 'season:seasons(competition:competitions(name, slug))'
export const SEASON_YEAR_COMPETITION = 'season:seasons(year, competition:competitions(name, slug))'

// The common row shape: id, scores, status, kickoff_at, team names, competition name+slug.
export const MATCH_ROW_SELECT = `
  id, home_score, away_score, status, kickoff_at,
  ${teamJoins()},
  ${SEASON_COMPETITION}
`
