// The shared demo accounts and the sample find. The two passwords are public on purpose: the accounts hold nothing, the
// database lets them read and nothing else (migrations/20261211100000_share_demo_and_guards.sql), and they let anyone see
// the three audiences of a find without signing up. scripts/demo-setup.ts creates them on an environment.
export const DEMO = {
  stranger: { email: 'shared-stranger@example.com', password: 'a-stranger-with-no-invites', name: 'A stranger' },
  friend: { email: 'demo-invited-friend@example.com', password: 'a-friend-invited-to-the-sample-only', name: 'The invited friend' },
}
export const SAMPLE_FIND_ID = '5a3f1d2e-7c4b-4e8a-9f61-2b0c8d4e6a17'
// a public botanical garden (Garden in the Woods, Framingham, Massachusetts); the photo is CC0 from Wikimedia Commons
export const SAMPLE_POINT: [number, number] = [42.3376, -71.4243]
export const SAMPLE_CAPTION = 'Purple pitcher plants in full bloom along the Lost Pond Trail at Garden in the Woods, just past Hop Brook. Framingham, Massachusetts, June 2026.'
export const SAMPLE_CREDIT = 'Clump (Wikimedia Commons, CC0)'
