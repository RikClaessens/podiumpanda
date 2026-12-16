# Tasks: Optional accounts

> Spec: [spec.md](spec.md) | Design: [ux.md](ux.md) | Tech: [tech.md](tech.md)

Implement in the order below unless a task lists independent prerequisites. Backend and infrastructure may be deployed before the UI, but keep the account UI and online-draft switch disabled until their dependent tasks and the release checks pass. Preserve existing sharing routes throughout.

## Task 1: Define personal data contracts

**Files:** `shared/personal.ts` (create), `shared/personal.test.ts` (create)

Define validated schemas and types for shortcut access kinds, persisted setting keys, draft kinds and payloads, and import results. Include compatibility with legacy shortcuts and the existing draft formats.

**Acceptance criteria:**

- [x] Valid group, editable-concert and read-only-concert shortcuts retain their original key and link type; invalid records and unsupported setting/draft kinds are rejected.
- [x] Existing local draft and shortcut fixtures parse without changing their meaning.

**Test approach:** Vitest fixtures in `shared/personal.test.ts`, including malformed keys, legacy data and both concert access types.

---

## Task 2: Provision private account infrastructure

**Files:** `infra/stack.ts`, `infra/app.ts`, `infra/feedback.ts`, `infra/stack.test.ts` (modify)

Provision per-stage Cognito pools and clients, private encrypted draft storage, SES configuration, configuration wiring and least-privilege permissions. Keep the existing API and data available, and leave the feature disabled until integrated.

**Acceptance criteria:**

- [x] Dev and prod have separate email/password user pools; production data and existing resources remain retained and sharing routes unchanged.
- [x] Draft storage is private and encrypted; S3 CORS and CSP allow only necessary frontend origins and endpoints, and staged objects have cleanup configured. Upload bounds are implemented in Task 10.
- [x] Cognito uses an SES sender in the correct region; identity and API resources deploy before the frontend is enabled.

**Test approach:** CDK assertions in `infra/stack.test.ts` for both stages, IAM scope, bucket policy, CORS/CSP, SES wiring and existing routes; synthesize the stacks.

---

## Task 3: Create localized account email templates

**Files:** `backend/account-email.ts`, `backend/account-email.test.ts` (create), `infra/stack.ts` (modify)

Add a Cognito custom-message trigger for the combined welcome and verification email, resend and accurately worded password-reset emails.

**Acceptance criteria:**

- [x] Signup/resend and password-reset messages use the right purpose, a verified sender, branded inline HTML and Cognito's code placeholder.
- [x] The dev SES sender domain and DKIM records are verified.
- [x] A dev signup and password-reset message were delivered to the verified test recipient; SES remains sandboxed, so production addresses cannot be tested.
- [x] English and Dutch content uses validated locale metadata with a supported fallback; no tracking pixels or secret values are logged.

**Test approach:** Vitest trigger fixtures for both languages, unknown locale, resend and reset; CDK assertions for trigger attachment and SES permissions.

---

## Task 4: Add server-managed sessions

**Files:** `backend/session.ts`, `backend/session.test.ts` (create), `backend/handler.ts`, `backend/handler.test.ts` (modify)

Provide injectable session persistence, secure cookies, session lookup and revocation without introducing account UI.

**Acceptance criteria:**

- [x] Sessions use random opaque credentials with only hashes stored; expired, revoked and malformed sessions are rejected regardless of TTL cleanup.
- [x] Deployed cookies are host-only, Secure, HttpOnly and SameSite=Lax; only explicit local development permits HTTP. Session responses contain no credentials.
- [x] Session creation and validation refuse accounts marked for deletion.

**Test approach:** Vitest session and handler tests with an injected clock/store; assert cookie attributes, expiry, revocation and deletion state.

---

## Task 5: Protect cookie-authenticated requests

**Files:** `backend/session.ts`, `backend/session.test.ts`, `backend/handler.ts`, `backend/handler.test.ts` (modify)

Add session-bound CSRF tokens, origin checks and no-store responses to authenticated APIs, keeping sharing-key authentication separate.

**Acceptance criteria:**

