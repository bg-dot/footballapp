import assert from 'node:assert/strict'
import test from 'node:test'

import { parseMessageEnvelope } from '../../lib/message-envelope.ts'

const valid = {
  id: '0198c827-06cb-7d0d-8c17-b9236b68cbca',
  recipientId: '0198c827-06cb-7d0d-8c17-b9236b68cbcb',
  senderDeviceId: '0198c827-06cb-7d0d-8c17-b9236b68cbcc',
  recipientDeviceId: '0198c827-06cb-7d0d-8c17-b9236b68cbcd',
  ciphertext: 'encrypted',
  iv: '123456789012',
}

test('accepts a bounded encrypted envelope', () => {
  assert.deepEqual(parseMessageEnvelope(valid), valid)
})

test('rejects malformed ids and oversized ciphertext', () => {
  assert.equal(parseMessageEnvelope({ ...valid, recipientId: 'not-a-uuid' }), null)
  assert.equal(parseMessageEnvelope({ ...valid, ciphertext: 'x'.repeat(8193) }), null)
})

test('rejects plaintext-only or array payloads', () => {
  assert.equal(parseMessageEnvelope({ ...valid, ciphertext: undefined, body: 'hello' }), null)
  assert.equal(parseMessageEnvelope([]), null)
})
