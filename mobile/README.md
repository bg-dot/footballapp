# 90X Mobile

Native mobile app (iOS + Android) for 90X, built with [Expo](https://expo.dev) /
React Native. It talks directly to the same Supabase backend as the web app, so
accounts, logs, ratings, lists and follows are shared between web and mobile.

## Features

- **Home** — live matches, recent results and upcoming fixtures
- **Activity feed** — Following + Discover tabs (what friends watch, popular reviews)
- **Match reminders** — watchlisting an upcoming match schedules a local
  notification 15 minutes before kick-off
- **Matches** — full match browser with status + league filters and infinite scroll
- **Match detail** — score, community stats, AI predictions, comments, and
  log / rate (1-5 stars) / like / watchlist / add-to-list actions
- **Leagues** — league browser, standings tables and latest fixtures
- **Search** — team search and `Team A vs Team B` head-to-head mode
- **Lists** — browse public lists, create your own, add matches from the match page
- **Profiles** — your diary (logs, watchlist, lists), other members, follow/unfollow
- **Auth** — email/password sign in and sign up (same accounts as the website)
- **Settings** — edit username (24h cooldown, like the web) and bio

## Getting started

1. Install dependencies:

   ```bash
   cd mobile
   npm install
   ```

2. Configure Supabase. Copy the example env file and fill in your values — they
   are the same `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   values the web app uses:

   ```bash
   cp .env.example .env
   ```

3. Start the dev server:

   ```bash
   npx expo start
   ```

   Then scan the QR code with the [Expo Go](https://expo.dev/go) app on your
   phone (Android: Expo Go app, iOS: camera app), or press `a` / `i` to open an
   Android emulator / iOS simulator.

## Building store binaries

Use [EAS Build](https://docs.expo.dev/build/introduction/):

```bash
npm install -g eas-cli
eas login
eas build --platform android   # .aab / .apk
eas build --platform ios       # needs an Apple Developer account
```

Remember to set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`
as EAS build secrets/env vars, since `.env` is not committed.

## Notes & limitations

- Run `scripts/migrate-hardening.sql`, `scripts/migrate-social.sql`,
  `scripts/migrate-engagement.sql`, `scripts/migrate-90x.sql` and
  `scripts/migrate-daily-notifications.sql` and `scripts/migrate-attended-with.sql` (repo root)
  once each, in that order, in the Supabase SQL editor — they add the RLS
  floor, length limits, indexes, comment likes, avatar storage policies,
  the prediction game tables, favorite teams, list likes and the
  watched-at-the-stadium flag.
- **Reads require RLS read access** for the `anon`/`authenticated` roles on:
  `matches`, `teams`, `competitions`, `seasons`, `standings`, `users`,
  `comments`, `user_lists`, `user_list_matches`, `user_follows`,
  `user_match_logs`, `user_match_watchlist`, `user_match_ratings`,
  `user_match_likes`, and the `match_rating_summary`, `match_watch_summary`,
  `match_predictions` views. Writes go through the user's own session and the
  same RLS policies the web app already relies on.
- **Avatar upload** works natively once `migrate-social.sql` is applied
  (it adds the storage policies). **Google sign-in** is still web-only —
  it needs native OAuth configuration in the Supabase dashboard.
- Match reminders are local notifications scheduled on the device: they only
  cover matches watchlisted on that device, and won't adjust if a kickoff
  time changes after scheduling.
