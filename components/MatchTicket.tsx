'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { track } from '@/lib/analytics'

export type TicketData = {
  matchId: string
  home: string
  away: string
  homeLogo: string | null
  awayLogo: string | null
  kickoffAt: string
  venue: string | null
  competition: string | null
  photoUrl: string
  username: string
  withName?: string | null
  withIsUser?: boolean
}

// Deterministic pseudo seat numbers so a user's ticket never changes
function seeded(seedStr: string): () => number {
  let seed = 0
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0
  return () => {
    seed = (seed * 1103515245 + 12345) >>> 0
    return seed / 4294967296
  }
}

// Remote images are routed through our same-origin proxy so the canvas can
// read them back as a JPG without CORS taint. Local assets (/stadiums/...)
// load directly.
function proxied(src: string): string {
  if (src.startsWith('http://') || src.startsWith('https://')) {
    return `/api/img?url=${encodeURIComponent(src)}`
  }
  return src
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = proxied(src)
  })
}

// cover-fit draw
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.width, h / img.height)
  const sw = w / scale
  const sh = h / scale
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawCrestPlaceholder(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, initial: string) {
  ctx.save()
  ctx.fillStyle = '#141414'
  ctx.beginPath()
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f5f2ea'
  ctx.font = `700 ${size * 0.45}px Georgia, serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(initial.toUpperCase(), cx, cy + 1)
  ctx.restore()
}

async function drawTicket(canvas: HTMLCanvasElement, t: TicketData) {
  const W = 1280
  const H = 440
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const [photo, homeLogo, awayLogo] = await Promise.all([
    loadImage(t.photoUrl),
    t.homeLogo ? loadImage(t.homeLogo) : Promise.resolve(null),
    t.awayLogo ? loadImage(t.awayLogo) : Promise.resolve(null),
  ])

  // page background
  ctx.fillStyle = '#1a1a1a'
  ctx.fillRect(0, 0, W, H)

  // ticket body
  const M = 28
  const TW = W - M * 2
  const TH = H - M * 2
  roundedPath(ctx, M, M, TW, TH, 18)
  ctx.save()
  ctx.clip()

  const photoW = 430
  const stubW = 180
  const panelX = M + photoW
  const panelW = TW - photoW - stubW
  const stubX = M + TW - stubW

  // left: stadium photo
  ctx.fillStyle = '#222222'
  ctx.fillRect(M, M, photoW, TH)
  if (photo) drawCover(ctx, photo, M, M, photoW, TH)
  const grad = ctx.createLinearGradient(M + photoW - 90, 0, M + photoW, 0)
  grad.addColorStop(0, 'rgba(0,0,0,0)')
  grad.addColorStop(1, 'rgba(0,0,0,0.45)')
  ctx.fillStyle = grad
  ctx.fillRect(M + photoW - 90, M, 90, TH)

  // middle: white panel
  ctx.fillStyle = '#f5f2ea'
  ctx.fillRect(panelX, M, panelW, TH)

  // right: black stub
  ctx.fillStyle = '#101010'
  ctx.fillRect(stubX, M, stubW, TH)
  ctx.restore()

  // accent: orange band down the left edge of the stub
  ctx.fillStyle = '#c8782a'
  ctx.fillRect(stubX, M, 6, TH)

  // accent: thin gold rule separating photo from panel
  ctx.fillStyle = '#c8a040'
  ctx.fillRect(panelX, M, 3, TH)

  // perforation between panel and stub
  ctx.save()
  ctx.strokeStyle = '#8a8278'
  ctx.setLineDash([4, 8])
  ctx.beginPath()
  ctx.moveTo(stubX, M + 14)
  ctx.lineTo(stubX, M + TH - 14)
  ctx.stroke()
  ctx.restore()

  const cx = panelX + panelW / 2

  // header
  ctx.fillStyle = '#c8782a'
  ctx.font = '700 17px Helvetica, Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('90X  ·  MATCHDAY TICKET', cx, M + 44)

  // accent: short underline under the header
  ctx.fillStyle = '#c8a040'
  ctx.fillRect(cx - 30, M + 54, 60, 3)

  // team names: shrink the font until the full name fits, truncate only as a
  // last resort at the minimum size
  ctx.fillStyle = '#141414'
  const nameY = M + 96
  const colHalf = panelW / 2 - 60
  const drawTeamName = (name: string, x: number) => {
    const text = name.toUpperCase()
    let size = 30
    ctx.font = `700 ${size}px Georgia, serif`
    while (ctx.measureText(text).width > colHalf && size > 16) {
      size -= 1
      ctx.font = `700 ${size}px Georgia, serif`
    }
    let out = text
    while (ctx.measureText(out).width > colHalf && out.length > 3) {
      out = out.slice(0, -1)
    }
    if (out !== text) out += '…'
    ctx.fillText(out, x, nameY)
  }
  drawTeamName(t.home, panelX + panelW * 0.27)
  drawTeamName(t.away, panelX + panelW * 0.73)

  ctx.fillStyle = '#8a8278'
  ctx.font = '700 16px Helvetica, Arial, sans-serif'
  ctx.fillText('VS', cx, nameY - 6)

  // crests
  const logoSize = 74
  const logoY = nameY + 28
  if (homeLogo) ctx.drawImage(homeLogo, panelX + panelW * 0.27 - logoSize / 2, logoY, logoSize, logoSize)
  else drawCrestPlaceholder(ctx, panelX + panelW * 0.27, logoY + logoSize / 2, logoSize, t.home[0] ?? '?')
  if (awayLogo) ctx.drawImage(awayLogo, panelX + panelW * 0.73 - logoSize / 2, logoY, logoSize, logoSize)
  else drawCrestPlaceholder(ctx, panelX + panelW * 0.73, logoY + logoSize / 2, logoSize, t.away[0] ?? '?')

  // ticket holder (plus optional companion: "@you & @friend" or "@you & Dad")
  const holderY = logoY + logoSize + 44
  ctx.fillStyle = '#8a8278'
  ctx.font = '600 14px Helvetica, Arial, sans-serif'
  ctx.fillText(t.withName ? 'TICKET HOLDERS' : 'TICKET HOLDER', cx, holderY)
  ctx.fillStyle = '#141414'
  const holderText = t.withName
    ? `@${t.username}  &  ${t.withIsUser ? '@' : ''}${t.withName}`
    : '@' + t.username
  let holderSize = 24
  ctx.font = `700 ${holderSize}px Georgia, serif`
  while (ctx.measureText(holderText).width > panelW - 60 && holderSize > 15) {
    holderSize -= 1
    ctx.font = `700 ${holderSize}px Georgia, serif`
  }
  ctx.fillText(holderText, cx, holderY + 32)

  // date / day / time boxes
  const kickoff = new Date(t.kickoffAt)
  const dateStr = kickoff.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()
  const dayStr = kickoff.toLocaleDateString('en-GB', { weekday: 'long' }).toUpperCase()
  const timeStr = kickoff.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const infoY = holderY + 76
  ctx.font = '700 15px Helvetica, Arial, sans-serif'
  ctx.fillStyle = '#141414'
  const cols = [
    { x: panelX + panelW * 0.22, text: dateStr },
    { x: cx, text: dayStr },
    { x: panelX + panelW * 0.78, text: timeStr },
  ]
  for (const col of cols) ctx.fillText(col.text, col.x, infoY)
  ctx.save()
  ctx.strokeStyle = '#c9c4b8'
  ctx.setLineDash([3, 5])
  for (const x of [panelX + panelW * 0.38, panelX + panelW * 0.62]) {
    ctx.beginPath()
    ctx.moveTo(x, infoY - 18)
    ctx.lineTo(x, infoY + 6)
    ctx.stroke()
  }
  ctx.restore()

  // venue strip
  ctx.fillStyle = '#8a8278'
  ctx.font = '600 13px Helvetica, Arial, sans-serif'
  const venueLine = [t.venue, t.competition].filter(Boolean).join('  ·  ').toUpperCase()
  if (venueLine) ctx.fillText(venueLine, cx, M + TH - 26)

  // stub: vertical barcode strip (decorative)
  const stubCx = stubX + stubW / 2 + 3
  const barRand = seeded(t.matchId)
  let by = M + 30
  while (by < M + TH - 80) {
    const bh = 3 + Math.floor(barRand() * 6)
    ctx.fillStyle = '#f5f2ea'
    ctx.fillRect(stubCx - 44, by, 88, bh)
    by += bh + 3 + Math.floor(barRand() * 5)
  }

  // stub: 90X wordmark at the bottom
  ctx.textAlign = 'center'
  ctx.fillStyle = '#c8782a'
  ctx.font = '800 26px Georgia, serif'
  ctx.fillText('90X', stubCx, M + TH - 36)
  ctx.fillStyle = '#8a8278'
  ctx.font = '600 10px Helvetica, Arial, sans-serif'
  ctx.fillText('ADMIT ONE', stubCx, M + TH - 18)
}

export default function MatchTicket({ ticket }: { ticket: TicketData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const [copied, setCopied] = useState(false)

  const render = useCallback(async () => {
    if (!canvasRef.current) return
    await drawTicket(canvasRef.current, ticket)
    setReady(true)
  }, [ticket])

  useEffect(() => {
    render()
  }, [render])

  async function download() {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      const url = canvas.toDataURL('image/jpeg', 0.92)
      const a = document.createElement('a')
      a.href = url
      a.download = `90x-ticket-${ticket.home}-${ticket.away}.jpg`.replace(/\s+/g, '-').toLowerCase()
      a.click()
    } catch {
      // canvas tainted by a logo without CORS headers: redraw without logos and retry
      await drawTicket(canvasRef.current!, { ...ticket, homeLogo: null, awayLogo: null })
      const url = canvasRef.current!.toDataURL('image/jpeg', 0.92)
      const a = document.createElement('a')
      a.href = url
      a.download = `90x-ticket-${ticket.home}-${ticket.away}.jpg`.replace(/\s+/g, '-').toLowerCase()
      a.click()
      render()
    }
  }

  function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  }

  // Share the ticket image itself where the device supports file sharing
  // (Web Share Level 2 — most mobile browsers); otherwise copy the match link,
  // whose OG card previews the same fixture.
  async function share() {
    const canvas = canvasRef.current
    if (!canvas) return
    track('share_clicked', { surface: 'ticket' })

    let blob: Blob | null = null
    try {
      blob = await canvasToBlob(canvas)
    } catch {
      // tainted canvas — redraw without logos (same fallback as download)
      await drawTicket(canvas, { ...ticket, homeLogo: null, awayLogo: null })
      blob = await canvasToBlob(canvas)
      render()
    }

    const matchUrl = `${location.origin}/match/${ticket.matchId}`
    const shareTitle = `${ticket.home} vs ${ticket.away} — my 90X ticket`

    if (blob && navigator.share) {
      const file = new File([blob], 'ticket.jpg', { type: 'image/jpeg' })
      try {
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: shareTitle, url: matchUrl })
          return
        }
        await navigator.share({ title: shareTitle, url: matchUrl })
        return
      } catch {
        // user cancelled or share failed — fall through to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(matchUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard unavailable */ }
  }

  return (
    <div style={{ marginBottom: '28px' }}>
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: 'auto', borderRadius: '10px', display: 'block' }}
      />
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '10px' }}>
        <button
          onClick={share}
          disabled={!ready}
          style={{
            background: '#2a2f36',
            color: '#eee8dc',
            border: '1px solid #3a3a3a',
            borderRadius: '4px',
            padding: '8px 18px',
            fontSize: '13px',
            fontWeight: 700,
            cursor: ready ? 'pointer' : 'wait',
          }}
        >
          {copied ? 'Link copied!' : '↗ Share'}
        </button>
        <button
          onClick={download}
          disabled={!ready}
          style={{
            background: '#c8782a',
            color: '#1a1a1a',
            border: 'none',
            borderRadius: '4px',
            padding: '8px 18px',
            fontSize: '13px',
            fontWeight: 700,
            cursor: ready ? 'pointer' : 'wait',
          }}
        >
          ⬇ Download as JPG
        </button>
      </div>
    </div>
  )
}
