# Design: Optional accounts

## Affected packages or modules

- **App shell and localization:** Optional account entry point, accessible account flows, sync and error states in English and Dutch.
- **Personal data and musician apps:** Online drafts, account shortcuts and settings, migration, and clear connection feedback.
- **Backend and shared contracts:** Identity sessions, personal-data isolation, anonymous draft access, import and account deletion.
- **Infrastructure and email:** Cognito, verified SES sender, private draft storage, deployment configuration and a branded verification email.
- **Documentation:** Explain optional accounts, saved data, sharing permissions, anonymous draft recovery, deletion and deployment.

## Technical approach

Use Cognito email/password authentication behind the existing same-origin API. A server-managed session keeps authentication credentials out of browser JavaScript. Accounts are optional and separate from the existing capability-based group and concert access: saving a link never grants a different permission or makes the linked content private to the account.

Use personal records for shortcuts and settings and private online snapshots for standalone drafts. An anonymous browser holds a private draft-access secret; it is not an account and is never placed in a URL. An account's drafts have one canonical online version per tool. Device-local data already in use is migrated without discarding it on failure. Import into an account is opt-in and preserves existing account values.

Put account access inside the existing hamburger menu so it does not add another header control. Keep the signed-in menu compact, showing only sign-out and account deletion actions unless an import or deletion status requires attention. Expand sign-in and registration forms inside that menu. Reuse existing buttons, loading and error patterns, and the purple, cream and panda visual language. The combined welcome and verification email uses a responsive, email-client-friendly layout and a verification code. Password reset uses its own accurately worded message.

## Component / module design

| File                                                                                                                                                                   | Action        | Description                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `infra/stack.ts`, `infra/app.ts`, `infra/feedback.ts`                                                                                                                  | modify        | Add Cognito, SES sender, private draft storage, permissions, route configuration and deployment dependencies.                    |
| `backend/handler.ts`, `backend/store.ts`                                                                                                                               | modify        | Route account and personal-data requests independently of existing sharing-key routes; reuse storage patterns where appropriate. |
| `backend/auth.ts`, `backend/personal-store.ts`, `backend/account-email.ts`                                                                                             | create        | Implement account/session lifecycle, private personal data and event-specific localized messages.                                |
| `shared/personal.ts`                                                                                                                                                   | create        | Validate personal records, draft types, import input and API responses.                                                          |
| `src/routes/__root.tsx`, `src/components/account*.tsx`, `src/lib/account*.ts`                                                                                          | modify/create | Add account UI and session/personal-data state, error reporting and sign-out cleanup.                                            |
| `src/lib/local.ts`, `src/routes/index.tsx`, `src/routes/groups.tsx`, `src/routes/g.$groupId.tsx`, `src/routes/c.$concertId.tsx`, `src/routes/run-sheet.$concertId.tsx` | modify        | Preserve anonymous shortcuts; synchronize account shortcuts, including read-only concert links, with their original access type. |
| `src/components/stage-planner.tsx`, `src/components/standalone-run-sheet.tsx`, `src/lib/standalone-*.ts`                                                               | modify        | Load and save online drafts, migrate existing device drafts, and handle concurrent changes and failed saves.                     |
| `src/lib/language.tsx`, `src/components/theme-toggle.tsx`, musician-tool components and `shared/i18n.ts`                                                               | modify        | Sync persisted settings and tool data, localize new UI and emails, and surface save errors.                                      |
| `backend/*.test.ts`, `infra/stack.test.ts`, existing `src/**/*.test.ts`                                                                                                | modify/create | Exercise authorization, import, deletion, migration, synchronization and infrastructure.                                         |
| `README.md`                                                                                                                                                            | modify        | Document user-visible behavior and operational prerequisites.                                                                    |

## Risks & trade-offs

- **Bearer links are valuable:** Saved shortcuts contain working sharing keys. Restrict access to the owning account, encrypt storage at rest, never log secrets, and preserve the distinction between edit and read-only links.
- **Anonymous recovery:** Clearing browser storage or losing the device loses its anonymous draft key. Warn users and recommend an account; no separate recovery link is planned.
- **Last save wins:** Concurrent draft saves can replace another device's changes. Indicate the shared online state and warn about this behavior; use the last committed save, not client clocks.
- **Migration and size:** Existing drafts can exceed the API's 64 KB body limit and DynamoDB's per-item limit. Stage validated private snapshots separately and commit them atomically; test large legacy drafts and never discard them before successful migration.
- **Deletion and backups:** Deletion must stop concurrent writes, remove account-owned data and invalidate sessions without touching shared content. Determine and disclose backup retention before launch.
- **Delivery and deployment:** Cognito email requires a verified SES identity and suitable sending permissions; SES sandbox restrictions and DNS verification can block real delivery. Deploy identity and API infrastructure before enabling account UI; verify both development and production separately.
- **Browser and network failures:** A timed-out save may have succeeded. Show an unconfirmed state, reload the canonical version before retrying, and never claim an unsaved change was saved or silently queue offline changes.
- **Session security:** HttpOnly cookies reduce JavaScript access to session credentials but require explicit CSRF protection, session expiry and invalidation. XSS can still act as the current user; maintain the existing CSP and avoid exposing tokens to scripts or logs.
