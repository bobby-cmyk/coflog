import type { AppData } from '../../src/model'
import { isAppData } from './journalValidation'

interface D1Result {
  success: boolean
  meta?: { changes?: number }
}

interface D1Statement {
  bind(...values: (string | number | null)[]): D1Statement
  first<T>(): Promise<T | null>
  run(): Promise<D1Result>
}

interface D1Database {
  prepare(query: string): D1Statement
  batch(statements: D1Statement[]): Promise<D1Result[]>
}

interface Env {
  DB: D1Database
  APP_ORIGIN?: string
  EMAIL_FROM?: string
  RESEND_API_KEY?: string
  LOCAL_AUTH_BYPASS?: string
  CF_PAGES_BRANCH?: string
}

interface AuthUser {
  id: string
  email: string
}

interface RequestContext {
  request: Request
  env: Env
}

const SESSION_COOKIE = 'coflog_session'
const MAGIC_LINK_TTL = 15 * 60 * 1000
const LOGIN_CODE_LENGTH = 6
const LOGIN_CODE_MAX_ATTEMPTS = 5
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000
const LOGIN_RATE_WINDOW = 15 * 60 * 1000
const LOGIN_RATE_LIMIT = 3
const LOGIN_RESEND_COOLDOWN = 30 * 1000
const MAX_JOURNAL_BYTES = 1_000_000

function jsonResponse(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  })
}

