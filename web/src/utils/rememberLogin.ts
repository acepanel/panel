interface Login {
  username: string
  password: string
}

interface EncryptedLogin {
  key: CryptoKey
  iv: Uint8Array<ArrayBuffer>
  ciphertext: ArrayBuffer
}

const storeName = 'credentials'

function access<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T> | undefined,
) {
  return new Promise<T | undefined>((resolve, reject) => {
    const open = indexedDB.open('AcePanel', 1)
    open.onupgradeneeded = () => open.result.createObjectStore(storeName)
    open.onerror = () => reject(open.error)
    open.onblocked = () => {
      open.onsuccess = () => open.result.close()
      reject(new Error('IndexedDB blocked'))
    }
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction(storeName, mode)
        const request = operation(tx.objectStore(storeName))
        tx.oncomplete = () => resolve(request?.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

function parseLogin(raw: string): Login | null {
  const { username, password } = JSON.parse(raw) ?? {}
  return typeof username === 'string' && username && typeof password === 'string' && password
    ? { username, password }
    : null
}

function rememberEnabled() {
  try {
    return localStorage.getItem('isRemember') === 'true'
  } catch {
    return false
  }
}

export async function forgetLogin() {
  try {
    localStorage.removeItem('isRemember')
    localStorage.removeItem('loginInfo')
  } catch {
    // localStorage 和 IndexedDB 可能被分别禁用
  }
  await access('readwrite', (store) => store.delete('login')).catch(() => {})
}

export async function rememberLogin({ username, password }: Login) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new TextEncoder().encode(JSON.stringify({ username, password }))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)
  // 密钥和密文一起替换，避免中途失败后两者不匹配
  await access('readwrite', (store) => {
    if (!rememberEnabled()) return
    return store.put({ key, iv, ciphertext }, 'login')
  })
}

export async function readRememberedLogin(): Promise<Login | null> {
  if (!rememberEnabled()) return null
  const saved = await access<EncryptedLogin>('readonly', (store) => store.get('login')).catch(
    () => null,
  )
  if (!saved) return null

  try {
    const { key, iv, ciphertext } = saved
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
    const login = parseLogin(new TextDecoder().decode(data))
    // 另一标签页可能在解密期间取消了记忆
    if (login) return rememberEnabled() ? login : null
  } catch {
    // 密钥丢失或密文损坏时清除失效记录
  }
  await forgetLogin()
  return null
}

export async function migrateRememberedLogin() {
  try {
    const raw = localStorage.getItem('loginInfo')
    if (raw === null) return
    localStorage.removeItem('loginInfo')
    const login = parseLogin(raw)
    if (rememberEnabled() && login) {
      await rememberLogin(login)
      return
    }
  } catch {
    // 迁移失败也不保留旧明文
  }
  await forgetLogin()
}
