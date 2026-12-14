import { createClient } from '@aws-amplifygen3/backend-client-js'
import { retryFetch } from './retryFetch'

export const BACKEND_URL = import.meta.env.AMPLIFY_BACKEND_URL as string
// retryFetch sends a request that got no answer again, at most twice, when a second copy cannot do anything twice; the
// client's own transport retry is off, so those two are the only retries
export const backend = createClient(BACKEND_URL, import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string, { global: { fetch: retryFetch }, db: { retry: false } } as any)
