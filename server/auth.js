import { constants, createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto'
import settings from '../config/auth.json' with { type: 'json' }

const cookieName = 'frostvale_session'
const stateCookieName = 'frostvale_oauth_state'
const encode = (value) => Buffer.from(value).toString('base64url')
const decodeJson = (value) => JSON.parse(Buffer.from(value, 'base64url').toString())

function secureEqual(a, b) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

function cookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const separator = part.indexOf('=')
    if (separator !== -1 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim()
  }
  return ''
}

function json(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(JSON.stringify(body))
}

function text(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  res.end(body)
}

function cookieHeader(name, value, maxAge, secure) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
}

function validateProviderUrl(value, label) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw new Error(`${label} must be an HTTPS URL without credentials, query, or fragment`)
  return url
}

function readEnv(env, suffix) {
  return env[`IAM_${suffix}`] || env[`AUTHENTIK_${suffix}`] || ''
}

function entitlementName(value) {
  if (typeof value === 'string') return value.normalize('NFC').trim()
  if (value && typeof value.name === 'string') return value.name.normalize('NFC').trim()
  return ''
}

function readEntitlements(...sources) {
  const names = []
  for (const source of sources) {
    for (const key of ['entitlements', 'roles']) {
      const value = source?.[key]
      if (!Array.isArray(value)) continue
      for (const entry of value) {
        const name = entitlementName(entry)
        if (name && !names.includes(name)) names.push(name)
      }
    }
  }
  return names
}

function readConfiguration(env) {
  const names = ['IAM_ISSUER', 'IAM_CLIENT_ID', 'IAM_CLIENT_SECRET', 'IAM_REDIRECT_URI']
  const issuer = readEnv(env, 'ISSUER')
  const clientId = readEnv(env, 'CLIENT_ID')
  const clientSecret = readEnv(env, 'CLIENT_SECRET')
  const redirectUri = readEnv(env, 'REDIRECT_URI')
  const configured = [issuer, clientId, clientSecret, redirectUri].filter(Boolean)
  if (!configured.length) return null
  if (configured.length !== names.length)
    throw new Error(`IAM requires all environment variables: ${names.join(', ')}`)

  const issuerUrl = validateProviderUrl(issuer, 'IAM_ISSUER')
  issuerUrl.pathname = issuerUrl.pathname.replace(/\/+$/, '') + '/'
  const redirect = new URL(redirectUri)
  if (
    !['http:', 'https:'].includes(redirect.protocol) ||
    redirect.username ||
    redirect.password ||
    redirect.search ||
    redirect.hash ||
    redirect.pathname !== '/auth/callback'
  )
    throw new Error('IAM_REDIRECT_URI must be an HTTP(S) URL ending in /auth/callback')
  if (!clientId.trim() || !clientSecret) throw new Error('IAM client ID and secret must not be empty')
  return {
    issuer: issuerUrl.href,
    clientId,
    clientSecret,
    redirectUri: redirect.href,
    secureCookies: redirect.protocol === 'https:',
  }
}

