import { siteUrl } from '@/lib/site'

// Plain-HTML email templates in the app's palette. Kept as string builders —
// no react-email dependency, nothing to render server-side.

function shell(body: string): string {
  return `
<div style="background:#14181c;padding:32px 16px;font-family:Georgia,serif;color:#eee8dc">
  <div style="max-width:520px;margin:0 auto">
    <div style="font-size:28px;font-weight:700;margin-bottom:24px">90<span style="color:#e8112d">X</span></div>
    ${body}
  </div>
</div>`
}

export function streakReminderEmail(streak: number): { subject: string; html: string } {
  return {
    subject: `🔥 Your ${streak}-day streak ends tonight`,
    html: shell(`
      <p style="font-size:16px;line-height:1.6">You're on a <strong>${streak}-day</strong> daily-game streak — but you haven't played today.</p>
      <p style="font-size:14px;color:#a09888;line-height:1.6">One guess keeps it alive. It takes ten seconds.</p>
      <p style="margin-top:24px">
        <a href="${siteUrl()}/daily" style="background:#c8782a;color:#1a1a1a;text-decoration:none;padding:12px 24px;border-radius:4px;font-weight:700;font-size:14px">Play today's match</a>
      </p>`),
  }
}

export function weeklyDigestEmail(d: {
  username: string
  logsThisWeek: number
  likesReceived: number
  leaderboardRank: number | null
  nextFixture: string | null
}): { subject: string; html: string } {
  const rows: string[] = []
  if (d.logsThisWeek > 0) rows.push(`<li>You logged <strong>${d.logsThisWeek}</strong> ${d.logsThisWeek === 1 ? 'match' : 'matches'}</li>`)
  if (d.likesReceived > 0) rows.push(`<li>Your reviews got <strong>${d.likesReceived}</strong> ${d.likesReceived === 1 ? 'like' : 'likes'}</li>`)
  if (d.leaderboardRank) rows.push(`<li>You're <strong>#${d.leaderboardRank}</strong> on this week's Beat the Model leaderboard</li>`)
  if (d.nextFixture) rows.push(`<li>Coming up: <strong>${d.nextFixture}</strong></li>`)

  return {
    subject: `Your week on 90X, @${d.username}`,
    html: shell(`
      <p style="font-size:16px;line-height:1.6">Here's your football week, @${d.username}:</p>
      ${rows.length > 0
        ? `<ul style="font-size:14px;color:#a09888;line-height:1.9;padding-left:20px">${rows.join('')}</ul>`
        : `<p style="font-size:14px;color:#a09888;line-height:1.6">A quiet week — the fixtures ahead won't be.</p>`}
      <p style="margin-top:24px">
        <a href="${siteUrl()}/feed" style="background:#c8782a;color:#1a1a1a;text-decoration:none;padding:12px 24px;border-radius:4px;font-weight:700;font-size:14px">Open your feed</a>
      </p>`),
  }
}
