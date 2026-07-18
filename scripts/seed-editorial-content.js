// ============================================================
// 90X — Official editorial account + starter content
// docs/product-review-roadmap.md P0 0.6: Discover looks empty with 5 real
// users. One transparently-labeled "90X Resmî" account (users.is_editorial,
// see the editorial-users migration) seeds it without faking real users.
//
// Usage:
//   node scripts/seed-editorial-content.js
//
// Idempotent: re-running tops up content instead of duplicating it — each
// step skips once the account already has enough of that content type.
// Requires NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in
// .env.local (this writes to whichever database those point at — never run
// against production without meaning to).
// ============================================================
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (.env.local)');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const EDITORIAL_USERNAME = '90x';
const EDITORIAL_EMAIL = 'editorial@90x.app';
const TARGET_POSTS = 30;
const TARGET_REVIEWS = 20;
const TARGET_LISTS = 10;

const GENERAL_PROMPTS = [
  'Bu hafta en çok hangi maç seni şaşırttı?',
  'Sence bu haftanın oyuncusu kimdi?',
  'Bu kadroda kimi değiştirirdin?',
  'Bugünün tartışmalı futbol görüşü ne?',
  "Bir maçı canlı izlemek mi, özetini izlemek mi? Neden?",
  'En sevdiğin taraftar tezahüratı hangisi?',
  'Bir teknik direktörü bir gecede işten çıkarabilseydin, kim olurdu?',
  'Bu sezonun en formda takımı hangisi sence?',
  'Hiç unutamadığın bir maç anı var mı?',
  'Favori takımının bu sezonki en büyük sorunu ne?',
  'Bir oyuncuyu takımına transfer edebilseydin, kimi seçerdin?',
  'VAR futbolu daha mı iyi yoksa daha mı can sıkıcı yaptı?',
  'En sevdiğin derbi hangisi ve neden?',
  'Bu sezon en çok gelişen genç oyuncu kim?',
  "Bir maçın 'oyuncusu' seçilirken sence en çok neye bakılmalı?",
]

const REVIEW_PROMPTS = [
  'Bu maçın hikâyesini gerçekten anlatan bir istatistik var mıydı?',
  'Skor tabelası bu maçı tam olarak yansıtıyor mu?',
  'Bu maçta oyunun gidişatını değiştiren an neydi?',
  'İki takım da hak ettiğini mi aldı?',
  'Bu maçtan sonra ligin gidişatı hakkında ne düşünüyorsun?',
]

const LIST_THEMES = [
  { name: 'Bu sezonun en iyi 10 maçı', description: 'Kaçırmaman gereken maçlar.' },
  { name: 'Efsane derbiler', description: 'Tarihe geçen rekabetler.' },
  { name: 'Şaşırtıcı sonuçlar', description: 'Kimsenin beklemediği skorlar.' },
  { name: 'Uzatma dakikası dramları', description: 'Son dakikaya kalan heyecan.' },
  { name: 'Genç yeteneklerin çıkış maçları', description: 'Bir yıldızın doğduğu anlar.' },
  { name: 'Puan durumunu değiştiren maçlar', description: 'Şampiyonluk yarışına damga vuranlar.' },
  { name: 'En golcü maçlar', description: 'Skor coşkusunun zirvesi.' },
  { name: 'Savunma harikaları', description: 'Sıfır bölgesinin ustaları.' },
  { name: 'Milli takım hafızası', description: 'Unutulmayan milli maçlar.' },
  { name: 'Kupa finalleri', description: 'Bir gecede yazılan tarih.' },
]

function pick(arr, n) {
  const copy = [...arr]
  const out = []
  while (out.length < n && copy.length > 0) {
    out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0])
  }
  return out
}

async function getOrCreateEditorialUser() {
  const { data: existing } = await supabase
    .from('users')
    .select('id, is_editorial')
    .eq('username', EDITORIAL_USERNAME)
    .maybeSingle()

  if (existing) {
    if (!existing.is_editorial) {
      await supabase.from('users').update({ is_editorial: true }).eq('id', existing.id)
    }
    console.log(`[editorial] using existing account ${existing.id}`)
    return existing.id
  }

  const { data: created, error: authError } = await supabase.auth.admin.createUser({
    email: EDITORIAL_EMAIL,
    email_confirm: true,
    password: crypto.randomUUID(),
  })
  if (authError) throw new Error(`auth.admin.createUser failed: ${authError.message}`)

  const userId = created.user.id
  const { error: insertError } = await supabase.from('users').insert({
    id: userId,
    username: EDITORIAL_USERNAME,
    bio: '90X\'in resmî hesabı — günlük sorular, maç tartışmaları ve küratörlü listeler.',
    is_editorial: true,
  })
  if (insertError) throw new Error(`users insert failed: ${insertError.message}`)

  console.log(`[editorial] created account ${userId}`)
  return userId
}