function errorResponse(message: string, status: number, headers: HeadersInit = {}) {
  return jsonResponse({ error: message }, status, headers)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readJson(request: Request, maxBytes: number): Promise<unknown | Response> {
  const contentLength = Number(request.headers.get('Content-Length') ?? 0)
  if (contentLength > maxBytes) return errorResponse('Request body is too large.', 413)

  const text = await request.text()
  if (new TextEncoder().encode(text).length > maxBytes) {
    return errorResponse('Request body is too large.', 413)
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    return errorResponse('Request body must be valid JSON.', 400)
  }
}

function appOrigin(request: Request, env: Env): string {
  return env.APP_ORIGIN ? new URL(env.APP_ORIGIN).origin : new URL(request.url).origin
}

function hasExpectedOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin')
  if (!origin) return false
  try {
    const requestOrigin = new URL(origin)
    const expectedOrigin = new URL(appOrigin(request, env))
    if (requestOrigin.origin === expectedOrigin.origin) return true

    const loopbackHosts = ['localhost', '127.0.0.1']
    return isLocalAuthBypass(env)
      && requestOrigin.protocol === 'http:'
      && expectedOrigin.protocol === 'http:'
      && requestOrigin.port === expectedOrigin.port
      && loopbackHosts.includes(requestOrigin.hostname)
      && loopbackHosts.includes(expectedOrigin.hostname)
  } catch {
    return false
  }
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function randomLoginCode(): string {
  const range = 1_000_000
  const limit = Math.floor(2 ** 32 / range) * range
  const value = new Uint32Array(1)
  do {
    crypto.getRandomValues(value)
  } while (value[0] >= limit)
  return String(value[0] % range).padStart(LOGIN_CODE_LENGTH, '0')
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function hashLoginCode(code: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`coflog:login-code:v1:${code}`))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function sessionCookie(value: string, request: Request, maxAge: number): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

function getCookie(request: Request, name: string): string | null {
  const cookie = request.headers.get('Cookie')
  if (!cookie) return null
  for (const part of cookie.split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=') || null
  }
  return null
}

async function getSession(request: Request, env: Env): Promise<AuthUser | null> {
  const token = getCookie(request, SESSION_COOKIE)
  if (!token) return null
  const tokenHash = await sha256(token)
  const now = Date.now()
  return env.DB.prepare(
    `SELECT users.id, users.email
     FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
  )
    .bind(tokenHash, now)
    .first<AuthUser>()
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function isLocalAuthBypass(env: Env): boolean {
  return env.LOCAL_AUTH_BYPASS === '1' && env.CF_PAGES_BRANCH === 'local'
}

async function createSession(request: Request, env: Env, email: string): Promise<Response> {
  const now = Date.now()
  await env.DB.prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING')
    .bind(crypto.randomUUID(), email, now)
    .run()
  const user = await env.DB.prepare('SELECT id, email FROM users WHERE email = ?')
    .bind(email)
    .first<AuthUser>()
  if (!user) throw new Error('Email did not resolve to an account.')

  const sessionToken = randomToken()
  const sessionHash = await sha256(sessionToken)
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run()
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(sessionHash, user.id, now + SESSION_TTL)
    .run()

  return jsonResponse(
    { user },
    200,
    { 'Set-Cookie': sessionCookie(sessionToken, request, SESSION_TTL / 1000) },
  )
}

async function requestLoginLink(request: Request, env: Env): Promise<Response> {
  if (!hasExpectedOrigin(request, env)) return errorResponse('Request origin is not allowed.', 403)
  const localAuthBypass = isLocalAuthBypass(env)
  const resendApiKey = env.RESEND_API_KEY
  const emailFrom = env.EMAIL_FROM

  const body = await readJson(request, 4096)
  if (body instanceof Response) return body
  if (!isRecord(body) || typeof body.email !== 'string') {
    return errorResponse('Enter a valid email address.', 400)
  }

  const email = body.email.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return errorResponse('Enter a valid email address.', 400)
  }

  if (localAuthBypass) return createSession(request, env, email)
  if (!resendApiKey || !emailFrom) {
    return errorResponse('Sign-in email is not configured. Set RESEND_API_KEY and EMAIL_FROM.', 503)
  }

  const now = Date.now()
  await env.DB.prepare('DELETE FROM login_requests WHERE created_at < ?').bind(now - 24 * 60 * 60 * 1000).run()
  const latestRequest = await env.DB.prepare(
    'SELECT MAX(created_at) AS latest FROM login_requests WHERE email = ?',
  )
    .bind(email)
    .first<{ latest: number | null }>()

  if (latestRequest?.latest !== null && latestRequest?.latest !== undefined) {
    const retryAfter = Math.ceil((latestRequest.latest + LOGIN_RESEND_COOLDOWN - now) / 1000)
    if (retryAfter > 0) {
      return errorResponse(
        'Please wait before requesting another sign-in link.',
        429,
        { 'Retry-After': String(retryAfter) },
      )
    }
  }

  const count = await env.DB.prepare(
    'SELECT COUNT(*) AS count, MIN(created_at) AS oldest FROM login_requests WHERE email = ? AND created_at > ?',
  )
    .bind(email, now - LOGIN_RATE_WINDOW)
    .first<{ count: number; oldest: number | null }>()

  if ((count?.count ?? 0) >= LOGIN_RATE_LIMIT) {
    const retryAfter = count?.oldest == null
      ? Math.ceil(LOGIN_RATE_WINDOW / 1000)
      : Math.ceil((count.oldest + LOGIN_RATE_WINDOW - now) / 1000)
    return errorResponse(
      'Too many sign-in links requested. Try again in a few minutes.',
      429,
      { 'Retry-After': String(retryAfter) },
    )
  }
  await env.DB.prepare('INSERT INTO login_requests (email, created_at) VALUES (?, ?)').bind(email, now).run()

  const token = randomToken()
  const tokenHash = await sha256(token)
  const code = randomLoginCode()
  const codeHash = await hashLoginCode(code, resendApiKey)
  await env.DB.prepare('DELETE FROM magic_links WHERE expires_at < ? OR used_at IS NOT NULL').bind(now).run()
  await env.DB.prepare(
    'INSERT INTO magic_links (token_hash, email, expires_at, used_at, code_hash, failed_attempts) VALUES (?, ?, ?, NULL, ?, 0)',
  )
    .bind(tokenHash, email, now + MAGIC_LINK_TTL, codeHash)
    .run()

  const link = new URL('/', appOrigin(request, env))
  link.searchParams.set('token', token)

  let emailResponse: Response
  try {
    emailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [email],
        subject: 'Your Coflog sign-in link or code',
        html: `
          <!doctype html>
          <html>
            <body style="margin:0;padding:24px 12px;background-color:#f6f7f3;font-family:Arial,Helvetica,sans-serif;color:#273026;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e5e7df;">
                      <tr>
                        <td style="padding:32px 28px;">
                          <p style="margin:0 0 8px;font-size:13px;font-weight:bold;letter-spacing:1px;">COFLOG</p>
                          <h1 style="margin:0 0 10px;font-size:24px;font-weight:600;">Sign in to Coflog</h1>
                          <p style="margin:0 0 26px;color:#626a60;font-size:15px;line-height:1.6;">Choose either option below to access your coffee journal.</p>

                          <p style="margin:0 0 8px;color:#626a60;font-size:12px;font-weight:bold;letter-spacing:.5px;">OPTION 1 · EMAIL LINK</p>
                          <p style="margin:0 0 16px;color:#626a60;font-size:14px;line-height:1.6;">Open Coflog in the browser where you want to use your journal.</p>
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                            <tr>
                              <td align="center" style="background-color:#171916;border-radius:4px;">
                                <a href="${escapeHtml(link.href)}" style="display:inline-block;padding:13px 22px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">Continue to Coflog</a>
                              </td>
                            </tr>
                          </table>

                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0;">
                            <tr>
                              <td style="border-top:1px solid #e5e7df;font-size:1px;line-height:1px;">&nbsp;</td>
                              <td width="44" align="center" style="color:#858b81;font-size:12px;font-weight:bold;">OR</td>
                              <td style="border-top:1px solid #e5e7df;font-size:1px;line-height:1px;">&nbsp;</td>
                            </tr>
                          </table>

                          <p style="margin:0 0 8px;color:#626a60;font-size:12px;font-weight:bold;letter-spacing:.5px;">OPTION 2 · SIGN-IN CODE</p>
                          <p style="margin:0 0 14px;color:#626a60;font-size:14px;line-height:1.6;">Prefer not to use the link? Enter this 6-digit code on the Coflog sign-in page.</p>
                          <p style="margin:0;padding:14px 16px;border:1px solid #e5e7df;background-color:#f8f9f6;color:#273026;font-family:monospace;font-size:26px;font-weight:bold;letter-spacing:8px;text-align:center;">${code}</p>

                          <p style="margin:20px 0 0;color:#626a60;font-size:13px;line-height:1.6;">Both options expire in 15 minutes.</p>
                          <p style="margin:22px 0 0;padding-top:16px;border-top:1px solid #e5e7df;color:#858b81;font-size:12px;line-height:1.6;">If you didn't request this email, you can safely ignore it.</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </body>
          </html>
        `,
        text: `Sign in to Coflog

Choose either option below to access your coffee journal.

OPTION 1 · EMAIL LINK
Open Coflog in the browser where you want to use your journal:
${link.href}

OR

OPTION 2 · SIGN-IN CODE
Prefer not to use the link? Enter this 6-digit code on the Coflog sign-in page:
${code}

Both options expire in 15 minutes.

If you didn't request this email, you can safely ignore it.`,
      }),
    })
  } catch (error) {
    console.error('Could not connect to the email provider.', error)
    await env.DB.prepare('DELETE FROM magic_links WHERE token_hash = ?').bind(tokenHash).run()
    return errorResponse('Could not send the sign-in email. Please try again.', 502)
  }

  if (!emailResponse.ok) {
    console.error('Email provider rejected a sign-in email.', emailResponse.status)
    await env.DB.prepare('DELETE FROM magic_links WHERE token_hash = ?').bind(tokenHash).run()
    return errorResponse('Could not send the sign-in email. Please try again.', 502)
  }

  await env.DB.prepare(
    'UPDATE magic_links SET used_at = ? WHERE email = ? AND token_hash != ? AND used_at IS NULL',
  )
    .bind(now, email, tokenHash)
    .run()

  return jsonResponse({
    message: 'Check your inbox. Use the link to sign in in the browser it opens, or enter the code here to sign in to this app.',
  })
}