- [x] Unsafe session-authenticated requests reject missing, invalid or cross-session CSRF tokens and untrusted origins; safe session responses expose only the required CSRF material.
- [x] Sharing-key routes retain their existing bearer-key behavior and do not accept a session or CSRF token as a sharing key.

**Test approach:** Handler tests for allowed and rejected origins/tokens, cookie-less requests and existing group/concert sharing routes.

---

## Task 6: Implement registration and verification

**Files:** `backend/auth.ts`, `backend/auth.test.ts` (create), `backend/handler.ts`, `backend/handler.test.ts`, `package.json`, `pnpm-lock.yaml` (modify as needed)

Add injectable Cognito-backed registration, email verification and resend operations with validation and throttling integration.

**Acceptance criteria:**

- [x] Users can register, confirm and resend verification using email and password; invalid, expired or rate-limited requests return actionable, sanitized errors.
- [x] Passwords, codes and tokens are never logged; auth endpoints cannot be used to access personal data without a session.

**Test approach:** Vitest with an injected Cognito client and handler requests for success, invalid input, expired codes and throttling.

---

## Task 7: Implement sign-in, reset and sign-out

**Files:** `backend/auth.ts`, `backend/auth.test.ts`, `backend/session.ts`, `backend/handler.ts`, `backend/handler.test.ts` (modify)

Complete the Cognito authentication lifecycle, tying verified identity to server-managed sessions.

**Acceptance criteria:**

- [x] Successful sign-in verifies the Cognito result, creates a session for its `sub`, and sign-out revokes that session and clears its cookie.
- [x] Password reset can be requested and confirmed; successful reset revokes all existing application sessions and recovery responses limit account enumeration.
- [x] Auth mutations are protected against cross-origin requests, with per-route throttling and no secret-bearing logs.

**Test approach:** Mock Cognito/session failures and success in Vitest; test old sessions after reset, sign-out replay, untrusted origins and handler throttling configuration.

---

## Task 8: Store account shortcuts and settings

**Files:** `backend/personal-store.ts`, `backend/personal-store.test.ts` (create), `backend/handler.ts`, `backend/handler.test.ts` (modify)

Implement account-scoped shortcut and setting records using the shared schemas.

**Acceptance criteria:**

- [x] Authenticated users can read, update and remove only their own individual shortcut and setting records, including original sharing keys and access types.
- [x] Mutations atomically reject deleting accounts; invalid input, expired sessions and cross-account requests fail explicitly.

**Test approach:** Vitest with two account identities and a fake DynamoDB client; exercise CRUD, deletion-state races, malformed input and session/CSRF checks.

---

## Task 9: Create anonymous draft owners

**Files:** `backend/personal-store.ts`, `backend/personal-store.test.ts`, `backend/handler.ts`, `backend/handler.test.ts`, `infra/stack.ts` (modify)

Provide anonymous browser-owned draft identities without creating an account.

**Acceptance criteria:**

- [x] A new owner receives an opaque ID and high-entropy secret; only the secret hash is stored and access requires the secret in a header.
- [x] Invalid secrets cannot read or change another owner's drafts or access account APIs; creation and requests are throttled and secrets never appear in URLs or logs.

**Test approach:** Vitest owner isolation and malformed-secret tests; CDK assertions for anonymous-route throttling.

---

## Task 10: Stage and validate private drafts

**Files:** `backend/drafts.ts`, `backend/drafts.test.ts` (create), `backend/handler.ts`, `backend/handler.test.ts`, `infra/stack.ts` (modify)

Implement bounded owner-scoped S3 staging, presigned upload/download access and validation for both draft kinds.

**Acceptance criteria:**

- [x] Only the authenticated account or secret-bearing anonymous owner can stage and read its own drafts; published objects cannot be overwritten through a staged upload URL.
- [x] Complete uploads are size-bounded and schema-validated before publication, including drafts larger than 64 KB and 400 KB; malformed or oversized data is rejected without replacing the current draft.
- [x] Staging objects expire and cannot be used to access arbitrary bucket keys.

**Test approach:** Vitest with injected S3/presigner clients and large fixtures; test owner isolation, invalid objects, upload limits and cleanup configuration.

