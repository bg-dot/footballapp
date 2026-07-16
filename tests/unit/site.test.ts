import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'

import { siteUrl } from '../../lib/site.ts'

const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL
const originalVercelUrl = process.env.VERCEL_URL

afterEach(() => {
  if (originalSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL
  else process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl
  if (originalVercelUrl === undefined) delete process.env.VERCEL_URL
  else process.env.VERCEL_URL = originalVercelUrl
})

test('prefers the explicit production URL', () => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://90x.example'
  process.env.VERCEL_URL = 'preview.vercel.app'
  assert.equal(siteUrl(), 'https://90x.example')
})

test('uses the Vercel URL for previews', () => {
  delete process.env.NEXT_PUBLIC_SITE_URL
  process.env.VERCEL_URL = 'preview.vercel.app'
  assert.equal(siteUrl(), 'https://preview.vercel.app')
})

test('falls back to localhost', () => {
  delete process.env.NEXT_PUBLIC_SITE_URL
  delete process.env.VERCEL_URL
  assert.equal(siteUrl(), 'http://localhost:3000')
})
