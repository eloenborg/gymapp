# Ebbe's gym app: instructions for Claude

Read this at the start of every session.

## What this is

- Ebbe's gym app. It is built on the same stack as his dashboard (github.com/eloenborg/dashboard), so when you need a ready-made piece, look there first.
- Plain HTML, CSS and JavaScript modules. No build step, no packages, no framework.
- A PWA: it can be added to the home screen and opens offline after one visit. Phone first: one column, at most 560px wide, centred on a computer.
- Live at https://eloenborg.github.io/gymapp/ (GitHub Pages). Every push to `main` is checked by `tests/run.mjs` and published by `.github/workflows/pages.yml`.
- What it does: Ebbe and his training partner use it at the gym. Train tab (next program, live session, programs), Today's training (one long white list of machine photos with both people's weights and set dots), Live session with the trainer (pick the next machine, save sets for both), a rest timer per person, Log (sessions, and weights per machine), Machines (photo archive), and a program builder.
- **The design is the reference.** It was made in another Claude conversation; the files are in the Claude project "Gym App" (`design/Main.dc.html` holds every screen and its logic; `design/requirements.md`; `design/handover-README.md`). They are not in this repo because they name the gym and people. Match its look: dark browsing screens (#0E0F11, cards #1A1C20, lime #C8F25A), white training screens, person 1 blue #1D4ED8 and person 2 orange #C2410C (lighter #6EA8FF / #FFA552 on dark), Space Grotesk headings and Inter text, large photos, large touch targets.
- The model is described at the top of `js/gym.js` (person, machine, program, session, set, setup, settings). Sets are separate items so two phones can log the same session at once.
- **Measures vs settings** (Ebbe's rule): a *measure* changes how hard the exercise is and is logged with every set; a *setting* only fits the machine to a body (seat height, leg pad, start width) and is remembered per person. Each machine has `measures`, an ordered list picked from `MEASURES` in `js/gym.js` (weight, reps, distance, time, level, damper, bar height, incline, speed, calories) or a custom `c-…` name (`machine.custom`). The first is the main number. Sets keep weight/reps/dist/secs at the top and the others in `set.x`; program steps keep targets in `step.t`. Pace per 500 m is worked out when both distance and time are logged. Settings are names on the machine; each person's values are a `setup` item.
- One-time data fixes live at the end of `js/gym.js` and run once after the first sync (an item marks them done).

## Rules for a public repo

- The repo is **public**. Never commit personal data: no workouts, body measurements, exports, screenshots of his data, or real gateway addresses or keys. `.gitignore` and a check in `tests/run.mjs` help, but you are the main safeguard.
- Sample data in code or tests must be made up and neutral.
- **No machine photos in the repo, ever.** The Gym80 photos may not be published, and the repo and site are public. They live in "Machine photos" on Drive; `data/catalog.json` has only names, categories, how-to links and the photo file names. `tests/run.mjs` fails if a picture other than the app icons is committed. Two Wikimedia photos need their credit shown (`credit` in the catalogue).

## Ebbe's data: Google Drive only

- His data lives in the "Gym app data" folder on his Google Drive. It is reached only through his own gateway script (`gateway/gateway.gs`) in his Google account.
- The gateway is **Drive-only by his choice**: scopes `drive.file` and `script.external_request`, and nothing else. **Never add Gmail, Calendar or any other Google scope.** `tests/run.mjs` enforces this.
- The app (`js/data.js`) keeps a device copy in IndexedDB and syncs through the gateway with the APP key. The gateway address and key are stored per device in localStorage (`gymapp.gateway`), never with the data.
- In a session, reach the data with `node tools/data.mjs ping|pull|push` (CLAUDE key from `GYMAPP_GATEWAY_URL` / `GYMAPP_GATEWAY_KEY`). It writes to `~/gymapp-data`, outside the repo.
- Data is a flat set of items `{ id, kind, updatedAt, ... }`. The newer `updatedAt` wins. To delete, write a tombstone `{ id, kind, deleted: true }`.
- Machine photos are files in "Machine photos" inside the data folder (`filePut`/`fileGet`). A machine item's `photo` is the Drive file id. `node tools/data.mjs photos` downloads them all to `~/gymapp-data/photos/` so you can look at them (never into the repo).

## Building a program from a routine Ebbe found online

1. Read the routine (WebFetch the link he gives).
2. `node tools/data.mjs pull` (and `photos` if the names are not enough).
3. Match each exercise to a machine item he has; add a `machine` item only for something the gym really has.
4. Push one `program` item: `{ id, kind: 'program', name, author: 'trainer' or a person id, steps: [{ machineId, sets, reps, w: { personId: kg } }] }`.
5. Tell him what you matched and what had no machine. Nothing from his data goes in the repo.

## Publishing a change

1. Make the change.
2. `node tests/run.mjs`: must end with "0 failed".
3. `node tools/bump.mjs`.
4. Commit with a message that says what changed for Ebbe, then `git push origin HEAD:main`. Never force-push.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css` | The page frame (tab bar, sheet, toast) and all styles. |
| `js/app.js` | The shell: addresses, redraws, taps, forms; Settings (people, gym name, catalogue and photo import, Drive). |
| `js/gym.js` | The model: item kinds, lists, last time, weights, trends, the catalogue. |
| `js/home.js` | Train tab (Home) and the program builder. |
| `js/train.js` | Today's training and the live session (white screens). |
| `js/rest.js` | The rest timer per person. |
| `js/log.js` | Log: sessions and per-machine weights. |
| `js/machines.js` | Machine archive, the machine sheet, adding a machine, the machine picker. |
| `js/ui.js` | Helpers: icons, sheet, toast, photos (resize, show). |
| `js/data.js` | Data, the device copy, photos, and syncing through the gateway. |
| `data/catalog.json` | The 58 machines to seed with (no photos). |
| `js/update.js`, `sw.js`, `js/version.js` | Offline support, the version, and Force update. |
| `js/config.js` | Repo name, owner, time zone. |
| `gateway/` | The Drive-only gateway. Ebbe pastes it into Apps Script. |
| `tools/data.mjs`, `tools/bump.mjs` | Claude's door to the data; the version bump. |
| `tests/run.mjs`, `tests/fake-google.mjs` | Required checks, with a stand-in for Google Drive. |
