'use client'

const DB_NAME = '90x-secure-messages'
const STORE_NAME = 'device-keys'
const RECORD_KEY = 'primary'

export type DeviceKeyRecord = {
  id: string
  privateKey: CryptoKey
  publicKeyJwk: JsonWebKey
  fingerprint: string
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function readRecord(): Promise<DeviceKeyRecord | null> {
  const db = await openDb()
  return new Promise<DeviceKeyRecord | null>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(RECORD_KEY)
    request.onsuccess = () => resolve((request.result as DeviceKeyRecord | undefined) ?? null)
    request.onerror = () => reject(request.error)
  }).finally(() => db.close())
}

export async function saveDeviceKey(record: DeviceKeyRecord): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(record, RECORD_KEY)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
  db.close()
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach(byte => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

async function keyFingerprint(jwk: JsonWebKey): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${jwk.x ?? ''}.${jwk.y ?? ''}`)
  )
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  return hex.match(/.{4}/g)?.join('-') ?? hex
}

export async function getOrCreateDeviceKey(): Promise<DeviceKeyRecord> {
  const existing = await readRecord()
  if (existing) return existing

  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  ) as CryptoKeyPair
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  const record: DeviceKeyRecord = {
    id: crypto.randomUUID(),
    privateKey: pair.privateKey,
    publicKeyJwk,
    fingerprint: await keyFingerprint(publicKeyJwk),
  }
  await saveDeviceKey(record)
  return record
}

async function messageKey(
  privateKey: CryptoKey,
  otherPublicJwk: JsonWebKey,
  messageId: string
): Promise<CryptoKey> {
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    otherPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  )
  const sharedSecret = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256
  )
  const material = await crypto.subtle.importKey('raw', sharedSecret, 'HKDF', false, ['deriveKey'])
  const salt = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode('90X ephemeral messages v1')
  )
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: new TextEncoder().encode(messageId),
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function encryptMessage(
  plaintext: string,
  messageId: string,
  ownPrivateKey: CryptoKey,
  recipientPublicJwk: JsonWebKey
): Promise<{ ciphertext: string; iv: string }> {
  const key = await messageKey(ownPrivateKey, recipientPublicJwk, messageId)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(messageId),
    },
    key,
    new TextEncoder().encode(plaintext)
  )
  return {
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    iv: bytesToBase64(iv),
  }
}

export async function decryptMessage(
  ciphertext: string,
  iv: string,
  messageId: string,
  ownPrivateKey: CryptoKey,
  otherPublicJwk: JsonWebKey
): Promise<string> {
  const key = await messageKey(ownPrivateKey, otherPublicJwk, messageId)
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: base64ToBytes(iv),
      additionalData: new TextEncoder().encode(messageId),
    },
    key,
    base64ToBytes(ciphertext)
  )
  return new TextDecoder().decode(plaintext)
}
