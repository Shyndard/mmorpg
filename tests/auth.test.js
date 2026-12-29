import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { WebSocket } from 'ws'
import { createAuth } from '../server/auth.js'

const issuer = 'https://auth.example/application/o/frostvale/'
const env = {
  AUTHENTIK_ISSUER: issuer,
  AUTHENTIK_CLIENT_ID: 'frostvale-client',
  AUTHENTIK_CLIENT_SECRET: 'private-secret',
  AUTHENTIK_REDIRECT_URI: 'http://192.168.1.2:3000/auth/callback',
}
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256' }
const metadata = {
  issuer,
  authorization_endpoint: 'https://auth.example/authorize',
  token_endpoint: 'https://auth.example/token',
  userinfo_endpoint: 'https://auth.example/userinfo',
  jwks_uri: 'https://auth.example/jwks',
}
const reply = (status, value) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => value,
})
function response() {
  return {
    writeHead(status, headers = {}) {
      this.status = status
      this.headers = headers
    },
    end(body = '') {
      this.body = body
    },
  }
}
async function request(auth, method, url, headers = {}) {
  const res = response()
  assert.equal(await auth.handle({ method, url, headers }, res), true)
  return res
}
function idToken(nonce) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key' })).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({
      iss: issuer,
      aud: env.AUTHENTIK_CLIENT_ID,
      sub: 'player-1',
      nonce,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60,
    }),
  ).toString('base64url')
  const content = `${header}.${payload}`
  return `${content}.${sign('RSA-SHA256', Buffer.from(content), privateKey).toString('base64url')}`
}

test('Unauthenticated development mode stays available and reports disabled auth', async () => {
  const auth = createAuth({})
  const res = await request(auth, 'GET', '/auth/session')
  assert.deepEqual(JSON.parse(res.body), {
    enabled: false,
    authenticated: false,
    username: null,
  })
  assert.equal(auth.validSession(null), true)
  assert.equal(auth.username(null), null)
  assert.deepEqual(auth.entitlements(null), [])
})

test('Production refuses to start without HTTPS Authentik', async () => {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      FROSTVALE_PRODUCTION: '1',
      FROSTVALE_SAVE: '0',
      IAM_ISSUER: '',
      IAM_CLIENT_ID: '',
      IAM_CLIENT_SECRET: '',
      IAM_REDIRECT_URI: '',
      AUTHENTIK_ISSUER: '',
      AUTHENTIK_CLIENT_ID: '',
      AUTHENTIK_CLIENT_SECRET: '',
      AUTHENTIK_REDIRECT_URI: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const code = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      child.kill()
      reject(Error('Production server stayed up without Authentik'))
    }, 5000)
    child.once('error', reject)
    child.once('exit', (status) => {
      clearTimeout(timeout)
      resolve(status)
    })
  })
  assert.notEqual(code, 0)
})

test('Production refuses an HTTP Authentik redirect', async () => {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      ...env,
      PORT: '0',
      HOST: '127.0.0.1',
      FROSTVALE_PRODUCTION: '1',
      FROSTVALE_SAVE: '0',
      IAM_ISSUER: '',
      IAM_CLIENT_ID: '',
      IAM_CLIENT_SECRET: '',
      IAM_REDIRECT_URI: '',
      AUTHENTIK_REDIRECT_URI: 'http://192.168.1.2:3000/auth/callback',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const code = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      child.kill()
      reject(Error('Production server stayed up with an HTTP redirect'))
    }, 5000)
    child.once('error', reject)
    child.once('exit', (status) => {
      clearTimeout(timeout)
      resolve(status)
    })
  })
  assert.notEqual(code, 0)
})

test('IAM configuration must be complete', () => {
  assert.throws(() => createAuth({ IAM_ISSUER: issuer }), /requires all environment variables/)
  assert.throws(
    () => createAuth({ AUTHENTIK_ISSUER: env.AUTHENTIK_ISSUER }),
    /requires all environment variables/,
  )
})

test('IAM environment variables enable authentication', () => {
  const auth = createAuth({
    IAM_ISSUER: issuer,
    IAM_CLIENT_ID: 'frostvale-client',
    IAM_CLIENT_SECRET: 'private-secret',
    IAM_REDIRECT_URI: env.AUTHENTIK_REDIRECT_URI,
  })
  assert.equal(auth.enabled, true)
})

test('WebSocket connections require an Authentik session when enabled', async (t) => {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      ...env,
      PORT: '0',
      HOST: '127.0.0.1',
      FROSTVALE_DEV: '0',
      FROSTVALE_SAVE_DIR: mkdtempSync(join(tmpdir(), 'frostvale-save-')),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Server did not start')), 5000)
    let output = ''
    child.stdout.on('data', (data) => {
      output += data.toString()
      const match = output.match(/http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/)
      if (match) {
        clearTimeout(timeout)
        resolve(match[1])
      }
    })
    child.once('error', reject)
    child.once('exit', (code) => reject(Error(`Server exited before starting (${code})`)))
  })
  const socket = new WebSocket(`ws://127.0.0.1:${port}`)
  const status = await new Promise((resolve, reject) => {
    socket.once('unexpected-response', (_request, response) => {
      response.resume()
      resolve(response.statusCode)
    })
    socket.once('open', () => resolve(101))
    socket.once('error', reject)
  })
  assert.equal(status, 401)
  const character = await fetch(`http://127.0.0.1:${port}/character`)
  assert.equal(character.status, 401)
  const home = await fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' })
  assert.equal(home.status, 302)
  assert.equal(home.headers.get('location'), 'http://192.168.1.2:3000/auth/login')
  const page = await fetch(`http://127.0.0.1:${port}/client/index.html`, { redirect: 'manual' })
  assert.equal(page.status, 302)
  assert.equal(page.headers.get('location'), 'http://192.168.1.2:3000/auth/login')
  const localLogin = await fetch(`http://127.0.0.1:${port}/auth/login`, { redirect: 'manual' })
  assert.equal(localLogin.status, 302)
  assert.equal(localLogin.headers.get('location'), 'http://192.168.1.2:3000/auth/login')
  assert.equal((await fetch(`http://127.0.0.1:${port}/healthz`)).status, 200)
})

