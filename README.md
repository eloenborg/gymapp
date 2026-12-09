# Gym app

Ebbe's gym app. Same stack as [eloenborg/dashboard](https://github.com/eloenborg/dashboard): plain HTML, CSS and JavaScript, no build step, a PWA you can add to your phone's home screen, published by GitHub Pages.

**The code is public. The data is private.** Your data lives in a "Gym app data" folder on your Google Drive. Only your own gateway script can reach that folder. A visitor without your key sees an empty app.

Live app (after Pages is turned on, see below): https://eloenborg.github.io/gymapp/

## What it does

A phone app for two people training together, often with a personal trainer.

- **Train**: shows the next program with a Start button, a "Live session with trainer" button, and your programs.
- **Today's training**: a white page with one large machine photo per exercise. Both people's weights and set dots sit on the photo. Tap a weight to change it, tap a dot when a set is done, and tap the photo for the machine's how-to video.
- **Live session with trainer**: build the workout as you go. Pick the next machine from a photo grid, then save each set with weight and reps for both of you. It shows what you did last time on that machine. Save the session as a program with the bookmark button.
- **Rest timers**: one box per person, in their colour, at the bottom of both training screens. Full with a green edge means ready. Tap it after a set: it empties and fills up again while it counts down, then gets the green edge back, vibrates and beeps. Tapping a running timer shows Reset and Cancel for 3 seconds, so a stray tap does nothing. 1:00 by default; the clock button changes it in 15-second steps.
- **Log**: past sessions by date, and each person's weights per machine over time.
- **Measures per machine**: each machine logs the numbers that make it harder or easier, picked from a list (weight, reps, distance, time, level, damper, bar height, incline, speed, calories) or named freely. Rowing and the cross trainer show pace per 500 m. Every number can be typed or stepped with − / +.
- **Settings per machine**: things that only fit the machine to your body (seat height, leg pad), remembered per person.
- **Machine settings**: seat height, leg pad, bar height and so on, kept for each of you and shown while you train.
- **Machines**: a searchable photo archive of every machine and exercise, filtered by category. Add your own with the camera button.
- **Program builder**: name, who made it (one of you or the trainer), and the machines in order (drag to reorder).

The design came from a separate Claude conversation. The design files are kept in the private Claude project, not in this public repo.

## Machine photos are private

The Gym80 photos belong to Gym80 and must not be published, and this repo and the live app are public. So **no photos are in this repo**. `data/catalog.json` lists the 58 machines (names, categories, how-to links and photo file names), and the photos go to the "Machine photos" folder on your Google Drive:

1. In the app: **Settings → Add the Gym80 catalogue**.
2. **Settings → Add photos**, and pick all the photo files (`g80_3016.jpg` and so on, plus the cardio and functional ones). Each file is matched to its machine by name.

Two Wikimedia photos need a credit (the ski machine and the plank). The app shows it on the photo.

## Set up the data on Google Drive

This takes about 10 minutes, once. It makes a small script in your Google account (the same account as the dashboard), the **gateway**. It is the only way into your gym data, for the app and for Claude.

Google limits it to **Drive only, and only the files it makes itself**: the "Gym app data" folder and what is inside it (your data file, daily backups, and the "Machine photos" folder). It can't see the rest of your Drive. It can't see the rest of your Drive, including the dashboard's folder. It has no access to Gmail and no access to Calendar.

1. Go to https://script.google.com and click **New project**. Name it `Gym app gateway`.
2. **Project Settings** (gear on the left): tick **Show "appsscript.json" manifest file in editor**.
3. In the **Editor**:
   - `appsscript.json`: replace everything with [gateway/appsscript.json](gateway/appsscript.json).
   - `Code.gs`: replace everything with [gateway/gateway.gs](gateway/gateway.gs).
   - **Save**.
4. Choose `setup` in the function menu and click **Run**. Approve the permissions (**Advanced**, **Go to Gym app gateway**). The list should hold only: *see and manage the Drive files you use with this app* and *connect to an external service*. If it asks for more than that, stop.
5. The log shows the **APP KEY** and the **CLAUDE KEY**. Run `setup` again any time to see them.
   If the log says "Google Drive API has not been used in project … or it is disabled": click the link in the message, click **Enable**, wait a minute, and run `setup` again. (The `appsscript.json` from this repo normally switches it on for you.)
6. **Deploy**, **New deployment**, **Web app**. Execute as **Me**, access **Anyone**. Copy the **Web app URL** (it ends in `/exec`).

### Connect the app

On each phone, open the app, tap the gear on the Train tab to open **Settings**, paste the Web app URL and the **APP KEY**, and tap **Save and test**. Use the app key here, never the Claude key. Both phones then share programs, the log and the photos.

If you set up the gateway before machine photos were added: paste the new [gateway/gateway.gs](gateway/gateway.gs) into `Code.gs`, save, then **Deploy**, **Manage deployments**, edit (pencil), Version **New version**, **Deploy**. The address stays the same.

## Let Claude reach the data (optional)

In https://claude.ai/code, add a cloud environment named `Gym app`:
- Network access **Custom**: allow `script.google.com` and `script.googleusercontent.com` (and the default package managers).
- Environment variables:
  ```
  GYMAPP_GATEWAY_URL=<the Web app URL>
  GYMAPP_GATEWAY_KEY=<the CLAUDE KEY>
  ```

Then, in a Claude session on this repo, you can say for example: "Here's a routine I found: <link>. Make it a program in my gym app using the machines at my gym." Claude reads your machines, matches the exercises, and adds the program.

If a key leaks: in the gateway, run `newKeysAndForgetOld`, then put the new keys back on your devices and in the environment.

## Publish with GitHub Pages

Once, in the repo on GitHub: **Settings**, **Pages**, Source: **GitHub Actions**. After that, every push to `main` is checked by `node tests/run.mjs` and then published in about a minute.

## Working on it

```
node tests/run.mjs      # must end with "0 failed"
node tools/bump.mjs     # raise the version in every push
```