async function verifyLoginLink(request: Request, env: Env): Promise<Response> {
  if (!hasExpectedOrigin(request, env)) return errorResponse('Request origin is not allowed.', 403)
  const body = await readJson(request, 4096)
  if (body instanceof Response) return body
  if (!isRecord(body) || typeof body.token !== 'string' || body.token.length > 128) {
    return errorResponse('This sign-in link is invalid or has expired.', 400)
  }

  const now = Date.now()
  const tokenHash = await sha256(body.token)
  const magicLink = await env.DB.prepare(
    'SELECT email FROM magic_links WHERE token_hash = ? AND expires_at > ? AND used_at IS NULL',
  )
    .bind(tokenHash, now)
    .first<{ email: string }>()
  if (!magicLink) return errorResponse('This sign-in link is invalid or has expired.', 400)

  const consumed = await env.DB.prepare(
    'UPDATE magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?',
  )
    .bind(now, tokenHash, now)
    .run()
  if (consumed.meta?.changes !== 1) return errorResponse('This sign-in link is invalid or has expired.', 400)

  return createSession(request, env, magicLink.email)
}

async function verifyLoginCode(request: Request, env: Env): Promise<Response> {
  if (!hasExpectedOrigin(request, env)) return errorResponse('Request origin is not allowed.', 403)
  const body = await readJson(request, 4096)
  if (body instanceof Response) return body
  if (
    !isRecord(body)
    || typeof body.email !== 'string'
    || typeof body.code !== 'string'
    || body.code.length !== LOGIN_CODE_LENGTH
    || !/^\d{6}$/.test(body.code)
  ) {
    return errorResponse('Enter the email address and 6-digit code from your sign-in email.', 400)
  }

  if (!env.RESEND_API_KEY) return errorResponse('Sign-in email is not configured.', 503)

  const email = body.email.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return errorResponse('Enter the email address and 6-digit code from your sign-in email.', 400)
  }

  const now = Date.now()
  const challenge = await env.DB.prepare(
    'SELECT token_hash, code_hash, failed_attempts FROM magic_links WHERE email = ? AND expires_at > ? AND used_at IS NULL ORDER BY expires_at DESC LIMIT 1',
  )
    .bind(email, now)
    .first<{ token_hash: string; code_hash: string | null; failed_attempts: number }>()

  if (!challenge || !challenge.code_hash || challenge.failed_attempts >= LOGIN_CODE_MAX_ATTEMPTS) {
    return errorResponse('This sign-in code is invalid or has expired.', 400)
  }

  const codeHash = await hashLoginCode(body.code, env.RESEND_API_KEY)
  if (codeHash !== challenge.code_hash) {
    await env.DB.prepare(
      `UPDATE magic_links
       SET failed_attempts = failed_attempts + 1,
           used_at = CASE WHEN failed_attempts + 1 >= ? THEN ? ELSE used_at END
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? AND failed_attempts < ?`,
    )
      .bind(LOGIN_CODE_MAX_ATTEMPTS, now, challenge.token_hash, now, LOGIN_CODE_MAX_ATTEMPTS)
      .run()
    return errorResponse('This sign-in code is invalid or has expired.', 400)
  }

  const consumed = await env.DB.prepare(
    'UPDATE magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? AND failed_attempts < ?',
  )
    .bind(now, challenge.token_hash, now, LOGIN_CODE_MAX_ATTEMPTS)
    .run()
  if (consumed.meta?.changes !== 1) return errorResponse('This sign-in code is invalid or has expired.', 400)

  return createSession(request, env, email)
}

