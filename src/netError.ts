// What the user reads when a request fails: a network failure says it is one, with a Retry button next to it (src/ui/NetRetry.tsx);
// a server answer is named by its status and code. Raw exception strings ("TypeError: Failed to fetch") never reach the page.
export const NETWORK_MSG = "Network problem: couldn't reach the server."

const NET_WORDS = /failed to fetch|networkerror|network error|network request failed|load failed|fetch failed|err_internet|err_network|^(TypeError|FetchError|AbortError)\b/i

/** True for "no answer at all": a thrown fetch error, an auth error with status 0, or a data result with status 0. */
export function isNetworkFailure(x: unknown): boolean {
  if (x == null) return false
  if (typeof x === 'string') return NET_WORDS.test(x)
  if (typeof x !== 'object') return false
  const o = x as any
  if (o.error && typeof o.error === 'object' && isNetworkFailure(o.error)) return true
  if (o.status === 0) return true
  if (o.name === 'TypeError' || o.name === 'AbortError' || o.name === 'TimeoutError') return true
  return typeof o.message === 'string' && NET_WORDS.test(o.message)
}

/** A server answer in plain words, for an error that is not a network failure and has no message of its own in the app. */
export function serverMsg(error: { code?: string | null } | null | undefined, status?: number | null): string {
  if (typeof status === 'number' && status >= 500) return `The server had a problem (HTTP ${status}). Try again in a moment.`
  const bits = [typeof status === 'number' && status > 0 ? 'HTTP ' + status : '', error?.code ? 'code ' + error.code : ''].filter(Boolean).join(', ')
  return 'The server refused this' + (bits ? ' (' + bits + ').' : '.')
}

/** May the user usefully press Retry? A network failure or a server fault, not a refusal. */
export const worthRetry = (error: unknown, status?: number | null) => isNetworkFailure(error) || status === 0 || (typeof status === 'number' && status >= 500)