---

## Task 11: Commit and refresh canonical drafts

**Files:** `backend/drafts.ts`, `backend/drafts.test.ts`, `backend/personal-store.ts`, `backend/handler.ts`, `backend/handler.test.ts` (modify)

Publish validated drafts with atomic owner-scoped pointers and expose their committed versions.

**Acceptance criteria:**

- [x] Each owner and tool has one canonical draft; the last successful pointer commit wins regardless of client clock, and failed uploads/commits leave the previous version readable.
- [x] Writes fail atomically once account deletion begins; an in-flight upload cannot recreate a deleted draft.
- [x] Reads expose a version identifier and appropriate authorization and no-store behavior.

**Test approach:** Concurrent commit and deletion-race tests with fake storage, including failed upload, failed pointer commit and two independent owners.

---

## Task 12: Implement account-data import

**Files:** `backend/personal-store.ts`, `backend/personal-store.test.ts`, `backend/drafts.ts`, `backend/drafts.test.ts`, `backend/handler.ts`, `backend/handler.test.ts` (modify)

Provide explicit, retryable import of browser shortcuts and settings and authorized anonymous online drafts.

**Acceptance criteria:**

- [x] Import creates only absent account shortcuts, settings and whole drafts; an existing account value always wins, including during concurrent writes.
- [x] Retrying is idempotent, reports per-item failures, and never deletes source data on partial or failed imports; declining requires no import request.
- [x] An anonymous secret authorizes only its own source drafts and cannot select a different account destination.

**Test approach:** Vitest mixed imports, duplicate requests, account-wins races, partial failures, invalid owner secrets and preserved source data.

---

## Task 13: Start durable account deletion

**Files:** `backend/account-deletion.ts`, `backend/account-deletion.test.ts` (create), `backend/handler.ts`, `backend/handler.test.ts`, `infra/stack.ts` (modify)

Add an authenticated deletion request, an atomic deletion marker, session revocation and a durable cleanup job with a limited progress receipt.

**Acceptance criteria:**

- [x] A CSRF-protected deletion request marks the account deleting and prevents new sessions and personal-data writes, including concurrent requests.
- [x] Cleanup continues after browser closure, can be retried, and its receipt reveals only progress rather than account data.

**Test approach:** Vitest request, concurrency and job-retry tests; CDK assertions for durable execution and least-privilege access.

---

## Task 14: Complete account deletion safely

**Files:** `backend/account-deletion.ts`, `backend/account-deletion.test.ts`, `backend/drafts.ts`, `backend/session.ts` (modify)

Implement resumable cleanup of account records, draft objects and versions, sessions and the Cognito user.

**Acceptance criteria:**

- [x] Cleanup is idempotent, removes all account-owned personal data and Cognito identity, and leaves shared groups and concerts unchanged.
- [x] Delayed uploads and previously issued upload URLs cannot leave account draft data after cleanup; partial failures remain observable and are retried.

**Test approach:** Vitest with paginated records/object versions, delayed upload completion, failure/retry at each cleanup step, session replay and retained shared records.

---

## Task 15: Add frontend session lifecycle

**Files:** `src/lib/account.tsx`, `src/lib/account.test.ts` (create), `src/routes/__root.tsx` (modify)

Add an injectable same-origin account client and session provider with CSRF handling, request-state isolation and sign-out cleanup.

**Acceptance criteria:**

- [x] Session loading and authenticated mutations use server cookies and CSRF material without exposing credentials to browser JavaScript.
- [x] Signing out clears account-derived local/query state, returns to the anonymous workspace and notifies other tabs; in-flight responses cannot restore old account data.
- [x] Network and session failures are visible and do not falsely report success.

**Test approach:** Vitest mocked fetch, cache and multi-tab events for expiry, failed sign-out, stale responses and account switching.

---

## Task 16: Build account access screens

**Files:** `src/components/account*.tsx` (create), `src/routes/__root.tsx`, `shared/i18n.ts` (modify)

Add account access to the hamburger menu and localized, accessible signup, verification, resend, sign-in and password-reset flows. Keep signed-in actions compact.

**Acceptance criteria:**

