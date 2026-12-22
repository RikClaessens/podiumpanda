# PodiumPanda

**Make room for music.** PodiumPanda helps orchestras and ensembles prepare concerts together, with a shared workspace and handy tools for musicians.

[Open PodiumPanda](https://podiumpanda.com)

## Plan together

Create a group, add your players and organize multiple concerts in one place. Share a link with your ensemble—no accounts needed.

- **Setlists:** plan the music for each concert, including reorderable parts and links to recordings.
- **Preferences and assignments:** collect players' preferences and decide who plays each part.
- **Stage plans:** arrange chairs, stands and instruments on editable floorplans, and export them as images.
- **Run sheets:** plan a concert with dated, movable sections, automatically time-ordered items and practical details; share a separate read-only, mobile-friendly and printable view. Older sections without a date remain available to edit.
- **Helping hands:** add volunteer roles and target numbers to run sheet items. Share a separate sign-up link so people can enter their name and choose roles; targets do not close sign-ups. Organizers can edit roles and names in the run sheet.
- **Live time marker:** on each section's date, a marker appears after its latest started item, including in overlapping sections; undated sections have no marker.
- **Stage planner:** design and save an online draft, then copy it into a concert in a locally opened group.
- **Run sheet app:** edit an online draft, load a concert run sheet, or replace a concert run sheet with the saved draft.
- **Concert guests:** add players for a single concert without changing the group roster.
- **Music player:** add multiple music links to a piece, listen to supported YouTube and Spotify links in the app, or open other links externally.

Changes are shared with the group, and the latest shared edit can be undone. A group edit link grants access to view and edit its contents, so share it carefully. A separate group view-only link gives access to the group overview and all current and future concerts without editing access. Group links cannot currently be revoked or rotated.

Read-only concert links, including existing run sheet links, provide access to the run sheet, setlist details and music links, floorplans, players and assignments. Preferences are not included. Anyone with the link can share it further; read-only links cannot currently be revoked or rotated.

Helping hands names are visible to anyone with a read-only concert link or the helping hands link. Anyone with the helping hands link can change any person's sign-ups, but cannot edit the concert. Volunteers do not need an account or a saved browser identity. Share links carefully: they cannot currently be revoked or rotated.

## Accounts and drafts

Accounts are optional. Shared group and concert links keep their existing permissions and continue to work without signing in. Signing in saves visited shortcuts, preferences and standalone drafts to your account so they can be reopened on another device. Importing browser data is opt-in; existing account values take precedence and source data is retained.

Standalone drafts are saved online only after the server confirms the save; offline edits are not queued. Without an account, a random owner credential stays in this browser's storage. Clearing that storage or losing the device makes its anonymous drafts inaccessible. Sign in and import them to preserve cross-device access.

Account deletion removes personal account records and all draft versions, but does not remove shared groups or concerts. The DynamoDB table is retained for recovery with seven days of point-in-time recovery. Because shared and personal records use that same table, a backup restore may temporarily reintroduce deleted personal records during that seven-day window.

## Tools for musicians

- **Metronome:** set the tempo and time signature, adjust subdivisions, or tap a tempo.
- **Tuner:** check a sustained note with your microphone, see how sharp or flat it is, and choose a reference pitch and instrument. Audio stays on your device.
- **Decibel meter:** estimate sound pressure on a 30–120 dB SPL scale and rolling graph after calibrating against a trusted sound level meter. The calibration is saved in this browser; recalibrate if the microphone or gain changes. The last reading and graph hold for three seconds when the signal drops below the meter's silence threshold. The scale is not a guarantee of your microphone's measuring range, and overloaded readings are flagged. Audio stays on your device.
- **Tone generator:** play a tone, adjust its frequency, waveform, volume and balance, and step between notes. It uses the tuner's saved instrument and reference pitch.
- **Transposition:** select a note on a marimba-style keyboard and convert it between instruments, with octave labels and concert pitch. Custom intervals support other instruments.
- **Wheel of fortune:** enter your own options and spin to choose one at random, with an optional click sound. Your entries, sound setting and last result are saved on this device.

Start tones at a low volume and avoid prolonged or loud playback. The tuner and decibel meter require microphone permission and a supported browser on HTTPS or localhost.

## Made for your ensemble

PodiumPanda is available in English and Dutch, with light and dark themes. Without an account, shortcuts and preferences are remembered in your browser; an account syncs them to your profile. Clearing browser storage removes anonymous shortcuts and can make anonymous drafts inaccessible, not the shared groups or concerts.

Have an idea? Tap the feedback bubble in the bottom-right corner to send the panda a tip, optionally with your name and email address.

The Spotify icon is from [Simple Icons](https://simpleicons.org/) (CC0 1.0).

## Development

Use Node.js 26 (see `.nvmrc`) and the pnpm version specified in `package.json`. Run
`pnpm install --frozen-lockfile`, then `pnpm dev` to start the app. Run `pnpm build` and
`pnpm check` to verify changes.

TypeScript 7 uses a native compiler; VS Code users can enable its language support with the
[TypeScript 7 extension](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview).

Anonymous app use works with `pnpm dev`. To test accounts locally, point `PODIUMPANDA_API_URL`
at the development CloudFront API and set `VITE_ACCOUNTS_ENABLED=true`; do not point local account
tests at production. The account UI is hidden by default. Localhost is allowed for development;
for a hosted development frontend, set `accountDevOrigin` to its exact HTTPS origin.

Account rollout:

1. Deploy `PodiumPanda-Feedback` in `eu-west-1`, then verify the `podiumpanda.com` SES identity
   and DKIM records. Confirm SES sending access, sandbox restrictions, quotas and delivery.
2. Deploy the dev stack with accounts disabled first. After validating its API and data resources,
   build with `VITE_ACCOUNTS_ENABLED=true` and deploy `PodiumPanda-dev` with
   `-c stage=dev -c accountsEnabled=true -c accountDevOrigin=<dev-frontend-origin>`, where
   `accountDevOrigin` is the exact HTTPS origin serving the frontend. The `accountsEnabled`
   context controls Cognito registration; the Vite flag controls whether the frontend exposes the
   account UI.
3. Before production, review real email delivery, monitoring and the complete two-device, import,
   sharing, draft, sign-out and deletion flows. Track any release checks explicitly deferred by the
   owner in the account task list.

For GitHub Actions deployments, set the `ACCOUNTS_ENABLED` environment variable to `true` or
`false` separately for each GitHub environment. It controls both the frontend build and Cognito
registration and defaults to `false` when unset. When enabling dev accounts, also set the dev
environment variable `ACCOUNT_DEV_ORIGIN` to the exact HTTPS frontend origin. These settings must
be in place before the next deployment to avoid disabling accounts again.

Example (replace `<dev-profile>` with the authorized AWS profile):

```sh
pnpm cdk deploy PodiumPanda-Feedback --profile <dev-profile> -c stage=dev
VITE_ACCOUNTS_ENABLED=false pnpm build
pnpm cdk deploy PodiumPanda-dev --profile <dev-profile> -c stage=dev -c accountsEnabled=false --require-approval never
VITE_ACCOUNTS_ENABLED=true pnpm build
pnpm cdk deploy PodiumPanda-dev --profile <dev-profile> -c stage=dev -c accountsEnabled=true -c accountDevOrigin=https://dulpdg2xmot4c.cloudfront.net --require-approval never
VITE_ACCOUNTS_ENABLED=true pnpm build
pnpm cdk deploy PodiumPanda-prod --profile <prod-profile> -c stage=prod -c accountsEnabled=true --require-approval never
```

For rollback, rebuild and deploy with `VITE_ACCOUNTS_ENABLED=false` first, then deploy the relevant
stack with `-c accountsEnabled=false` to stop new registrations. This leaves existing account
resources and data retained; do not delete the retained user pool, DynamoDB table or draft bucket.
Monitor Cognito, SES, Lambda, DynamoDB, S3 and SQS usage, and configure alarms for ongoing account
costs and cleanup failures.