test('OIDC login verifies state, PKCE, ID-token signature, nonce, and userinfo', async () => {
  let nonce
  const auth = createAuth(env, async (input, options = {}) => {
    const url = new URL(input)
    if (url.pathname.endsWith('.well-known/openid-configuration')) return reply(200, metadata)
    if (url.pathname === '/jwks') return reply(200, { keys: [jwk] })
    if (url.pathname === '/token') {
      const body = new URLSearchParams(options.body)
      assert.equal(
        createHash('sha256').update(body.get('code_verifier')).digest('base64url'),
        authUrl.searchParams.get('code_challenge'),
      )
      return reply(200, { id_token: idToken(nonce), access_token: 'access-token' })
    }
    if (url.pathname === '/userinfo') {
      assert.equal(options.headers.Authorization, 'Bearer access-token')
      return reply(200, {
        sub: 'player-1',
        preferred_username: 'Authentik Hero',
        entitlements: ['game-master'],
      })
    }
    throw Error(`Unexpected Authentik request: ${url}`)
  })

  const mismatched = await request(auth, 'GET', '/auth/login', { host: 'localhost:3000' })
  assert.equal(mismatched.status, 302)
  assert.equal(mismatched.headers.Location, 'http://192.168.1.2:3000/auth/login')
  const login = await request(auth, 'GET', '/auth/login', { host: '192.168.1.2:3000' })
  const authUrl = new URL(login.headers.Location)
  nonce = authUrl.searchParams.get('nonce')
  assert.equal(authUrl.searchParams.get('response_type'), 'code')
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(authUrl.searchParams.get('redirect_uri'), env.AUTHENTIK_REDIRECT_URI)
  assert.equal(authUrl.searchParams.get('scope'), 'openid profile email entitlements')

  const state = authUrl.searchParams.get('state')
  const stateCookie = login.headers['Set-Cookie'].split(';')[0]
  const invalid = await request(auth, 'GET', '/auth/callback?code=ok&state=invalid')
  assert.equal(invalid.status, 400)

  const callback = await request(auth, 'GET', `/auth/callback?code=ok&state=${state}`, {
    cookie: stateCookie,
  })
  assert.equal(callback.status, 302)
  assert.equal(callback.headers.Location, '/')
  const replay = await request(auth, 'GET', `/auth/callback?code=ok&state=${state}`, { cookie: stateCookie })
  assert.equal(replay.status, 400)
  const sessionCookie = callback.headers['Set-Cookie'][0].split(';')[0]
  const session = await request(auth, 'GET', '/auth/session', { cookie: sessionCookie })
  assert.deepEqual(JSON.parse(session.body), {
    enabled: true,
    authenticated: true,
    username: 'Authentik Hero',
  })
  assert.equal(auth.validSession(sessionCookie.split('=')[1]), true)
  assert.equal(auth.username(sessionCookie.split('=')[1]), 'Authentik Hero')
  assert.deepEqual(auth.entitlements(sessionCookie.split('=')[1]), ['game-master'])
  assert.equal(auth.validSession(null), false)
  const token = sessionCookie.split('=')[1]
  assert.equal(
    auth.account(token),
    'oidc-' +
      createHash('sha256')
        .update(JSON.stringify([issuer, 'player-1']))
        .digest('hex'),
  )
  assert(!createAuth(env).validSession(token))
  assert(!auth.validSession('invalid'))
  const logout = await request(auth, 'POST', '/auth/logout', {
    cookie: sessionCookie,
    host: '192.168.1.2:3000',
    origin: 'http://192.168.1.2:3000',
  })
  assert.equal(logout.status, 204)
  assert.equal(auth.validSession(sessionCookie.split('=')[1]), false)
  assert.equal(auth.username(sessionCookie.split('=')[1]), null)
  assert.deepEqual(auth.entitlements(sessionCookie.split('=')[1]), [])
})

test('Expired sessions and OAuth states fail closed', async () => {
  let nonce
  const auth = createAuth(env, async (input) => {
    const path = new URL(input).pathname
    if (path.endsWith('.well-known/openid-configuration')) return reply(200, metadata)
    if (path === '/jwks') return reply(200, { keys: [jwk] })
    if (path === '/token') return reply(200, { id_token: idToken(nonce), access_token: 'access-token' })
    if (path === '/userinfo') return reply(200, { sub: 'player-1', preferred_username: 'Hero' })
    throw Error()
  })
  async function begin() {
    const login = await request(auth, 'GET', '/auth/login')
    const url = new URL(login.headers.Location)
    nonce = url.searchParams.get('nonce')
    return () =>
      request(auth, 'GET', '/auth/callback?code=ok&state=' + url.searchParams.get('state'), {
        cookie: login.headers['Set-Cookie'].split(';')[0],
      })
  }
  const callback = await (await begin())()
  const token = callback.headers['Set-Cookie'][0].split(';')[0].split('=')[1]
  assert(auth.validSession(token))
  const pending = await begin()
  auth.sweep(Number.MAX_SAFE_INTEGER)
  assert(!auth.validSession(token))
  assert.equal(auth.account(token), null)
  assert.equal((await pending()).status, 400)
})