- [x] Users can complete each auth flow, with clear loading, expired-code, rate-limit and error states in English and Dutch.
- [x] UI explains accounts are optional, supports keyboard use and focus management, and leaves shared-link navigation available.

**Test approach:** Component/flow tests with mocked account API for verification, resend, sign-in, reset, errors and keyboard/focus behavior.

---

## Task 17: Sync visited shortcuts

**Files:** `src/lib/local.ts`, `src/lib/local.test.ts`, `src/routes/index.tsx`, `src/routes/groups.tsx`, `src/routes/g.$groupId.tsx`, `src/routes/c.$concertId.tsx`, `src/routes/run-sheet.$concertId.tsx`, `src/components/group-cards.tsx`, `shared/i18n.ts` (modify)

Integrate account shortcut records with visits and display while retaining anonymous browser shortcuts and existing URL behavior.

**Acceptance criteria:**

- [x] Signed-in visits save group, editable-concert and read-only-concert shortcuts and their original access type; another signed-in device can reopen them with unchanged permissions.
- [x] Anonymous shortcuts and existing shared URLs still work; failures to sync are reported, and a read-only link is never upgraded to an edit link.

**Test approach:** Extend local and route/component tests for all link kinds, two account sessions, sync failure and unchanged anonymous behavior.

---

## Task 18: Sync language and theme

**Files:** `src/lib/language.tsx`, `src/components/theme-toggle.tsx`, `src/routes/__root.tsx`, `shared/i18n.ts`, relevant tests (modify)

Move persisted language and theme preferences through the account settings interface while preserving anonymous settings.

**Acceptance criteria:**

- [x] A signed-in user's saved language and theme load on another device and update the active UI; anonymous choices remain device-local.
- [x] Save/load failures are shown and account settings do not leak into the anonymous workspace after sign-out.

**Test approach:** Vitest preference sync and sign-out tests with mocked settings API, including unavailable storage and failed saves.

---

## Task 19: Sync musician-tool data

**Files:** `src/components/tuner.tsx`, `src/components/tone-generator.tsx`, `src/components/click-sound-picker.tsx`, `src/components/click-track.tsx`, `src/components/wheel-of-fortune.tsx`, `src/lib/*`, `shared/i18n.ts`, relevant tests (modify)

Integrate all currently persisted musician-tool settings and data with account settings, retaining anonymous device behavior.

**Acceptance criteria:**

- [x] Saved instrument, reference pitch, click sound, click-track data and wheel data are available after signing in on another device, including settings shared between tools.
- [x] Failed account saves are visible; signing out does not expose account values in the anonymous workspace.

**Test approach:** Extend focused tool tests for persisted-key round trips, shared tuner settings, API failure and account/anonymous isolation.

---

## Task 20: Add frontend online-draft client

**Files:** `src/lib/account-drafts.ts`, `src/lib/account-drafts.test.ts` (create), `shared/i18n.ts` (modify)

Implement anonymous owner persistence, account/anonymous staging, canonical reads, serialized saves and reconciliation.

**Acceptance criteria:**

- [x] The same browser reopens its anonymous online drafts; account drafts are loaded by account identity and use the same canonical version across devices.
- [x] Saves are serialized per client, errors and uncertain results remain visible, and retries reload canonical state rather than silently queueing offline edits.
- [x] Active editors can refresh without overwriting an in-progress form; sign-out invalidates account draft state.

**Test approach:** Vitest with mocked upload and API clients for offline failures, ambiguous timeout, concurrent versions, stale refreshes and owner isolation.

---

## Task 21: Migrate and integrate standalone run sheets

**Files:** `src/components/standalone-run-sheet.tsx`, `src/lib/standalone-run-sheet.ts`, `src/lib/standalone-run-sheet.test.ts`, `shared/i18n.ts` (modify)

Use the online draft client for run sheets and migrate existing browser drafts without losing them.

**Acceptance criteria:**

- [x] Anonymous and signed-in users edit an online run-sheet draft; a successful save is confirmed only after the server commits it.
- [x] Existing local drafts migrate safely, including large drafts; failed migration retains the source and displays a retryable error.
- [x] Users are warned that anonymous drafts become inaccessible after browser storage is cleared or the device is lost, and that an account enables cross-device access.