async function seedGeneralPosts(userId) {
  const { count } = await supabase
    .from('posts')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('match_id', null)
  const needed = TARGET_POSTS - (count ?? 0)
  if (needed <= 0) { console.log('[posts] already at target, skipping'); return }

  const prompts = pick(GENERAL_PROMPTS, Math.min(needed, GENERAL_PROMPTS.length))
  const rows = prompts.map(body => ({ user_id: userId, body }))
  const { error } = await supabase.from('posts').insert(rows)
  if (error) throw new Error(`posts insert failed: ${error.message}`)
  console.log(`[posts] inserted ${rows.length} general post(s)`)
}

async function seedMatchReviews(userId) {
  const { count } = await supabase
    .from('comments')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
  const needed = TARGET_REVIEWS - (count ?? 0)
  if (needed <= 0) { console.log('[reviews] already at target, skipping'); return }

  const { data: matches, error: matchError } = await supabase
    .from('matches')
    .select('id')
    .eq('status', 'finished')
    .order('kickoff_at', { ascending: false })
    .limit(needed)
  if (matchError) throw new Error(`matches query failed: ${matchError.message}`)
  if (!matches || matches.length === 0) {
    console.log('[reviews] no finished matches found yet — run scripts/sync.js first, skipping')
    return
  }

  const rows = matches.map(m => ({
    user_id: userId,
    match_id: m.id,
    body: REVIEW_PROMPTS[Math.floor(Math.random() * REVIEW_PROMPTS.length)],
  }))
  const { error } = await supabase.from('comments').insert(rows)
  if (error) throw new Error(`comments insert failed: ${error.message}`)
  console.log(`[reviews] inserted ${rows.length} match review(s)`)
}

async function seedLists(userId) {
  const { count } = await supabase
    .from('user_lists')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
  const needed = TARGET_LISTS - (count ?? 0)
  if (needed <= 0) { console.log('[lists] already at target, skipping'); return }

  const themes = pick(LIST_THEMES, Math.min(needed, LIST_THEMES.length))
  for (const theme of themes) {
    const { data: list, error: listError } = await supabase
      .from('user_lists')
      .insert({ user_id: userId, name: theme.name, description: theme.description, is_public: true })
      .select('id')
      .single()
    if (listError) { console.error(`[lists] failed to create "${theme.name}": ${listError.message}`); continue }

    const { data: matches } = await supabase
      .from('matches')
      .select('id')
      .eq('status', 'finished')
      .order('kickoff_at', { ascending: false })
      .limit(8)
    if (matches && matches.length > 0) {
      await supabase.from('user_list_matches').insert(
        matches.map(m => ({ list_id: list.id, match_id: m.id }))
      )
    }
  }
  console.log(`[lists] created ${themes.length} list(s)`)
}

async function seedFixtureDiscussions(userId) {
  // One discussion post per big upcoming fixture (top-division matches in
  // the next 14 days) — flagged separately from general posts so a rerun
  // doesn't recreate one per match every time.
  const { data: upcoming, error } = await supabase
    .from('matches')
    .select('id, kickoff_at, home_team:teams!matches_home_team_id_fkey(name), away_team:teams!matches_away_team_id_fkey(name)')
    .eq('status', 'scheduled')
    .gte('kickoff_at', new Date().toISOString())
    .lte('kickoff_at', new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString())
    .order('kickoff_at', { ascending: true })
    .limit(10)
  if (error) throw new Error(`upcoming matches query failed: ${error.message}`)
  if (!upcoming || upcoming.length === 0) { console.log('[fixtures] no upcoming matches found, skipping'); return }

  const { data: existingTags } = await supabase
    .from('posts')
    .select('match_id')
    .eq('user_id', userId)
    .not('match_id', 'is', null)
  const alreadyTagged = new Set((existingTags ?? []).map(r => r.match_id))

  const rows = upcoming
    .filter(m => !alreadyTagged.has(m.id))
    .map(m => ({
      user_id: userId,
      match_id: m.id,
      body: `${m.home_team?.name ?? 'Ev sahibi'} - ${m.away_team?.name ?? 'Deplasman'} maçını nasıl bitmesini bekliyorsun? Tahminini paylaş.`,
    }))
  if (rows.length === 0) { console.log('[fixtures] already covered, skipping'); return }

  const { error: insertError } = await supabase.from('posts').insert(rows)
  if (insertError) throw new Error(`fixture discussion insert failed: ${insertError.message}`)
  console.log(`[fixtures] inserted ${rows.length} discussion post(s)`)
}

async function main() {
  const userId = await getOrCreateEditorialUser()
  await seedGeneralPosts(userId)
  await seedMatchReviews(userId)
  await seedLists(userId)
  await seedFixtureDiscussions(userId)
  console.log('[editorial] done')
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
