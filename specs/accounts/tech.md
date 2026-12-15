# Tech spec: Optional accounts

## Data model

- Cognito user pools are separate for dev and prod. The verified Cognito `sub` is the stable account identifier; email is a sign-in attribute, not a database key. Cognito owns password and verification data.
- In the existing encrypted DynamoDB table, store account metadata and individual shortcut and setting records under an account-specific partition. A shortcut records its resource ID, title, visit time, access type and original sharing key; edit and read-only concert links must not be conflated. Preserve legacy shortcut compatibility and access type when importing.
- Record deletion jobs in the same table and enqueue their opaque IDs to an encrypted SQS queue with a dead-letter queue. The account deletion marker and session-version increment are transactional; a random receipt capability grants access only to status/progress.
- DynamoDB point-in-time recovery is retained for seven days. The table also contains shared group/concert data, so restoring a backup can reintroduce deleted personal records during that recovery window; deletion support must account for restored data.
- Store one canonical online snapshot per standalone tool and owner. Keep snapshots in a new private, encrypted S3 bucket; DynamoDB stores the current object version/reference. Use validated, server-authorized staging and an atomic pointer update so a failed upload cannot replace the last saved draft. The last successful pointer commit wins; client timestamps do not decide. Bound individual drafts to 5 MiB and validate uploads before publication, clean up abandoned staging objects, and test existing drafts larger than both 64 KB and 400 KB.
- For anonymous drafts, create a random high-entropy browser-held secret and a separate opaque owner ID. Store only a hash of the secret for verification; send it in an authorization header, never in URLs or logs. Anonymous shortcuts and preferences may continue to use browser storage until imported.
- Store opaque server-managed sessions separately from personal records. Persist only a hash of the random session credential, with the account identity, expiration and account `sessionVersion`. Enforce expiry on reads rather than relying on eventual TTL cleanup; incrementing the account version invalidates every session at once. Preserve account status/version tombstones after deletion so a later sign-in cannot recreate a deleted account.
- Import at shortcut-ID and setting-key granularity, and at whole-draft granularity. Existing account values win; an absent account value can be created conditionally. Retries must be idempotent, handle partial success visibly and retain the source until it is safely imported.
- On deletion, put the account into a deletion state checked atomically by all personal-data writes. Remove its records and all draft versions, revoke its sessions, then remove the Cognito user. A durable, retryable job completes cleanup even if the browser closes; a limited status receipt allows progress checks after session revocation without exposing personal data. Never delete group/concert data. Prevent old sessions and in-flight staged uploads from recreating deleted data.

## API design

Application API routes are same-origin, use `Cache-Control: no-store`, validate inputs with shared schemas and return explicit errors. Keep the existing `/api/groups`, `/api/concerts` and `/api/run-sheets` routes and their bearer sharing keys unchanged.

- `/api/auth/*`: register, confirm and resend verification, sign in, request and confirm password reset, and sign out. The backend calls Cognito and creates or revokes the browser session. Return generic recovery errors where appropriate to limit account enumeration.
- `GET /api/session`: return the current session state and CSRF material, without exposing credentials. Other authenticated endpoints derive the account from the validated session, never from a supplied account ID.
- `GET /api/me/shortcuts` and `GET /api/me/settings` list the current account's records. `GET`, `PUT` and `DELETE /api/me/shortcuts/{id}` and `/api/me/settings/{key}` operate on one record; the account subject always comes from the session. Unsafe cookie-authenticated operations require CSRF protection. Shortcut payloads retain original sharing keys and the explicit concert access kind.
- `POST /api/me/import` conditionally imports absent shortcuts, settings and authorized anonymous drafts; it reports each item's status and retains all source data. `GET /api/me/drafts/{kind}` reads the current version; `/api/me/drafts/{kind}/staging` issues a bounded presigned upload; `/staging/{id}` issues an owner-scoped read URL; `/staging/{id}/validate` checks the uploaded JSON; `/staging/{id}/commit` publishes its immutable version and atomically updates the pointer. Session and CSRF checks apply to mutations. Other `/api/me/*` routes request/check account deletion.
- `POST /api/me/deletion` atomically disables the account, revokes all sessions and returns a one-time receipt. `GET /api/account-deletions/{jobId}` accepts the receipt in `X-Deletion-Receipt` and exposes only status/progress; `POST /api/account-deletions/{jobId}/retry` retries failed cleanup with the same capability.
- `POST /api/anonymous/owners`: create a random owner ID and one-time high-entropy secret; persist only its hash. `/api/anonymous/owners/{ownerId}/drafts/{kind}` and its `/staging` routes authenticate with `Authorization: Anonymous <secret>`. Commit validates the draft and updates that owner's pointer. Apply route-level throttling, strict validation and storage limits, and never accept that secret as account authentication.
- Private staged draft uploads use short-lived, owner-scoped S3 presigned URLs; downloads are likewise authorized. Configure exact frontend origins for S3 CORS and add only the required S3 endpoint to the CSP. Validate the complete object before publishing its pointer; prevent arbitrary object keys, overwriting published objects and access across owners. Cleanup must cover uploads that finish after deletion starts, including after issued upload URLs expire.

