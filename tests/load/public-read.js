import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'

const errorRate = new Rate('http_errors')
const pageDuration = new Trend('page_duration', true)
const baseUrl = (__ENV.BASE_URL || '').replace(/\/$/, '')
const maxVus = Math.min(Math.max(Number(__ENV.MAX_VUS || 25), 1), 5000)

if (!baseUrl) {
  throw new Error('BASE_URL is required, for example https://example.vercel.app')
}

export const options = {
  stages: [
    { duration: '30s', target: Math.max(1, Math.round(maxVus * 0.1)) },
    { duration: '1m', target: Math.max(1, Math.round(maxVus * 0.25)) },
    { duration: '2m', target: maxVus },
    { duration: '3m', target: maxVus },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    http_errors: ['rate<0.01'],
  },
  noConnectionReuse: false,
  userAgent: '90x-capacity-test/1.0',
}

const routes = [
  { path: '/', weight: 20 },
  { path: '/matches', weight: 25 },
  { path: '/leagues', weight: 15 },
  { path: '/players', weight: 15 },
  { path: '/members', weight: 10 },
  { path: '/api/search-suggest?q=arsenal', weight: 15 },
]

function selectRoute() {
  const roll = Math.random() * 100
  let cumulative = 0
  for (const route of routes) {
    cumulative += route.weight
    if (roll < cumulative) return route.path
  }
  return routes[0].path
}

export default function () {
  const path = selectRoute()
  const response = http.get(`${baseUrl}${path}`, {
    redirects: 3,
    tags: { route: path.split('?')[0] },
  })

  const ok = check(response, {
    'status is successful': res => res.status >= 200 && res.status < 400,
    'response has content': res => res.body && res.body.length > 0,
  })

  errorRate.add(!ok)
  pageDuration.add(response.timings.duration, { route: path.split('?')[0] })

  // Models active users browsing/reading rather than 5,000 requests per second.
  sleep(5 + Math.random() * 5)
}
