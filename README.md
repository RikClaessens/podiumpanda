# PodiumPanda

**Make room for music.** PodiumPanda helps orchestras and ensembles prepare concerts together, with a shared workspace and handy tools for musicians.

[Open PodiumPanda](https://podiumpanda.com)

## Plan together

Create a group, add your players and organize multiple concerts in one place. Share a link with your ensemble—no accounts needed.

- **Setlists:** plan the music for each concert, including parts and links to recordings.
- **Preferences and assignments:** collect players' preferences and decide who plays each part.
- **Stage plans:** arrange chairs, stands and instruments on editable floorplans, and export them as images.
- **Run sheets:** plan a concert with dated, movable sections, automatically time-ordered items and practical details; share a separate read-only, mobile-friendly and printable view. Older sections without a date remain available to edit.
- **Live time marker:** on each section's date, a marker appears after its latest started item, including in overlapping sections; undated sections have no marker.
- **Stage planner:** design and save a floorplan on this device, then copy it into a concert in a locally opened group.
- **Run sheet app:** edit a draft on this device, load a concert run sheet, or replace a concert run sheet with the saved draft.
- **Concert guests:** add players for a single concert without changing the group roster.
- **Music player:** listen to supported YouTube and Spotify links in the app, or open other links externally.

Changes are shared with the group, and the latest shared edit can be undone. Anyone with the group link can view and edit its contents, so share it carefully; links cannot currently be revoked or rotated.

Read-only concert links, including existing run sheet links, provide access to the run sheet, setlist details and music links, floorplans, players and assignments. Preferences are not included. Anyone with the link can share it further; read-only links cannot currently be revoked or rotated.

## Tools for musicians

- **Metronome:** set the tempo and time signature, adjust subdivisions, or tap a tempo.
- **Tuner:** check a sustained note with your microphone, see how sharp or flat it is, and choose a reference pitch and instrument. Audio stays on your device.
- **Tone generator:** play a tone, adjust its frequency, waveform, volume and balance, and step between notes. It uses the tuner's saved instrument and reference pitch.
- **Transposition:** select a note on a marimba-style keyboard and convert it between instruments, with octave labels and concert pitch. Custom intervals support other instruments.
- **Wheel of fortune:** enter your own options and spin to choose one at random, with an optional click sound. Your entries, sound setting and last result are saved on this device.

Start tones at a low volume and avoid prolonged or loud playback. The tuner requires microphone permission and a supported browser on HTTPS or localhost.

## Made for your ensemble

PodiumPanda is available in English and Dutch, with light and dark themes. Group shortcuts and your preferences can be remembered in your browser. Clearing browser storage removes those shortcuts, not the shared groups or concerts.

Have an idea? Tap the feedback bubble in the bottom-right corner to send the panda a tip, optionally with your name and email address.

The Spotify icon is from [Simple Icons](https://simpleicons.org/) (CC0 1.0).

## Development

Use Node.js 26 (see `.nvmrc`) and the pnpm version specified in `package.json`. Run
`pnpm install --frozen-lockfile`, then `pnpm dev` to start the app. Run `pnpm build` and
`pnpm check` to verify changes.

TypeScript 7 uses a native compiler; VS Code users can enable its language support with the
[TypeScript 7 extension](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview).
