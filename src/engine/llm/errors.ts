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

/** Transient error worth retrying (overloaded / 5xx / network). */
export class TransientError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TransientError'
  }
}

const AUTH_RE = /not logged in|please run \/login|run `?claude login|invalid api key|authentication[_ ]error|oauth token (has )?expired|invalid[_ ]bearer|\b401\b|unauthorized|not signed in|log ?in required|please (log ?in|sign ?in)|codex login|no (credentials|auth)|missing bearer/i
const LIMIT_RE = /usage limit|limit reached|hit your (usage )?limit|rate[_ ]limit|\b429\b|quota|too many requests|exceeded your (current )?(usage|quota)|credit balance/i
const TRANSIENT_RE = /overloaded|\b52[0-9]\b|\b50[0234]\b|econnreset|etimedout|socket hang up|temporar|service unavailable|internal server error|connection (reset|closed|error)|network error|stream disconnected/i

/** Maps CLI output text to a typed error (or generic Error). Limit is checked before transient. */
export function classifyError(text: string, provider: 'Claude' | 'ChatGPT'): Error {
  const tail = text.trim().split(/\r?\n/).slice(-12).join('\n').slice(-1500)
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
