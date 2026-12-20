import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequest } from '../functions/api/[[path]]'

const appOrigin = 'https://coflog.pages.dev'
const testEmail = 'coffee@example.com'
const resendApiKey = 'test-resend-secret'

afterEach(() => {
  vi.unstubAllGlobals()
})

type LoginRequest = { email: string; created_at: number }
type MagicLink = {
  token_hash: string
  email: string
  expires_at: number
  used_at: number | null
  code_hash: string
  failed_attempts: number
}
type User = { id: string; email: string }

class TestD1 {
  loginRequests: LoginRequest[] = []
  magicLinks: MagicLink[] = []
  users: User[] = []
  sessions: { token_hash: string; user_id: string; expires_at: number }[] = []

  prepare(query: string) {
    return new TestStatement(this, query)
  }

  async batch(statements: TestStatement[]) {
    return Promise.all(statements.map((statement) => statement.run()))
  }
}

class TestStatement {
  private values: (string | number | null)[] = []

  constructor(private readonly db: TestD1, private readonly query: string) {}

  bind(...values: (string | number | null)[]) {
    this.values = values
    return this
  }

  async first<T>(): Promise<T | null> {
    const sql = this.query.replace(/\s+/g, ' ').trim()
    let result: unknown = null

    if (sql.startsWith('SELECT MAX(created_at) AS latest FROM login_requests')) {
      const email = this.values[0]
      const rows = this.db.loginRequests.filter((row) => row.email === email)
      result = { latest: rows.length ? Math.max(...rows.map((row) => row.created_at)) : null }
    } else if (sql.startsWith('SELECT COUNT(*) AS count, MIN(created_at) AS oldest FROM login_requests')) {
      const [email, since] = this.values
      const rows = this.db.loginRequests.filter((row) => row.email === email && row.created_at > Number(since))
      result = { count: rows.length, oldest: rows.length ? Math.min(...rows.map((row) => row.created_at)) : null }
    } else if (sql.startsWith('SELECT email FROM magic_links WHERE token_hash = ?')) {
      const [tokenHash, now] = this.values
      const row = this.db.magicLinks.find((link) =>
        link.token_hash === tokenHash && link.expires_at > Number(now) && link.used_at === null)
      result = row ? { email: row.email } : null
    } else if (sql.startsWith('SELECT token_hash, code_hash, failed_attempts FROM magic_links')) {
      const [email, now] = this.values
      const row = this.db.magicLinks
        .filter((link) => link.email === email && link.expires_at > Number(now) && link.used_at === null)
        .sort((left, right) => right.expires_at - left.expires_at)[0]
      result = row ? {
        token_hash: row.token_hash,
        code_hash: row.code_hash,
        failed_attempts: row.failed_attempts,
      } : null
    } else if (sql.startsWith('SELECT id, email FROM users WHERE email = ?')) {
      result = this.db.users.find((user) => user.email === this.values[0]) ?? null
    }

    return result as T | null
  }

  async run() {
    const sql = this.query.replace(/\s+/g, ' ').trim()
    let changes = 0

    if (sql.startsWith('DELETE FROM login_requests WHERE created_at < ?')) {
      const before = this.db.loginRequests.length
      this.db.loginRequests = this.db.loginRequests.filter((row) => row.created_at >= Number(this.values[0]))
      changes = before - this.db.loginRequests.length
    } else if (sql.startsWith('INSERT INTO login_requests')) {
      this.db.loginRequests.push({ email: String(this.values[0]), created_at: Number(this.values[1]) })
      changes = 1
    } else if (sql.startsWith('DELETE FROM magic_links WHERE expires_at < ? OR used_at IS NOT NULL')) {
      const before = this.db.magicLinks.length
      this.db.magicLinks = this.db.magicLinks.filter((link) =>
        link.expires_at >= Number(this.values[0]) && link.used_at === null)
      changes = before - this.db.magicLinks.length
    } else if (sql.startsWith('INSERT INTO magic_links')) {
      this.db.magicLinks.push({
        token_hash: String(this.values[0]),
        email: String(this.values[1]),
        expires_at: Number(this.values[2]),
        used_at: null,
        code_hash: String(this.values[3]),
        failed_attempts: 0,
      })
      changes = 1
    } else if (sql.startsWith('UPDATE magic_links SET used_at = ? WHERE email = ? AND token_hash != ?')) {
      const [now, email, tokenHash] = this.values
      for (const link of this.db.magicLinks) {
        if (link.email === email && link.token_hash !== tokenHash && link.used_at === null) {
          link.used_at = Number(now)
          changes += 1
        }
      }
    } else if (sql.startsWith('DELETE FROM magic_links WHERE token_hash = ?')) {
      const before = this.db.magicLinks.length
      this.db.magicLinks = this.db.magicLinks.filter((link) => link.token_hash !== this.values[0])
      changes = before - this.db.magicLinks.length
    } else if (sql.startsWith('UPDATE magic_links SET failed_attempts = failed_attempts + 1')) {
      const [maxAttempts, now, tokenHash, expiresAfter, lessThanAttempts] = this.values
      const link = this.db.magicLinks.find((item) =>
        item.token_hash === tokenHash
        && item.used_at === null
        && item.expires_at > Number(expiresAfter)
        && item.failed_attempts < Number(lessThanAttempts))
      if (link) {
        link.failed_attempts += 1
        if (link.failed_attempts >= Number(maxAttempts)) link.used_at = Number(now)
        changes = 1
      }
    } else if (sql.startsWith('UPDATE magic_links SET used_at = ? WHERE token_hash = ?')) {
      const [now, tokenHash, expiresAfter, lessThanAttempts] = this.values
      const link = this.db.magicLinks.find((item) =>
        item.token_hash === tokenHash
        && item.used_at === null
        && item.expires_at > Number(expiresAfter)
        && (lessThanAttempts === undefined || item.failed_attempts < Number(lessThanAttempts)))
      if (link) {
        link.used_at = Number(now)
        changes = 1
      }
    } else if (sql.startsWith('INSERT INTO users')) {
      const [id, email] = this.values
      if (!this.db.users.some((user) => user.email === email)) {
        this.db.users.push({ id: String(id), email: String(email) })
        changes = 1
      }
    } else if (sql.startsWith('DELETE FROM sessions WHERE expires_at < ?')) {
      const before = this.db.sessions.length
      this.db.sessions = this.db.sessions.filter((session) => session.expires_at >= Number(this.values[0]))
      changes = before - this.db.sessions.length
    } else if (sql.startsWith('INSERT INTO sessions')) {
      this.db.sessions.push({
        token_hash: String(this.values[0]),
        user_id: String(this.values[1]),
        expires_at: Number(this.values[2]),
      })
      changes = 1
    }

    return { success: true, meta: { changes } }
  }
}

