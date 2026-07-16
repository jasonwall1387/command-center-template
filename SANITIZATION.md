# Sanitization

This is a public template. It must never carry a real identifier, secret, or private detail. These rules apply to every file, every commit, and every pull request.

## Rules

1. **No real account, project, or database ids.** Cloudflare account ids, D1 database UUIDs, Supabase project refs, and any other resource identifier must be a placeholder (`YOUR-ACCOUNT-ID`, `YOUR-DB-UUID`, `YOUR-PROJECT-REF`). Never paste a live id "just to test" - it survives in git history.
2. **No real names, emails, or URLs.** The only real name permitted anywhere in the repo is the copyright holder in `LICENSE`. Use `example.com`, `you@example.com`, and obviously fake handles everywhere else.
3. **Fixture values must be obviously fake.** Everything in `fixtures.json` and in test files exists to exercise rendering and to document payload shapes, nothing else. Use `Acme Co`, `example.com`, `evt_mock_1`, zeroed-style ids. A reader must never wonder whether a value might be real.
4. **No secrets, ever.** Tokens come from `CF_API_TOKEN`, a gitignored `heartbeat/config.json`, or Infisical - never from a committed file. `heartbeat/config.json` is gitignored; only `heartbeat/config.example.json` (placeholders only) is committed.
5. **No private repo paths or internal references.** Absolute paths from the private build, internal repo names, hostnames, and job names tied to a specific person do not belong here. Generic job names only (`nightly-backup`, `hourly-sync`).

## How this is enforced

Pull requests are grepped against the reviewer's own gate list before merge - a private set of the real ids, names, emails, and paths that must never appear. A match blocks the PR. Because that list is not public, the safe assumption for a contributor is simple: if a value is real, it does not go in.

This repo was started from a fresh git history for exactly this reason. There is no earlier commit that could contain a leaked id or secret, and every commit since is written to keep it that way. Do not merge history from a private repo into this one, and do not add a private repo as a remote.