export function createAuth(env = process.env, fetcher = fetch) {
  const config = readConfiguration(env)
  const sessions = new Map()
  const states = new Map()
  let providerMetadata

  async function provider() {
    if (providerMetadata) return providerMetadata
    const response = await fetcher(new URL('.well-known/openid-configuration', config.issuer), {
      redirect: 'error',
      signal: AbortSignal.timeout(settings.requestTimeoutMs),
    })
    if (!response.ok) throw new Error(`Authentik discovery returned HTTP ${response.status}`)
    const metadata = await response.json()
    if (metadata.issuer !== config.issuer)
      throw new Error('Authentik discovery issuer does not match AUTHENTIK_ISSUER')
    for (const field of ['authorization_endpoint', 'token_endpoint', 'userinfo_endpoint', 'jwks_uri']) {
      const endpoint = new URL(metadata[field])
      if (endpoint.protocol !== 'https:') throw new Error(`Authentik ${field} must use HTTPS`)
    }
    providerMetadata = metadata
    return metadata
  }

  function requestHost(req) {
    return String(req.headers.host || '')
      .trim()
      .toLowerCase()
  }

  function canonicalHref(req, path) {
    if (!config) return null
    const expected = new URL(config.redirectUri)
    const host = requestHost(req)
    if (!host || host === expected.host.toLowerCase()) return null
    return expected.origin + path
  }

  function sessionToken(req) {
    const token = cookie(req, cookieName)
    const session = sessions.get(token)
    if (!session || session.expiresAt <= Date.now()) {
      if (token) sessions.delete(token)
      return null
    }
    return token
  }

  async function verifyIdentity(idToken, accessToken, nonce, metadata) {
    const parts = idToken.split('.')
    if (parts.length !== 3) throw new Error('Authentik returned an invalid ID token')
    const header = decodeJson(parts[0])
    const claims = decodeJson(parts[1])
    if (!['RS256', 'PS256', 'ES256'].includes(header.alg) || typeof header.kid !== 'string')
      throw new Error('Authentik returned an unsupported ID token signature')

    const fetchKeys = async () => {
      const response = await fetcher(metadata.jwks_uri, {
        redirect: 'error',
        signal: AbortSignal.timeout(settings.requestTimeoutMs),
      })
      if (!response.ok) throw new Error(`Authentik JWKS returned HTTP ${response.status}`)
      const result = await response.json()
      if (!Array.isArray(result.keys)) throw new Error('Authentik JWKS response is invalid')
      return result.keys
    }
    const usableKey = (key) =>
      key.kid === header.kid &&
      (!key.alg || key.alg === header.alg) &&
      (!key.use || key.use === 'sig') &&
      (!key.key_ops || key.key_ops.includes('verify'))
    let keys = await fetchKeys()
    let jwk = keys.find(usableKey)
    if (!jwk) {
      keys = await fetchKeys()
      jwk = keys.find(usableKey)
    }
    if (!jwk) throw new Error('Authentik signing key was not found')

    const key = createPublicKey({ key: jwk, format: 'jwk' })
    const message = `${parts[0]}.${parts[1]}`
    const signature = Buffer.from(parts[2], 'base64url')
    const validSignature =
      header.alg === 'RS256'
        ? verify('RSA-SHA256', Buffer.from(message), key, signature)
        : header.alg === 'PS256'
          ? verify(
              'sha256',
              Buffer.from(message),
              { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 },
              signature,
            )
          : verify('sha256', Buffer.from(message), { key, dsaEncoding: 'ieee-p1363' }, signature)
    if (!validSignature) throw new Error('Authentik ID token signature is invalid')

    const now = Math.floor(Date.now() / 1000)
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (
      claims.iss !== config.issuer ||
      !audiences.includes(config.clientId) ||
      (audiences.length > 1 && claims.azp !== config.clientId) ||
      (claims.azp && claims.azp !== config.clientId) ||
      !Number.isFinite(claims.exp) ||
      claims.exp <= now ||
      !Number.isFinite(claims.iat) ||
      claims.iat > now + 60 ||
      (Number.isFinite(claims.nbf) && claims.nbf > now + 60) ||
      typeof claims.sub !== 'string' ||
      !claims.sub ||
      typeof claims.nonce !== 'string' ||
      !secureEqual(claims.nonce, nonce)
    )
      throw new Error('Authentik ID token claims are invalid')

    const response = await fetcher(metadata.userinfo_endpoint, {
      redirect: 'error',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(settings.requestTimeoutMs),
    })
    if (!response.ok) throw new Error(`Authentik userinfo returned HTTP ${response.status}`)
    const user = await response.json()
    if (user.sub !== claims.sub) throw new Error('Authentik userinfo subject does not match')
    const username =
      typeof user.preferred_username === 'string' ? user.preferred_username.normalize('NFC').trim() : ''
    if (!/^[\p{L}\p{N} _'’\-]{1,18}$/u.test(username)) return null
    return { username, entitlements: readEntitlements(user, claims) }
  }

  async function login(req, res) {
    const metadata = await provider()
    const state = randomBytes(32).toString('base64url')
    const nonce = randomBytes(32).toString('base64url')
    const verifier = randomBytes(32).toString('base64url')
    const now = Date.now()
    for (const [key, flow] of states) if (flow.expiresAt <= now) states.delete(key)
    states.set(state, { nonce, verifier, expiresAt: now + settings.stateSeconds * 1000 })
    const url = new URL(metadata.authorization_endpoint)
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid profile email entitlements',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString()
    res.writeHead(302, {
      Location: url.href,
      'Cache-Control': 'no-store',
      'Set-Cookie': cookieHeader(stateCookieName, state, settings.stateSeconds, config.secureCookies),
    })
    res.end()
  }

  async function callback(req, res, url) {
    const state = url.searchParams.get('state') ?? ''
    const browserState = cookie(req, stateCookieName)
    const flow = states.get(state)
    states.delete(state)
    const reason = !flow
      ? 'unknown state'
      : flow.expiresAt <= Date.now()
        ? 'expired state'
        : !browserState
          ? 'missing state cookie'
          : !secureEqual(state, browserState)
            ? 'state cookie mismatch'
            : url.searchParams.has('error')
              ? 'provider error'
              : !url.searchParams.get('code')
                ? 'missing code'
                : ''
    if (reason) {
      console.error('IAM callback rejected:', reason)
      return text(res, 400, 'Connexion Authentik invalide ou expirée.', {
        'Set-Cookie': cookieHeader(stateCookieName, '', 0, config.secureCookies),
      })
    }

    const metadata = await provider()
    const basic = Buffer.from(
      `${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`,
    ).toString('base64')
    const response = await fetcher(metadata.token_endpoint, {
      redirect: 'error',
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: url.searchParams.get('code'),
        redirect_uri: config.redirectUri,
        code_verifier: flow.verifier,
      }),
      signal: AbortSignal.timeout(settings.requestTimeoutMs),
    })
    if (!response.ok) throw new Error(`Authentik token endpoint returned HTTP ${response.status}`)
    const tokens = await response.json()
    if (typeof tokens.id_token !== 'string' || typeof tokens.access_token !== 'string')
      throw new Error('Authentik token response is missing required tokens')
    const identity = await verifyIdentity(tokens.id_token, tokens.access_token, flow.nonce, metadata)
    const username = identity?.username ?? null
    const entitlements = identity?.entitlements ?? []
    console.log(
      new Date().toISOString(),
      '[serveur]',
      `Authentification réussie : ${username || 'identité sans nom de joueur'}.`,
    )

    const token = randomBytes(32).toString('base64url')
    for (const [sessionToken, session] of sessions)
      if (session.expiresAt <= Date.now()) sessions.delete(sessionToken)
    sessions.set(token, {
      expiresAt: Date.now() + settings.sessionSeconds * 1000,
      username,
      entitlements,
    })
    res.writeHead(302, {
      Location: '/',
      'Cache-Control': 'no-store',
      'Set-Cookie': [
        cookieHeader(cookieName, token, settings.sessionSeconds, config.secureCookies),
        cookieHeader(stateCookieName, '', 0, config.secureCookies),
      ],
    })
    res.end()
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/auth/session' && req.method === 'GET') {
      const token = config && sessionToken(req)
      json(res, 200, {
        enabled: !!config,
        authenticated: !!token,
        username: token ? sessions.get(token).username : null,
      })
      return true
    }
    if (!config || !url.pathname.startsWith('/auth/')) return false

    if (url.pathname === '/auth/login' && req.method === 'GET') {
      const canonical = canonicalHref(req, '/auth/login')
      if (canonical) {
        res.writeHead(302, { Location: canonical, 'Cache-Control': 'no-store' })
        res.end()
        return true
      }
      try {
        await login(req, res)
      } catch (error) {
        console.error('Authentik login failed:', error)
        text(res, 502, 'Authentik est momentanément indisponible. Réessayez plus tard.')
      }
      return true
    }
    if (url.pathname === '/auth/callback' && req.method === 'GET') {
      try {
        await callback(req, res, url)
      } catch (error) {
        console.error('Authentik callback failed:', error)
        text(res, 502, 'La connexion Authentik a échoué. Réessayez.')
      }
      return true
    }
    if (url.pathname === '/auth/logout' && req.method === 'POST') {
      let validOrigin = false
      try {
        const origin = new URL(req.headers.origin)
        validOrigin = origin.origin === `${new URL(config.redirectUri).protocol}//${req.headers.host}`
      } catch {}
      if (!validOrigin) return text(res, 403, 'Origine invalide.')
      const token = sessionToken(req)
      if (token) {
        const username = sessions.get(token).username
        console.log(
          new Date().toISOString(),
          '[serveur]',
          `Déconnexion IAM : ${username || 'identité sans nom de joueur'}.`,
        )
        sessions.delete(token)
      }
      res.writeHead(204, {
        'Cache-Control': 'no-store',
        'Set-Cookie': cookieHeader(cookieName, '', 0, config.secureCookies),
      })
      res.end()
      return true
    }
    return false
  }

  return {
    enabled: !!config,
    handle,
    canonicalHref,
    sessionToken,
    username(token) {
      if (!token) return null
      const session = sessions.get(token)
      if (!session || session.expiresAt <= Date.now()) {
        sessions.delete(token)
        return null
      }
      return typeof session.username === 'string' ? session.username : null
    },
    entitlements(token) {
      if (!token) return []
      const session = sessions.get(token)
      if (!session || session.expiresAt <= Date.now()) {
        sessions.delete(token)
        return []
      }
      return Array.isArray(session.entitlements) ? session.entitlements : []
    },
    validSession(token) {
      if (!token) return !config
      const session = sessions.get(token)
      if (!session || session.expiresAt <= Date.now()) {
        sessions.delete(token)
        return !config
      }
      return true
    },
  }
}
