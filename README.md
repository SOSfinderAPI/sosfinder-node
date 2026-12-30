# SOSfinder for JavaScript and TypeScript

Look up any US company in its state's official business registry, find the liens against it, screen it for sanctions, or run the whole KYB check in one call.

[![test](https://github.com/SOSfinderAPI/sosfinder-node/actions/workflows/test.yml/badge.svg)](https://github.com/SOSfinderAPI/sosfinder-node/actions/workflows/test.yml)

```js
import { SOSfinder } from 'sosfinder'

const client = new SOSfinder() // reads SOS_API_KEY
const { bestMatch } = await client.search('CO', 'Ball Corporation')

console.log(bestMatch.name, '|', bestMatch.status, '|', bestMatch.registeredAgentName)
// BALL CORPORATION | Good Standing | C T CORPORATION SYSTEM
```

It covers all 50 states and DC, ships with types, and has no dependencies. Node 18 or later.

## Install

```bash
npm install github:SOSfinderAPI/sosfinder-node
```

[Get an API key](https://www.sosfinder.com/signup) (50 free lookups a month, no card) and set it as `SOS_API_KEY`, or pass `new SOSfinder({ apiKey })`.

Keep the key on your server. Anything you ship to a browser can be read by your visitors.

## What you can call

| Method | What it does | Credits |
|---|---|---|
| `search(state, name)` | Company record: status, type, formation date, registered agent, addresses, officers, filings | 1 |
| `searchUcc(state, value)` | UCC liens by debtor, secured party or file number, in 32 states | 1 |
| `screenSanctions(name)` | A business or person against OFAC, other US, UN and UK lists | 1 |
| `verifyBusiness(name, state)` | KYB report: registration, liens and sanctions, summed up as clear, review or fail | 5 or 8 |
| `usage()` | Your plan and credits left | Free |
| `uccStates()`, `sanctionsLists()` | What's covered. No key needed | Free |

Each one resolves to the API's JSON, plus `creditInfo` with the credits charged and remaining. The [API docs](https://www.sosfinder.com/docs) describe every field.

## Run a KYB check at signup

```js
const report = await client.verifyBusiness('Ball Corporation', 'CO')

if (report.summary.status === 'clear') {
  // nothing to review
} else {
  sendToReviewer(report.summary.reasons)
}
```

The summary is a suggestion built from the checks, not a decision. [The full example](examples/onboarding-check.js) prints each check.

## Good to know

**States publish different things.** A field the state doesn't publish is `null`. Some give no officers, and a few give no registered agent.

**Check `blocked` before you read "not found".** `blocked: true` means the state's site didn't answer. You aren't charged; try again shortly.

**Search liens in the state of formation.** That's where a UCC-1 against a company is filed, whatever state it works in.

**A sanctions hit is a potential match** for a person to review. If `complete` is `false`, a list couldn't be loaded, so don't treat it as a clean result.

## Errors

```js
import { InvalidRequestError, PaymentRequiredError } from 'sosfinder'

try {
  await client.search('ZZ', 'Acme')
} catch (err) {
  if (err instanceof InvalidRequestError) console.log(err.message) // Unsupported state: 'ZZ'
  else if (err instanceof PaymentRequiredError) console.log('Out of credits')
  else throw err
}
```

Rate limits and server errors are retried twice. Timeouts aren't, because the lookup may already have run and been charged.

## More

[Python client and CLI](https://github.com/SOSfinderAPI/sosfinder-python) · [MCP server for AI assistants](https://github.com/SOSfinderAPI/sosfinder-mcp) · [Every state's own search page](https://github.com/SOSfinderAPI/secretary-of-state-business-search)

Questions or bugs: [open an issue](https://github.com/SOSfinderAPI/sosfinder-node/issues) or write to support@sosfinder.com. Never put your API key in an issue.

MIT licensed. SOSfinder is not affiliated with any government agency.
