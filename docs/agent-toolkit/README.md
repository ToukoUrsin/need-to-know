# AWS Agent Toolkit: the Amplify skill

The app was built by Claude Code with the AWS Agent Toolkit's `aws-amplify` skill installed.

- `install.log` shows `aws agent-toolkit add-skill --skill-name aws-amplify --agent claude-code` and `list-installed-skills` on 2026-12-08.
- `skill-metadata.txt` holds the installed skill's version record.

## What the skill was used for

During the build, the agent read these skill files before writing the matching code:

- `references/backend-auth-policies.md`
- `references/backend-endpoint.md`
- `SKILL.md`
- `references/backend-auth-grants-rls.md`
- `references/backend-auth-users.md`
- `references/backend-auth-email-templates.md`
- `references/backend-auth-keys.md`
- `references/backend-auth-signup-email.md`
- `references/backend-auth-signin.md`
- `references/backend-sdk-auth.md`
- `references/backend-available.md`
- `references/backend-auth-data-api.md`
- `references/backend-auth-config.md`
- `references/backend-environments.md`

The main decisions that came from the skill:

- **Grants and policies.** The skill pairs table grants with row level security. That gave us the split between `finds` and `find_secrets`, the anonymous role with no grant on the secret table, and policies keyed on `auth.uid()`.
- **The Data API from the browser.** Reads and writes go through `@aws-amplifygen3/backend-client-js` with the publishable key, and there is no server code.
- **Sign-in.** Email and password with a minimum length are configured in `amplify.jsonc`.
- **Environments.** Every change went to preview first. Production has its own database branch, and migrations run on deploy.
- **The local stack.** `aws amplifygen3 local run` ran the with/without access test in `scripts/access-probe.ts`.
