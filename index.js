/** A small client for the SOSfinder API. No dependencies; Node 18 or later. */

export const VERSION = '0.1.0'
export const DEFAULT_BASE_URL = 'https://api.sosfinder.com'

/** Base class for every error this package throws. */
export class SOSfinderError extends Error {
  constructor(message, status = null, body = null) {
    super(message)
    this.name = new.target.name
    this.status = status
    this.body = body
  }
}
/** The API key is missing, unknown or revoked. */
export class AuthenticationError extends SOSfinderError {}
/** The API answered 402: usually no credits left, or a key it won't accept. */
export class PaymentRequiredError extends SOSfinderError {}
/** Too many requests at once, and retrying didn't help. Slow down. */
export class RateLimitError extends SOSfinderError {}
/** A parameter is missing or wrong, or the state isn't supported. */
export class InvalidRequestError extends SOSfinderError {}
/** The API failed or couldn't be reached. */
export class APIError extends SOSfinderError {}

// Failures where the request can't have arrived, so repeating it is safe.
const NEVER_ARRIVED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'])

export class SOSfinder {
  #apiKey
  #baseUrl
  #timeout
  #maxRetries
  #fetch
  #sleep

  constructor(options = {}) {
    const env = globalThis.process?.env ?? {}
    this.#apiKey = options.apiKey ?? env.SOS_API_KEY
    this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.#timeout = options.timeout ?? 120_000
    this.#maxRetries = Math.max(0, options.maxRetries ?? 2)
    this.#fetch = options.fetch ?? globalThis.fetch
    this.#sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  }

  search(state, businessName, { by } = {}) {
    return this.#request('GET', '/search', { params: { state, business_name: businessName, by } })
  }

  searchUcc(state, value, { by, debtorType, includeLapsed, limit } = {}) {
    return this.#request('GET', '/ucc/search', {
      params: { state, value, by, debtor_type: debtorType, include_lapsed: includeLapsed, limit },
    })
  }

  screenSanctions(name, options = {}) {
    return this.#request('POST', '/sanctions/screen', { body: { name, ...options } })
  }

  verifyBusiness(name, state, { address, people } = {}) {
    return this.#request('POST', '/kyb/verify', { body: { name, state, address, people } })
  }

  usage() {
    return this.#request('GET', '/usage')
  }

  uccStates() {
    return this.#request('GET', '/ucc/states', { auth: false })
  }

  sanctionsLists() {
    return this.#request('GET', '/sanctions/lists', { auth: false })
  }

  async #request(method, path, { params, body, auth = true } = {}) {
    const headers = { accept: 'application/json', 'user-agent': `sosfinder-node/${VERSION}` }
    if (auth) {
      if (!this.#apiKey) {
        throw new AuthenticationError(
          'No API key. Set SOS_API_KEY or pass apiKey. Get one at https://www.sosfinder.com/signup',
        )
      }
      headers['x-api-key'] = this.#apiKey
    }
    if (body) headers['content-type'] = 'application/json'
    const given = Object.entries(params ?? {}).filter(([, value]) => value != null)
    const query = given.length ? `?${new URLSearchParams(given)}` : ''

    for (let attempt = 0; ; attempt++) {
      let error
      let retry
      try {
        const res = await this.#fetch(this.#baseUrl + path + query, {
          method,
          headers,
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(this.#timeout),
        })
        const data = await res.json().catch(() => null)
        if (res.ok) return read(res, data)
        error = httpError(res.status, data)
        retry = res.status >= 500 || error instanceof RateLimitError
      } catch (cause) {
        if (cause instanceof SOSfinderError) throw cause
        error = new APIError(`Couldn't reach SOSfinder: ${cause.cause?.message ?? cause.message}`)
        error.cause = cause
        // A timeout may mean the lookup ran and was charged: don't repeat it.
        retry = NEVER_ARRIVED.has(cause.cause?.code)
      }
      if (!retry || attempt >= this.#maxRetries) throw error
      await this.#sleep(1500 * 2 ** attempt + Math.random() * 500)
    }
  }
}

function read(res, data) {
  if (!data || typeof data !== 'object') {
    throw new APIError("SOSfinder sent an answer that isn't JSON", res.status)
  }
  // Input mistakes such as an unsupported state answer 200 with ErrorMessage.
  if (data.ErrorMessage) throw new InvalidRequestError(data.ErrorMessage, res.status, data)
  // Not enumerable, so logging or storing the result gives only the API's answer.
  return Object.defineProperty(data, 'creditInfo', {
    value: {
      charged: number(res.headers.get('x-credits-charged')),
      remaining: number(res.headers.get('x-credits-remaining')),
    },
  })
}

function httpError(status, body) {
  const text = message(body) ?? `SOSfinder answered HTTP ${status}`
  if (status === 401) return new AuthenticationError(text, status, body)
  if (status === 429 || (status === 402 && /rate limit/i.test(text))) {
    return new RateLimitError(text, status, body)
  }
  if (status === 402) return new PaymentRequiredError(text, status, body)
  if (status < 500) return new InvalidRequestError(text, status, body)
  return new APIError(text, status, body)
}

function message(body) {
  if (typeof body?.error === 'string') return body.error
  if (typeof body?.ErrorMessage === 'string') return body.ErrorMessage
  if (Array.isArray(body?.detail)) {
    return body.detail.map((d) => `${(d.loc ?? []).slice(1).join('.')}: ${d.msg}`).join('; ')
  }
  return null
}

function number(value) {
  return value == null || Number.isNaN(Number(value)) ? null : Number(value)
}