async function journalEndpoint(request: Request, env: Env): Promise<Response> {
  const user = await getSession(request, env)
  if (!user) return errorResponse('Sign in to access your journal.', 401)

  if (request.method === 'GET') {
    const row = await env.DB.prepare('SELECT data_json, updated_at FROM journals WHERE user_id = ?')
      .bind(user.id)
      .first<{ data_json: string; updated_at: number }>()
    return jsonResponse({ data: row ? JSON.parse(row.data_json) as AppData : null, version: row?.updated_at ?? null })
  }

  if (request.method !== 'PUT') return errorResponse('Method not allowed.', 405)
  if (!hasExpectedOrigin(request, env)) return errorResponse('Request origin is not allowed.', 403)

  const body = await readJson(request, MAX_JOURNAL_BYTES)
  if (body instanceof Response) return body
  if (!isAppData(body)) return errorResponse('Journal data has an invalid shape.', 400)

  const createOnly = request.headers.get('If-None-Match') === '*'
  const match = request.headers.get('If-Match')
  if (!createOnly && (!match || !/^\d+$/.test(match) || !Number.isSafeInteger(Number(match)))) {
    return errorResponse('Export any unsaved changes from Settings, then reload this page before saving.', 428)
  }
  const previousVersion = match ? Number(match) : 0
  const version = Math.max(Date.now(), previousVersion + 1)
  const result = createOnly
    ? await env.DB.prepare(
      'INSERT INTO journals (user_id, data_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING',
    ).bind(user.id, JSON.stringify(body), version).run()
    : await env.DB.prepare(
      'UPDATE journals SET data_json = ?, updated_at = ? WHERE user_id = ? AND updated_at = ?',
    ).bind(JSON.stringify(body), version, user.id, previousVersion).run()
  if (!result.success || result.meta?.changes === undefined) throw new Error('Could not confirm journal save.')
  if (result.meta.changes === 0) return errorResponse('Your journal changed elsewhere. Your changes were not overwritten.', 412)
  if (result.meta.changes !== 1) throw new Error('Unexpected journal save result.')
  return jsonResponse({ savedAt: version, version })
}

