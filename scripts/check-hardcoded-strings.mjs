// Regression guard for hardcoded English UI text (docs/product-review-roadmap.md
// P0 0.5). This does NOT try to catch everything retroactively — most of the
// codebase predates this check and is grandfathered via the whitelist below.
// Its job is narrower: a file that is NOT on the whitelist (i.e. already
// clean, or added after this check existed) must stay clean. Remove a file
// from the whitelist once it's been localized so it gets protected too.
//
// Heuristic, not an AST rule: matches capitalized, multi-word text sitting
// directly between JSX tags (`>Some Text<`) or inside placeholder/aria-label/
// title/alt attributes. Deliberately does NOT flag arbitrary string literals
// (so `style={{ color: '#fff' }}` and JS-expression ternaries inside `{}`
// never trip it) — a general no-literal-string ESLint rule would false-positive
// constantly on this codebase's heavy inline-style usage; see the roadmap doc.

import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

const ROOT = process.cwd()
const SCAN_DIRS = ['app', 'components']
const WHITELIST_PATH = path.join(ROOT, 'scripts', 'i18n-whitelist.json')

// JSX text directly between tags: `>Capitalized multi-word text<`
const JSX_TEXT_RE = />\s*([A-ZÇĞİÖŞÜ][\p{L}0-9 ,.'’"!?%&()/:;+\-…]{4,100}?)\s*</gu
// Common i18n-relevant JSX attributes with an English-looking literal value
const ATTR_RE = /\b(placeholder|aria-label|title|alt)=(["'])([A-ZÇĞİÖŞÜ][^"']{2,100})\2/g

// Needs at least one space (multi-word) so short badges/abbreviations
// ("FT", "VS", "90X") don't trip it — those are usually not translatable
// prose anyway, and catching them adds noise without much value.
function looksTranslatable(text) {
  return /\s/.test(text.trim()) && /[a-zçğıöşü]/.test(text)
}

async function walk(dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await walk(full, out)
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

function relativeToRoot(file) {
  return path.relative(ROOT, file).split(path.sep).join('/')
}

async function main() {
  const whitelistRaw = await readFile(WHITELIST_PATH, 'utf8')
  const whitelist = new Set(JSON.parse(whitelistRaw))

  const files = (
    await Promise.all(SCAN_DIRS.map(dir => walk(path.join(ROOT, dir))))
  ).flat()

  const violations = []

  for (const file of files) {
    const rel = relativeToRoot(file)
    if (whitelist.has(rel)) continue

    const content = await readFile(file, 'utf8')
    const lines = content.split('\n')

    lines.forEach((line, i) => {
      // Skip lines that are clearly not JSX markup (imports, comments, pure
      // style objects with no `>text<` shape) — cheap pre-filter.
      if (!line.includes('<') && !/placeholder=|aria-label=|title=|alt=/.test(line)) return

      for (const match of line.matchAll(JSX_TEXT_RE)) {
        const text = match[1].trim()
        if (looksTranslatable(text)) {
          violations.push({ file: rel, line: i + 1, text, kind: 'jsx-text' })
        }
      }
      for (const match of line.matchAll(ATTR_RE)) {
        const text = match[3].trim()
        if (looksTranslatable(text) || text.length > 2) {
          violations.push({ file: rel, line: i + 1, text, kind: `attr:${match[1]}` })
        }
      }
    })
  }

  if (violations.length > 0) {
    console.error(`Found ${violations.length} hardcoded string(s) in files not on the i18n whitelist:\n`)
    for (const v of violations) {
      console.error(`  ${v.file}:${v.line}  [${v.kind}]  "${v.text}"`)
    }
    console.error(
      '\nEither move the string into messages/en.ts + messages/tr.ts, or — if the ' +
      'file is a pre-existing known issue being tracked separately — add it to ' +
      'scripts/i18n-whitelist.json (only for files not yet migrated; never to ' +
      'silence a regression in an already-clean file).'
    )
    process.exit(1)
  }

  console.log(`Checked ${files.length} .tsx file(s); ${whitelist.size} pre-existing file(s) on the whitelist; no new hardcoded strings found.`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
