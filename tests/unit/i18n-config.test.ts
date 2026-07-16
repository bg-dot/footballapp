import assert from 'node:assert/strict'
import test from 'node:test'

import { hasLocale, localeHref, splitLocale } from '../../lib/i18n/config.ts'

test('recognizes only supported locales', () => {
  assert.equal(hasLocale('en'), true)
  assert.equal(hasLocale('tr'), true)
  assert.equal(hasLocale('de'), false)
})

test('splits locale-prefixed and canonical English paths', () => {
  assert.deepEqual(splitLocale('/tr/matches'), { locale: 'tr', path: '/matches' })
  assert.deepEqual(splitLocale('/en'), { locale: 'en', path: '/' })
  assert.deepEqual(splitLocale('/matches'), { locale: null, path: '/matches' })
})

test('builds canonical unprefixed English and prefixed Turkish links', () => {
  assert.equal(localeHref('en', '/matches'), '/matches')
  assert.equal(localeHref('tr', '/matches'), '/tr/matches')
  assert.equal(localeHref('tr', '/'), '/tr')
})
