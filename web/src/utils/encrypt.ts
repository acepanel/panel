import { Aes256Gcm, CipherSuite, HkdfSha512 } from '@hpke/core'
import { MlKem1024 } from '@hpke/ml-kem'

import type { LoginKey } from '@/api/panel/user'

const suite = new CipherSuite({
  kem: new MlKem1024(),
  kdf: new HkdfSha512(),
  aead: new Aes256Gcm(),
})

export async function encryptLogin(
  { key, nonce }: LoginKey,
  credentials: { username: string; password: string; pass_code: string },
) {
  const raw = Uint8Array.from(atob(key), (c) => c.charCodeAt(0))
  const recipientPublicKey = await suite.kem.deserializePublicKey(raw)
  const encoder = new TextEncoder()
  const info = encoder.encode(`AcePanel login v1:${nonce}`)
  const { enc, ct } = await suite.seal(
    { recipientPublicKey, info },
    encoder.encode(JSON.stringify(credentials)),
  )
  // Go hpke.Open 接收封装密钥与密文的拼接
  return btoa(String.fromCharCode(...new Uint8Array(enc), ...new Uint8Array(ct)))
}
