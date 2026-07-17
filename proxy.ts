import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { LOCALE_COOKIE, localeHref, splitLocale, type Locale } from '@/lib/i18n/config'
import { negotiateLocale } from '@/lib/i18n/detect'

const PROTECTED_PREFIXES = ['/lists/create', '/messages']

// ── Locale routing ───────────────────────────────────────────────────────────
// English is canonical and UNPREFIXED (/match/123 — already indexed; must not
// change). Turkish lives at /tr/... . Mechanics:
//   - unprefixed → internal REWRITE to /en/... (URL unchanged in the browser)
//   - /tr/*      → pass through (never redirected: no loops possible)
//   - /en/*      → 308 to the unprefixed form (canonical hygiene)
//   - first visit with Turkish Accept-Language (no cookie), or cookie=tr, on
//     an unprefixed URL → 307 to /tr/... (+ set cookie on the redirect)

type Decision =
  | { kind: 'next'; locale: Locale }
  | { kind: 'rewrite'; url: URL; locale: Locale }
  | { kind: 'redirect'; url: URL; status: 307 | 308; setCookie?: Locale; locale: Locale }

function decideLocale(request: NextRequest): Decision {
  const { pathname } = request.nextUrl

  // Exclusions FIRST: these must resolve exactly as before, never localized.
  // A wrong branch here 404s sitemaps/APIs and torches the Phase-1 indexing.
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/auth') ||
    pathname.endsWith('.xml') ||
    pathname.endsWith('.txt') ||
    pathname === '/favicon.ico'
  ) {
    return { kind: 'next', locale: 'en' }
  }

  // Root-level metadata images (site default) live at app root — pass through.
  if (/^\/(opengraph-image|twitter-image|icon|apple-icon)/.test(pathname)) {
    return { kind: 'next', locale: 'en' }
  }

  // Nested metadata image routes moved under app/[locale] with their pages,
  // but their crawler-known URLs are unprefixed — they must be REWRITTEN,
  // never redirected (some scrapers won't follow redirects on og:image).
  const isMetaImage =
    pathname.includes('/opengraph-image') || pathname.includes('/twitter-image')

  // /en/* → strip the prefix (permanent; en is canonical unprefixed)
  if (pathname === '/en' || pathname.startsWith('/en/')) {
    if (isMetaImage) return { kind: 'next', locale: 'en' }
    const url = request.nextUrl.clone()
    url.pathname = pathname.slice(3) || '/'
    return { kind: 'redirect', url, status: 308, locale: 'en' }
  }

  // /tr/* → serve Turkish; never redirect from here
  if (pathname === '/tr' || pathname.startsWith('/tr/')) {
    return { kind: 'next', locale: 'tr' }
  }

  // Unprefixed. Meta images always rewrite to /en — no locale detection.
  if (!isMetaImage) {
    const cookie = request.cookies.get(LOCALE_COOKIE)?.value
    const wantsTr =
      cookie === 'tr' ||
      (!cookie && negotiateLocale(request.headers.get('accept-language')) === 'tr')
    if (wantsTr) {
      const url = request.nextUrl.clone()
      url.pathname = pathname === '/' ? '/tr' : `/tr${pathname}`
      // 307 (temporary): the target depends on cookie/header — never cacheable
      return { kind: 'redirect', url, status: 307, setCookie: 'tr', locale: 'tr' }
    }
  }

  const url = request.nextUrl.clone()
  url.pathname = `/en${pathname === '/' ? '' : pathname}`
  return { kind: 'rewrite', url, locale: 'en' }
}

export async function proxy(request: NextRequest) {
  const decision = decideLocale(request)

  // Factory pattern: Supabase's setAll below re-creates the SAME response
  // shape, so refreshed auth cookies survive whichever kind we return.
  const makeResponse = () =>
    decision.kind === 'redirect'
      ? NextResponse.redirect(decision.url, decision.status)
      : decision.kind === 'rewrite'
        ? NextResponse.rewrite(decision.url, { request })
        : NextResponse.next({ request })

  let response = makeResponse()

  // Locale-only traffic must stay CPU-only and cacheable. Calling
  // auth.getUser() here used to add a Tokyo network round-trip to every public
  // page and caused otherwise-static/ISR responses to carry auth state.
  const { path: purePath } = splitLocale(request.nextUrl.pathname)
  const needsAuth = PROTECTED_PREFIXES.some(p => purePath.startsWith(p))

  if (!needsAuth) {
    if (decision.kind === 'redirect' && decision.setCookie) {
      response.cookies.set(LOCALE_COOKIE, decision.setCookie, {
        path: '/',
        maxAge: 31_536_000,
        sameSite: 'lax',
      })
    }
    return response
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          response = makeResponse()
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Only protected routes pay for server-side token verification/session refresh.
  const { data: { user } } = await supabase.auth.getUser()
  if (needsAuth && !user) {
    const loginUrl = new URL(localeHref(decision.locale, '/login'), request.url)
    // Full (possibly /tr-prefixed) path so post-login lands back correctly
    loginUrl.searchParams.set('next', request.nextUrl.pathname)
    const redirect = NextResponse.redirect(loginUrl)
    // Carry any freshly-refreshed auth cookies onto the new response
    response.cookies.getAll().forEach(c => redirect.cookies.set(c))
    return redirect
  }

  if (decision.kind === 'redirect' && decision.setCookie) {
    response.cookies.set(LOCALE_COOKIE, decision.setCookie, {
      path: '/',
      maxAge: 31_536_000,
      sameSite: 'lax',
    })
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|xml|txt)$).*)',
  ],
}
