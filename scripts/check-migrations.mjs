import { readdir } from 'node:fs/promises'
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
}

console.log(`Validated ${files.length} canonical Supabase migration(s)`)
console.warn(
  'note: the bulk of the schema lives in hand-applied scripts/migrate-*.sql files ' +
  'that this check does NOT validate — a green result here covers supabase/migrations/ only.'
)