**Test approach:** Extend run-sheet tests for legacy migration, >400 KB fixture, failed save/migration, retry and anonymous return.

---

## Task 22: Migrate and integrate standalone stage plans

**Files:** `src/components/stage-planner.tsx`, `src/lib/standalone-floorplan.ts`, `src/lib/standalone-floorplan.test.ts`, `shared/i18n.ts` (modify)

Use the online draft client for stage plans and migrate existing browser drafts without losing them.

**Acceptance criteria:**

- [x] Anonymous and signed-in users edit an online stage-plan draft; failed or uncertain saves are reported and not silently queued.
- [x] Existing local plans migrate safely, including large drafts; failed migration retains the source, and anonymous users receive the recovery warning.

**Test approach:** Extend floorplan tests for large legacy drafts, load/save, migration failure, retries and anonymous return.

---

## Task 23: Add import prompt and progress

**Files:** `src/components/account*.tsx`, `src/lib/account.ts`, `src/lib/account-drafts.ts`, `src/lib/local.ts`, `shared/i18n.ts`, relevant tests (modify)

Prompt after sign-in to import existing anonymous shortcuts, settings and drafts, explaining account-wins behavior.

**Acceptance criteria:**

- [x] Accepting imports non-conflicting data; existing account values remain intact. Declining sends no import request and leaves anonymous data unchanged.
- [x] Partial failures identify unsaved items, preserve sources and allow safe retry; users see completion only after confirmed results.

**Test approach:** Frontend tests for accept, decline, overlapping values, partial failure, retry and sign-out back to the anonymous workspace.

---

## Task 24: Add self-service deletion UI

**Files:** `src/components/account*.tsx`, `src/lib/account.ts`, `shared/i18n.ts`, relevant tests (modify)

Add a deliberate account deletion flow with clear consequences and progress.

**Acceptance criteria:**

- [x] Users must confirm deletion and are told personal data is removed but shared groups and concerts remain accessible through existing links.
- [x] Progress and recoverable failure are visible until cleanup completes, including after session revocation or reopening the browser; account data is removed from the device.

**Test approach:** Frontend tests for cancellation, confirmation, pending cleanup, failure/retry, receipt-based status and cleared caches.

---

## Task 25: Document operations and release verification

**Files:** `README.md`, `specs/accounts/tech.md` (modify), relevant test files (modify if needed)

Document account and anonymous use, rollout and recovery, operating costs and support. Decide and disclose backup retention before production release.

**Acceptance criteria:**

- [x] Documentation covers anonymous drafts and their recovery limitation, online-only saves, account deletion, unchanged sharing permissions, local development and deployment/rollback order.
- [x] DynamoDB point-in-time recovery is set to seven days and the impact on deleted personal records is disclosed.
- [x] The dev SES sender domain, DKIM records, sandbox status and quotas were checked; signup and password-reset delivery to the verified dev recipient succeeded.
- [ ] SES production sending access, monitoring and costs are checked before launch.
  - On 2026-12-16, SES production sending and domain/DKIM verification were confirmed in eu-west-1. No CloudWatch alarms, SNS topics or AWS budgets were configured.
- [x] Run `pnpm test`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and CDK synth. Resolve failures caused by this feature.
- [x] In dev, the signup and password-reset email flows were exercised end-to-end, including delivered messages, email verification and password change.
- [ ] Verify two-device signup/reset, import, synchronization, sign-out and deletion, including old shared links, anonymous migration, offline failures and large drafts. Enable production UI only after checks pass.
  - On 2026-12-16, dev checks covered two-session language synchronization, account shortcut/settings import, a 466 KB draft round trip, offline error reporting, sign-out and completion of disposable-account deletion. The other release scenarios still need verification.
  - On 2026-12-16, the owner requested production enablement while deferring monitoring; remaining unchecked release checks are not yet verified.

**Test approach:** Record command results and manual dev-environment outcomes in the implementation handoff; inspect synthesized resources and verify actual SES delivery without production credentials in tests.