async function deleteAccount(request: Request, env: Env): Promise<Response> {
  if (!hasExpectedOrigin(request, env)) return errorResponse('Request origin is not allowed.', 403)
  const user = await getSession(request, env)
  if (!user) return errorResponse('Sign in to access your account.', 401)

  const results = await env.DB.batch([
    env.DB.prepare('DELETE FROM magic_links WHERE email = ?').bind(user.email),
    env.DB.prepare('DELETE FROM login_requests WHERE email = ?').bind(user.email),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ])
  if (results.some((result) => !result.success)) {
    throw new Error('The database did not complete account deletion.')
  }

  return jsonResponse(
    { ok: true },
    200,
    { 'Set-Cookie': sessionCookie('', request, 0) },
  )
}

export async function onRequest({ request, env }: RequestContext): Promise<Response> {
  const { pathname } = new URL(request.url)

  try {
    if (pathname === '/api/auth/request-link' && request.method === 'POST') {
      return await requestLoginLink(request, env)
    }

    if (pathname === '/api/auth/verify' && request.method === 'POST') {
      return await verifyLoginLink(request, env)
    }

    if (pathname === '/api/auth/verify-code' && request.method === 'POST') {
      return await verifyLoginCode(request, env)
    }

    if (pathname === '/api/auth/me' && request.method === 'GET') {
      const user = await getSession(request, env)
      return user ? jsonResponse({ user }) : errorResponse('Sign in to continue.', 401)
    }

    if (pathname === '/api/auth/logout' && request.method === 'POST') {
      if (!hasExpectedOrigin(request, env)) return errorResponse('Request origin is not allowed.', 403)
      const token = getCookie(request, SESSION_COOKIE)
      if (token) {
        await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
      }
      return jsonResponse(
        { ok: true },
        200,
        { 'Set-Cookie': sessionCookie('', request, 0) },
      )
    }

    if (pathname === '/api/account') {
      if (request.method !== 'DELETE') return errorResponse('Method not allowed.', 405)
      return await deleteAccount(request, env)
    }

    if (pathname === '/api/journal') return await journalEndpoint(request, env)
    return errorResponse('Not found.', 404)
  } catch (error) {
    console.error('Coflog API request failed.', error)
    return errorResponse('The request could not be completed. Please try again.', 500)
  }
}
