// Shared accent palette — the FIFA-26-style colors introduced on the
// World Cup page (app/world-cup/page.tsx), reused across the site so
// every section gets its own splash of color from the same family.
export const ACCENTS = [
  '#e8112d', // FIFA red
  '#3358e0', // electric blue
  '#7b61d6', // violet
  '#00b07c', // green
  '#f47c20', // orange
  '#c9b6f0', // lilac
  '#27c4c1', // teal
]

export const accent = (i: number) => ACCENTS[i % ACCENTS.length]

// Stable color for a string (usernames, team names…)
export function accentFor(text: string) {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
  return ACCENTS[Math.abs(h) % ACCENTS.length]
}
