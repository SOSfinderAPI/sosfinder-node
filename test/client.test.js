// Runs the client against a fake fetch, so no key or credits are needed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  APIError,
  AuthenticationError,
  InvalidRequestError,
  PaymentRequiredError,
  RateLimitError,
  SOSfinder,
} from '../index.js'

function fake(...replies) {
  const calls = []
  const sleeps = []
  const client = new SOSfinder({
    apiKey: 'test-key',
    sleep: async (ms) => sleeps.push(ms),
    fetch: async (url, init) => {
      calls.push({ url: String(url), ...init })
      const reply = replies.shift()
      if (reply instanceof Error) throw reply
      const [body, status = 200, headers = {}] = reply
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers })
    },
  })
  return { client, calls, sleeps }
}

test('search sends the key and reads the credit headers', async () => {
  const { client, calls } = fake([
    { success: true, bestMatch: { name: 'ACME & CO' } },
    200,
    { 'x-credits-charged': '1', 'x-credits-remaining': '49' },
  ])
  const result = await client.search('CO', 'Acme & Co')
  assert.equal(calls[0].url, 'https://api.sosfinder.com/search?state=CO&business_name=Acme+%26+Co')
  assert.equal(calls[0].headers['x-api-key'], 'test-key')
  assert.equal(result.bestMatch.name, 'ACME & CO')
  assert.deepEqual(result.creditInfo, { charged: 1, remaining: 49 })
  assert.ok(!JSON.stringify(result).includes('creditInfo'))
})

test('UCC options become query parameters', async () => {
  const { client, calls } = fake([{ success: true, results: [] }])
  await client.searchUcc('CO', 'Acme', { by: 'securedParty', includeLapsed: true, limit: 5 })
  assert.equal(
    new URL(calls[0].url).search,
    '?state=CO&value=Acme&by=securedParty&include_lapsed=true&limit=5',
  )
})

test('POST bodies leave out what was not given', async () => {
  const { client, calls } = fake([{ success: true }], [{ success: true }])
  await client.screenSanctions('Acme', { lists: ['ofac'], minScore: 0.9 })
  await client.verifyBusiness('Acme', 'CO', { people: ['Jane Doe'] })
  assert.deepEqual(JSON.parse(calls[0].body), { name: 'Acme', lists: ['ofac'], minScore: 0.9 })
  assert.deepEqual(JSON.parse(calls[1].body), { name: 'Acme', state: 'CO', people: ['Jane Doe'] })
})

test('usage keeps the credits object the API sends', async () => {
  const { client } = fake([{ success: true, credits: { remaining: 7 } }])
  assert.equal((await client.usage()).credits.remaining, 7)
})

test('free calls send no key', async () => {
  const { client, calls } = fake([{ count: 0, states: [] }])
  await client.uccStates()
  assert.ok(!('x-api-key' in calls[0].headers))
})

test('a missing key fails before any request', async () => {
  const saved = process.env.SOS_API_KEY
  delete process.env.SOS_API_KEY
  try {
    await assert.rejects(new SOSfinder().search('CO', 'Acme'), AuthenticationError)
  } finally {
    if (saved !== undefined) process.env.SOS_API_KEY = saved
  }
})

for (const [status, body, expected] of [
  [401, { error: 'Missing API key in the header' }, AuthenticationError],
  [402, { error: 'No credits remaining' }, PaymentRequiredError],
  [400, { success: false, error: 'minScore is wrong' }, InvalidRequestError],
  [422, { detail: [{ loc: ['query', 'state'], msg: 'Field required' }] }, InvalidRequestError],
  [200, { ErrorMessage: "Unsupported state: 'ZZ'" }, InvalidRequestError],
  [200, '<html>', APIError],
]) {
  test(`HTTP ${status} ${JSON.stringify(body)} throws ${expected.name}, once`, async () => {
    const { client, calls } = fake([body, status])
    await assert.rejects(client.search('CO', 'Acme'), expected)
    assert.equal(calls.length, 1)
  })
}

test('retries rate limits and server errors', async () => {
  const { client, sleeps } = fake(
    [{ error: 'Rate limit exceeded' }, 402],
    [{ error: 'Unavailable' }, 503],
    [{ success: true }],
  )
  assert.equal((await client.search('CO', 'Acme')).success, true)
  assert.equal(sleeps.length, 2)
})

test('gives up after maxRetries', async () => {
  const limited = [{ error: 'Rate limit exceeded' }, 402]
  const { client, calls } = fake(limited, limited, limited)
  await assert.rejects(client.search('CO', 'Acme'), RateLimitError)
  assert.equal(calls.length, 3)
})

test('does not repeat a request that timed out', async () => {
  const { client, calls } = fake(new DOMException('timed out', 'TimeoutError'))
  await assert.rejects(client.verifyBusiness('Acme', 'CO'), APIError)
  assert.equal(calls.length, 1)
})
