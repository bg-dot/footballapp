import { createSupabaseAdminClient } from '@/lib/supabase-server'

// Google's hard limit is 50k URLs per sitemap file; stay well under it so a
// shard never overflows between daily revalidations.
export const MATCH_SITEMAP_SHARD_SIZE = 25_000

export async function countMatches(): Promise<number> {
  const supabase = createSupabaseAdminClient()
  const { count, error } = await supabase
    .from('matches')
    .select('id', { count: 'exact', head: true })
  if (error || count === null) throw new Error(error?.message ?? 'count failed')
  return count
}

/**
 * Pages through a table with .range() — Supabase caps a single request at
 * 1000 rows, so large tables (players, members) need chunked reads.
 */
export async function fetchAllRows<T>(
  table: string,
  columns: string,
  maxRows: number,
  filter?: { column: string; value: boolean }
): Promise<T[]> {
  const supabase = createSupabaseAdminClient()
  const CHUNK = 1000
  const rows: T[] = []
  for (let from = 0; from < maxRows; from += CHUNK) {
    let query = supabase.from(table).select(columns).order('id').range(from, from + CHUNK - 1)
    if (filter) query = query.eq(filter.column, filter.value)
    const { data, error } = await query
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) break
    rows.push(...(data as T[]))
    if (data.length < CHUNK) break
  }
  return rows
}
