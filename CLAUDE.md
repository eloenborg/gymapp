# Ebbe's gym app: instructions for Claude

Read this at the start of every session.

## What this is

- Ebbe's gym app. It is built on the same stack as his dashboard (github.com/eloenborg/dashboard), so when you need a ready-made piece, look there first.
- Plain HTML, CSS and JavaScript modules. No build step, no packages, no framework.
- A PWA: it can be added to the home screen and opens offline after one visit. It needs a proper phone layout and a proper desktop layout.
- Live at https://eloenborg.github.io/gymapp/ (GitHub Pages). Every push to `main` is checked by `tests/run.mjs` and published by `.github/workflows/pages.yml`.
- What the app should do for training is still to be decided with Ebbe. The log screen is a placeholder that proves the data path works end to end.

## Rules for a public repo

- The repo is **public**. Never commit personal data: no workouts, body measurements, exports, screenshots of his data, or real gateway addresses or keys. `.gitignore` and a check in `tests/run.mjs` help, but you are the main safeguard.
- Sample data in code or tests must be made up and neutral.

## Ebbe's data: Google Drive only

- His data lives in the "Gym app data" folder on his Google Drive. It is reached only through his own gateway script (`gateway/gateway.gs`) in his Google account.
- The gateway is **Drive-only by his choice**: scopes `drive.file` and `script.external_request`, and nothing else. **Never add Gmail, Calendar or any other Google scope.** `tests/run.mjs` enforces this.
- The app (`js/data.js`) keeps a device copy in IndexedDB and syncs through the gateway with the APP key. The gateway address and key are stored per device in localStorage (`gymapp.gateway`), never with the data.
- In a session, reach the data with `node tools/data.mjs ping|pull|push` (CLAUDE key from `GYMAPP_GATEWAY_URL` / `GYMAPP_GATEWAY_KEY`). It writes to `~/gymapp-data`, outside the repo.
- Data is a flat set of items `{ id, kind, updatedAt, ... }`. The newer `updatedAt` wins. To delete, write a tombstone `{ id, kind, deleted: true }`.

## Publishing a change

1. Make the change.
2. `node tests/run.mjs`: must end with "0 failed".
3. `node tools/bump.mjs`.
4. Commit with a message that says what changed for Ebbe, then `git push origin HEAD:main`. Never force-push.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `js/app.js` | The screens (log placeholder, Settings), styles and shell. |
| `js/data.js` | Data, the device copy, and syncing through the gateway. |
| `js/update.js`, `sw.js`, `js/version.js` | Offline support, the version, and Force update. |
| `js/theme.js` | Dark, light or auto, per device. |
| `js/config.js` | Repo name, owner, time zone. |
| `gateway/` | The Drive-only gateway. Ebbe pastes it into Apps Script. |
| `tools/data.mjs`, `tools/bump.mjs` | Claude's door to the data; the version bump. |
| `tests/run.mjs`, `tests/fake-google.mjs` | Required checks, with a stand-in for Google Drive. |
