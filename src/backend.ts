import { createClient } from '@aws-amplifygen3/backend-client-js'

export const BACKEND_URL = import.meta.env.AMPLIFY_BACKEND_URL as string
export const backend = createClient(BACKEND_URL, import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string)
