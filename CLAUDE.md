# Ebbe's gym app: instructions for Claude

Read this at the start of every session.

## What this is

- Ebbe's gym app. It is built on the same stack as his dashboard (github.com/eloenborg/dashboard), so when you need a ready-made piece, look there first.
- Plain HTML, CSS and JavaScript modules. No build step, no packages, no framework.
- A PWA: it can be added to the home screen and opens offline after one visit. It needs a proper phone layout and a proper desktop layout.
- Live at https://eloenborg.github.io/gymapp/ (GitHub Pages). Every push to `main` is checked by `tests/run.mjs` and published by `.github/workflows/pages.yml`.
- What it does: Ebbe (and whoever trains with him) logs sessions live at the gym, often with a trainer calling the exercises; plans routines; keeps a library of the machines in his gym with photos; and sees progress (frequency, per-exercise charts per person).
- The model is described at the top of `js/gym.js` (person, equipment, exercise, routine, session, set). Sets are separate items so two phones can log the same session at once.

## Rules for a public repo

- The repo is **public**. Never commit personal data: no workouts, body measurements, exports, screenshots of his data, or real gateway addresses or keys. `.gitignore` and a check in `tests/run.mjs` help, but you are the main safeguard.
- Sample data in code or tests must be made up and neutral.

## Ebbe's data: Google Drive only

- His data lives in the "Gym app data" folder on his Google Drive. It is reached only through his own gateway script (`gateway/gateway.gs`) in his Google account.
- The gateway is **Drive-only by his choice**: scopes `drive.file` and `script.external_request`, and nothing else. **Never add Gmail, Calendar or any other Google scope.** `tests/run.mjs` enforces this.
- The app (`js/data.js`) keeps a device copy in IndexedDB and syncs through the gateway with the APP key. The gateway address and key are stored per device in localStorage (`gymapp.gateway`), never with the data.
- In a session, reach the data with `node tools/data.mjs ping|pull|push` (CLAUDE key from `GYMAPP_GATEWAY_URL` / `GYMAPP_GATEWAY_KEY`). It writes to `~/gymapp-data`, outside the repo.
- Data is a flat set of items `{ id, kind, updatedAt, ... }`. The newer `updatedAt` wins. To delete, write a tombstone `{ id, kind, deleted: true }`.
- Machine photos are files in "Machine photos" inside the data folder (`filePut`/`fileGet`). An equipment item's `photo` is the Drive file id. `node tools/data.mjs photos` downloads them all to `~/gymapp-data/photos/` so you can look at them.

## Building a routine Ebbe found online

1. Read the routine (WebFetch the link he gives).
2. `node tools/data.mjs pull` and `node tools/data.mjs photos`; look at each machine photo and name.
3. Match each exercise to a machine he has (or a free-weight/bodyweight alternative), reusing existing exercise items where they fit; make new exercise items with `equipmentId` where needed.
4. Push one `routine` item with `steps: [{ exerciseId, sets, reps, weight, seconds, rest, note }]`, `source` = the link, `notes` = what you swapped and why.
5. Tell him what you matched and what had no machine. Nothing from his data goes in the repo.

## Publishing a change

1. Make the change.
2. `node tests/run.mjs`: must end with "0 failed".
3. `node tools/bump.mjs`.
4. Commit with a message that says what changed for Ebbe, then `git push origin HEAD:main`. Never force-push.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css` | The page frame (top bar, tabs/sidebar, sheet, toast) and all styles. Phone below 900px, computer from 900px. |
| `js/app.js` | The shell: addresses, redraws, taps, forms, tooltips, Settings. |
| `js/gym.js` | The model: item kinds, lists, last time, history, streaks. |
| `js/session.js` | Today, a live session (logger, rest timer, exercise picker), session history. |
| `js/routines.js` | Routines and the routine editor. |
| `js/library.js` | Machines with photos, exercises, the exercise screen with its progress chart. |
| `js/progress.js`, `js/charts.js` | Progress screen; small SVG charts (people colours --s1..--s3 are colour-blind checked). |
| `js/ui.js` | Helpers: sheet, toast, photos (resize, show). |
| `js/data.js` | Data, the device copy, photos, and syncing through the gateway. |
| `js/update.js`, `sw.js`, `js/version.js` | Offline support, the version, and Force update. |
| `js/theme.js` | Dark, light or auto, per device. |
| `js/config.js` | Repo name, owner, time zone. |
| `gateway/` | The Drive-only gateway. Ebbe pastes it into Apps Script. |
| `tools/data.mjs`, `tools/bump.mjs` | Claude's door to the data; the version bump. |
| `tests/run.mjs`, `tests/fake-google.mjs` | Required checks, with a stand-in for Google Drive. |