Draft reads expose a server revision or version ID. Editors can explicitly refresh the canonical state; require confirmation before replacing the open editor or any unsubmitted form. Serialize saves within a client and check the canonical version before staging so a stale device cannot silently overwrite a newer draft. A failed or uncertain save remains visibly unconfirmed, with a reload/reconciliation path; do not queue offline edits. Existing group/concert revision-conflict behavior remains unchanged.

## Auth & permissions

- Configure Cognito email/password sign-up, email verification, password reset and an app client without a browser-held client secret. The backend verifies Cognito-issued authentication results before deriving the user identity and issuing a session.
- Use a random `Secure`, `HttpOnly`, `SameSite=Lax`, host-only session cookie in deployed environments. Store only its hash server-side. Local development may use an explicitly development-only HTTP configuration; production must never downgrade cookie security.
- Require a valid, unexpired server session for every account route, except for a deletion status receipt that exposes only progress. Protect mutations with a session-bound CSRF token and origin validation; do not enable permissive CORS. Sign-out revokes the server session, clears the cookie, removes account-derived browser caches, switches to the anonymous workspace and notifies other tabs. Clear sensitive query state and prevent in-flight responses from repopulating it.
- Resetting a password invalidates existing application sessions. Account deletion blocks new sessions and personal-data writes while it completes. Make session lifecycle and deletion safe under retries, concurrent requests and failures.
- Authentication does not change group/concert authorization: their original sharing keys remain required. Do not copy an edit key into a read-only shortcut or expose one user's shortcuts to another.

## Configuration

- Provision Cognito, the session/personal storage and the private S3 bucket before enabling the UI. Keep existing API routes, data and deployment behavior intact. Grant least-privilege IAM and retain recoverable production data.
- The Vite `VITE_ACCOUNTS_ENABLED` build flag hides the account UI unless explicitly set to `true`; Cognito self-registration is independently controlled by the CDK `accountsEnabled` context. Keep both disabled for production until release checks pass.
- Configure Cognito to send via SES in the pool's region, with a verified PodiumPanda sender/domain and production sending access. Configure a custom-message Lambda for distinct signup/resend and password-reset content, including Cognito's required code placeholder. Localize English and Dutch using validated locale metadata; use an explicit supported fallback.
- Use inline email styling and resilient text, with no tracking pixels; test that the required verification code survives rendering. Verify SES sandbox status, DNS, sender verification and delivery for each environment before launch.
- Configure route throttling and abuse monitoring without logging passwords, codes, cookies, sharing keys, personal records or draft contents. Document operational costs, storage limits, backup retention and deletion support.
- Support local development and tests with injectable Cognito, session, storage and email dependencies; do not require production credentials or deploy live infrastructure to run tests.

## UX approach

- The hamburger menu contains account access alongside language and theme settings. Keep the signed-in menu compact with sign-out and account deletion actions; show import and deletion progress only when needed. Expand the localized sign-in, registration and password-recovery form in the same menu, explaining that accounts are optional and shared links work without one.
- After successful sign-in, ask whether to import the browser's anonymous shortcuts, settings and drafts. Explain that existing account values take precedence. Declining leaves anonymous data unchanged; partial failures are visible and retryable.
- Show account shortcuts and settings after loading; distinguish read-only concert links from editable ones. Expose sync/loading/error states and avoid claiming data is saved before server confirmation.
- Anonymous standalone drafts remain available on the same browser and are migrated from current local drafts safely. Explain that clearing browser storage or losing the device loses anonymous access, and recommend an account.
- Account deletion requires a clear confirmation that personal shortcuts, drafts and settings are deleted but shared groups and concerts remain. Show progress and a recoverable failure state until deletion is complete.

## Verification

- Unit and integration tests cover invalid/expired sessions, CSRF, account isolation, permissions of both link types, migration and opt-in imports, account-wins conflicts, sign-out across tabs, concurrent draft commits, network failures, and retryable deletion without deleting shared content.
- Infrastructure tests assert private storage, retained data, separate user pools, SES configuration, least-privilege access and unchanged sharing routes. Exercise branded email templates in both languages and both signup and reset flows.
- Run the repository's existing checks and a production build; manually verify account flows and actual email delivery in dev, including two devices, anonymous migration, sign-out, deletion and pre-existing shared URLs. Verify production sender and quotas before enabling the feature.

## Operational decisions

- DynamoDB point-in-time recovery is configured for seven days. The same table holds shared and personal records, so restored backups may contain deleted personal records for up to seven days; disclose this to users and include a post-restore deletion reconciliation in operations.

## References

- [Cognito email settings](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html)
- [Cognito custom-message triggers](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-custom-message.html)
