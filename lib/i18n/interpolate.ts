/** Fills `{name}` placeholders: t('{home} vs {away}', { home, away }). */
export function t(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, key) =>
    key in vars ? String(vars[key]) : m
  )
}
