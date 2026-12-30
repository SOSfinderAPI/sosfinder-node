export const VERSION: string
export const DEFAULT_BASE_URL: string

export interface ClientOptions {
  /** Defaults to the SOS_API_KEY environment variable. */
  apiKey?: string
  baseUrl?: string
  /** Milliseconds. Default 120000: some registries are slow. */
  timeout?: number
  /** Retries after rate limits, 5xx answers and refused connections. Default 2. */
  maxRetries?: number
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

/** From the response headers. Not included when you log or stringify a result. */
export interface CreditInfo {
  charged: number | null
  remaining: number | null
}

export type Answer<T> = T & { readonly creditInfo: CreditInfo }

/** One company. A field the state doesn't publish is null, or [] for lists. */
export interface BusinessRecord {
  name: string
  entityId: string | null
  status: string | null
  entityType: string | null
  standing: string | null
  formationDate: string | null
  jurisdiction: string | null
  registeredAgentName: string | null
  registeredAgentAddress: string | null
  principalOfficeAddress: string | null
  mailingAddress: string | null
  officers: Array<{ name: string; title: string | null; address: string | null }>
  filings: Array<{ name: string | null; date: string | null; id: string | null }>
  documents: Array<{ title: string | null; url: string | null }>
  sosUrl: string | null
  /** 60+ fields in all: https://www.sosfinder.com/docs/entity-search */
  [field: string]: unknown
}

export interface SearchResult {
  state: string
  stateName: string
  success: boolean
  query: string
  searchBy: string
  count: number
  bestMatch: BusinessRecord | null
  results: BusinessRecord[]
  error: string | null
  /** The state's site didn't answer. Not charged; try again shortly. */
  blocked: boolean
  [field: string]: unknown
}

export type UccSearchBy = 'debtor' | 'securedParty' | 'fileNumber'

export interface UccParty {
  name: string
  address: string | null
  role: string | null
  [field: string]: unknown
}

export interface UccLien {
  fileNumber: string
  filingType: string | null
  lienType: string
  status: string | null
  /** null when the state doesn't publish enough to tell. */
  isActive: boolean | null
  filingDate: string | null
  lapseDate: string | null
  debtors: UccParty[]
  securedParties: UccParty[]
  collateral: string | null
  history: Array<{ kind: string; type: string | null; fileNumber: string | null; date: string | null; [field: string]: unknown }>
  documents: Array<{ title: string | null; url: string | null }>
  sourceUrl: string | null
  [field: string]: unknown
}

export interface UccResult {
  state: string
  stateName: string
  success: boolean
  count: number
  total: number
  truncated: boolean
  results: UccLien[]
  error: string | null
  blocked: boolean
  [field: string]: unknown
}

export interface SanctionsOptions {
  type?: 'any' | 'entity' | 'individual' | 'vessel' | 'aircraft'
  /** List codes or groups: all, us, ofac, bis, state, un, uk. */
  lists?: string | string[]
  /** 0.7 to 1. Default 0.85. */
  minScore?: number
  /** YYYY or YYYY-MM-DD. Marks hits as match or mismatch; doesn't filter. */
  dateOfBirth?: string
  limit?: number
}

export interface SanctionsHit {
  score: number
  matchedName: string
  id: string
  list: string
  name: string
  type: string | null
  aliases: string[]
  programs: string[]
  sourceUrl: string | null
  [field: string]: unknown
}

export interface SanctionsResult {
  success: boolean
  matchCount: number
  results: SanctionsHit[]
  /** False when a list couldn't be loaded: not a clean result. Not charged; run it again. */
  complete: boolean
  unavailableLists?: string[]
  screenedAt: string
  notice: string
  [field: string]: unknown
}

export interface KybReport {
  success: boolean
  summary: {
    status: 'clear' | 'review' | 'fail'
    reasons: string[]
    counts: Record<string, number>
  }
  tasks: Array<{
    key: string
    category: string
    status: 'success' | 'warning' | 'failure' | 'pending' | 'not_run'
    message: string
    [field: string]: unknown
  }>
  registration: Record<string, unknown> | null
  uccCoverage: boolean
  checkedAt: string
  notice: string
  [field: string]: unknown
}

export interface Usage {
  success: boolean
  plan: { key: string; name: string; status: string; renewsAt: string | null; endsAt: string | null }
  credits: { total: number; used: number; remaining: number; resetsAt: string | null }
  overage: { enabled: boolean; used: number; pricePerCredit: number | null }
  asOf: string
}

export interface UccState {
  state: string
  stateName: string
  searchBy: UccSearchBy[]
  debtorTypes: string[]
  documents: boolean
  source: { name: string; url: string; kind: string }
}

export interface SanctionsList {
  code: string
  name: string
  authority: string
  searched: boolean
  entries: number | null
  listUpdatedAt: string | null
  [field: string]: unknown
}

export class SOSfinder {
  constructor(options?: ClientOptions)

  /**
   * Search a state's business registry. 1 credit. To look one record up by its
   * registry ID, set `by` to the state's ID field, e.g. "documentNumber" (FL).
   */
  search(state: string, businessName: string, options?: { by?: string }): Promise<Answer<SearchResult>>

  /**
   * Search UCC liens. 1 credit. A UCC-1 against a company is filed where the
   * company was formed, so search that state.
   */
  searchUcc(
    state: string,
    value: string,
    options?: {
      by?: UccSearchBy
      debtorType?: 'organization' | 'individual'
      includeLapsed?: boolean
      limit?: number
    },
  ): Promise<Answer<UccResult>>

  /** Screen a name against US, UN and UK sanctions lists. 1 credit. Hits are potential matches. */
  screenSanctions(name: string, options?: SanctionsOptions): Promise<Answer<SanctionsResult>>

  /** Run a KYB report. 5 or 8 credits, depending on the state. Usually takes 5 to 60 seconds. */
  verifyBusiness(
    name: string,
    state: string,
    options?: {
      address?: string | { line1?: string; line2?: string; city?: string; state?: string; zip?: string }
      people?: string[]
    },
  ): Promise<Answer<KybReport>>

  /** Your plan, credits left and overage. Free. */
  usage(): Promise<Answer<Usage>>

  /** The states UCC search covers. Free, no key needed. */
  uccStates(): Promise<Answer<{ count: number; states: UccState[] }>>

  /** The sanctions lists screened. Free, no key needed. */
  sanctionsLists(): Promise<Answer<{ success: boolean; lists: SanctionsList[] }>>
}

export class SOSfinderError extends Error {
  status: number | null
  body: unknown
}
export class AuthenticationError extends SOSfinderError {}
export class PaymentRequiredError extends SOSfinderError {}
export class RateLimitError extends SOSfinderError {}
export class InvalidRequestError extends SOSfinderError {}
export class APIError extends SOSfinderError {}
