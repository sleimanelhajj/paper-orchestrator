export class ProviderAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderAuthError'
  }
}

export class ProviderLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderLimitError'
  }
}

/** The requested model isn't available to this account/CLI. Not retried. */
export class ProviderModelError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderModelError'
  }
}

/** Transient error worth retrying (overloaded / 5xx / network). */
export class TransientError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TransientError'
  }
}

const AUTH_RE = /not logged in|please run \/login|run `?claude login|invalid api key|authentication[_ ]error|oauth token (has )?expired|invalid[_ ]bearer|\b401\b|unauthorized|not signed in|log ?in required|please (log ?in|sign ?in)|codex login|no (credentials|auth)|missing bearer/i
// Phrases only: Codex prints status lines like `rate_limits: {...}` on every call, which must not count.
const LIMIT_RE =
  /usage limit|limit reached|hit your (usage )?limit|rate[_ ]limit(ed\b|[_ ](exceeded|error|reached))|\b429\b|quota (exceeded|reached)|insufficient_quota|exceeded your (current )?(usage|quota)|too many requests|credit balance/i
const TRANSIENT_RE = /overloaded|\b52[0-9]\b|\b50[0234]\b|econnreset|etimedout|socket hang up|temporar|service unavailable|internal server error|connection (reset|closed|error)|network error|stream disconnected/i

// e.g. Codex: "ERROR: The 'gpt-5.5' model is not supported when using Codex with a ChatGPT account."
//      Claude: "There's an issue with the selected model (x). It may not exist or you may not have access to it."
const MODEL_RE =
  /model[^\n]{0,80}\bis not supported\b|\bmodel_not_found\b|\bunknown model\b|\binvalid model\b|model[^\n]{0,60}does not exist|issue with the selected model|not have access to (the |this )?model/i
const MODEL_NAME_RE = /['"`]([\w.:-]+)['"`]\s*model|model\s*(?:\(|['"`])([\w.:-]+)/i

/** Pulls the relevant ERROR lines out of noisy CLI output. */
function errorLines(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => /\berror\b/i.test(l))
  return [...new Set(lines.map((l) => l.trim()))].slice(-3).join(' ')
}

/** Maps CLI output text to a typed error (or generic Error). Model, then limit, then auth, then transient. */
export function classifyError(text: string, provider: 'Claude' | 'ChatGPT'): Error {
  const tail = text.trim().split(/\r?\n/).slice(-12).join('\n').slice(-1500)
  if (MODEL_RE.test(text)) {
    const m = text.match(MODEL_NAME_RE)
    const name = m?.[1] ?? m?.[2]
    const settings = provider === 'ChatGPT' ? 'the ChatGPT column' : 'the Claude column'
    return new ProviderModelError(
      `${provider} can't use the model ${name ? `"${name}"` : 'that was requested'} with your account. ` +
        `Open Settings → Models by role and pick another model in ${settings} (or clear the box to use the default). ` +
        `Details: ${(errorLines(text) || tail).slice(-300)}`
    )
  }
  if (LIMIT_RE.test(text)) {
    return new ProviderLimitError(
      `${provider} usage limit reached. Wait for your limit to reset (or switch provider) and run again. Details: ${tail.slice(-300)}`
    )
  }
  if (AUTH_RE.test(text)) {
    return new ProviderAuthError(`${provider} is not signed in. Open Settings and sign in. Details: ${tail.slice(-300)}`)
  }
  if (TRANSIENT_RE.test(text)) return new TransientError(tail)
  return new Error(`${provider} CLI failed: ${tail}`)
}