function request(path: string, body: unknown) {
  return new Request(`${appOrigin}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: appOrigin },
    body: JSON.stringify(body),
  })
}

async function sendSignInEmail(db: TestD1) {
  const resend = vi.fn(async () => new Response('{"id":"email-id"}', { status: 200 }))
  vi.stubGlobal('fetch', resend)
  const response = await onRequest({
    request: request('/api/auth/request-link', { email: testEmail }),
    env: { DB: db, APP_ORIGIN: appOrigin, EMAIL_FROM: 'Coflog <test@example.com>', RESEND_API_KEY: resendApiKey },
  })
  expect(response.status).toBe(200)
  const emailPayload = JSON.parse(String(resend.mock.calls[0]?.[1]?.body)) as { html: string; text: string }
  const token = emailPayload.text.match(/token=([^\s]+)/)?.[1]
  const code = emailPayload.text.match(/enter this 6-digit code on the Coflog sign-in page:\s*(\d{6})/i)?.[1]
  expect(token).toBeTruthy()
  expect(code).toMatch(/^\d{6}$/)
  expect(emailPayload.text).toContain('\n\nOR\n\n')
  expect(emailPayload.text).toContain('OPTION 1 · EMAIL LINK')
  expect(emailPayload.text).toContain('OPTION 2 · SIGN-IN CODE')
  expect(emailPayload.text).not.toContain('Using one option invalidates the other.')
  expect(emailPayload.html).toContain('>OR</td>')
  expect(emailPayload.html).toContain('Continue to Coflog')
  expect(emailPayload.html).toContain('6-digit code on the Coflog sign-in page')
  expect(emailPayload.html).not.toContain('Using one option invalidates the other.')
  expect(emailPayload.html).toContain(`>${code}</p>`)
  return { token: String(token), code: String(code) }
}

async function verifyCode(db: TestD1, code: string) {
  return onRequest({
    request: request('/api/auth/verify-code', { email: testEmail, code }),
    env: { DB: db, APP_ORIGIN: appOrigin, RESEND_API_KEY: resendApiKey },
  })
}

async function verifyLink(db: TestD1, token: string) {
  return onRequest({
    request: request('/api/auth/verify', { token }),
    env: { DB: db, APP_ORIGIN: appOrigin },
  })
}

describe('email sign-in code', () => {
  it('creates a session and invalidates the paired link', async () => {
    const db = new TestD1()
    const { token, code } = await sendSignInEmail(db)

    const codeResponse = await verifyCode(db, code)
    expect(codeResponse.status).toBe(200)
    expect(codeResponse.headers.get('Set-Cookie')).toContain('coflog_session=')
    expect((await verifyLink(db, token)).status).toBe(400)
  })

  it('allows the link to sign in and invalidates its paired code', async () => {
    const db = new TestD1()
    const { token, code } = await sendSignInEmail(db)

    expect((await verifyLink(db, token)).status).toBe(200)
    expect((await verifyCode(db, code)).status).toBe(400)
  })

  it('invalidates both methods after five incorrect code attempts', async () => {
    const db = new TestD1()
    const { token, code } = await sendSignInEmail(db)

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await verifyCode(db, code === '000000' ? '000001' : '000000')).status).toBe(400)
    }
    expect((await verifyCode(db, code)).status).toBe(400)
    expect((await verifyLink(db, token)).status).toBe(400)
  })
})
