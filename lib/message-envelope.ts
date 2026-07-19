export type MessageEnvelope = {
  id: string
  recipientId: string
  senderDeviceId: string
  recipientDeviceId: string
  ciphertext: string
  iv: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function parseMessageEnvelope(value: unknown): MessageEnvelope | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  const ids = ['id', 'recipientId', 'senderDeviceId', 'recipientDeviceId'] as const
  if (ids.some(key => typeof input[key] !== 'string' || !UUID.test(input[key]))) return null
  if (
    typeof input.ciphertext !== 'string'
    || input.ciphertext.length < 1
    || input.ciphertext.length > 8192
  ) return null
  if (
    typeof input.iv !== 'string'
    || input.iv.length < 12
    || input.iv.length > 64
  ) return null

  return {
    id: input.id as string,
    recipientId: input.recipientId as string,
    senderDeviceId: input.senderDeviceId as string,
    recipientDeviceId: input.recipientDeviceId as string,
    ciphertext: input.ciphertext,
    iv: input.iv,
  }
}
