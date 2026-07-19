import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

const directory = path.resolve('supabase/migrations')
const files = (await readdir(directory)).filter(file => file.endsWith('.sql')).sort()

if (files.length === 0) {
  throw new Error('No canonical Supabase migrations found')
}

const versions = new Set()
for (const file of files) {
  const match = /^(\d{14})_[a-z0-9_]+\.sql$/.exec(file)
  if (!match) {
    throw new Error(`Invalid migration filename: ${file}`)
  }
  if (versions.has(match[1])) {
    throw new Error(`Duplicate migration version: ${match[1]}`)
  }
  versions.add(match[1])

  const sql = await readFile(path.join(directory, file), 'utf8')
  if (/\bas\s+\$(?:\s|\r?\n)/i.test(sql) || /(?:^|\n)\$\s*;/m.test(sql)) {
    throw new Error(`Malformed lone dollar-quote delimiter in ${file}`)
  }

  const dollarTags = sql.match(/\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/g) ?? []
  const counts = new Map()
  for (const tag of dollarTags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  for (const [tag, count] of counts) {
    if (count % 2 !== 0) {
      throw new Error(`Unbalanced dollar quote ${tag} in ${file}`)
    }
  }
}

console.log(`Validated ${files.length} canonical Supabase migration(s)`)
console.warn(
  'note: the bulk of the schema lives in hand-applied scripts/migrate-*.sql files ' +
  'that this check does NOT validate — a green result here covers supabase/migrations/ only.'
)
