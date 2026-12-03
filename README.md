# Gym app

Ebbe's gym app. Same stack as [eloenborg/dashboard](https://github.com/eloenborg/dashboard): plain HTML, CSS and JavaScript, no build step, a PWA you can add to your phone's home screen, published by GitHub Pages.

**The code is public. The data is private.** Your data lives in a "Gym app data" folder on your Google Drive. Only your own gateway script can reach that folder. A visitor without your key sees an empty app.

Live app (after Pages is turned on, see below): https://eloenborg.github.io/gymapp/

## Set up the data on Google Drive

This takes about 10 minutes, once. It makes a small script in your Google account (the same account as the dashboard), the **gateway**. It is the only way into your gym data, for the app and for Claude.

Google limits it to **Drive only, and only the files it makes itself**: the "Gym app data" folder and what is inside it. It can't see the rest of your Drive, including the dashboard's folder. It has no access to Gmail and no access to Calendar.

1. Go to https://script.google.com and click **New project**. Name it `Gym app gateway`.
2. **Project Settings** (gear on the left): tick **Show "appsscript.json" manifest file in editor**.
3. In the **Editor**:
   - `appsscript.json`: replace everything with [gateway/appsscript.json](gateway/appsscript.json).
   - `Code.gs`: replace everything with [gateway/gateway.gs](gateway/gateway.gs).
   - **Save**.
4. Choose `setup` in the function menu and click **Run**. Approve the permissions (**Advanced**, **Go to Gym app gateway**). The list should hold only: *see and manage the Drive files you use with this app* and *connect to an external service*. If it asks for more than that, stop.
5. The log shows the **APP KEY** and the **CLAUDE KEY**. Run `setup` again any time to see them.
6. **Deploy**, **New deployment**, **Web app**. Execute as **Me**, access **Anyone**. Copy the **Web app URL** (it ends in `/exec`).

### Connect the app

On each device, open the app and go to **Settings**. Paste the Web app URL and the **APP KEY**, then tap **Save and test**. Use the app key here, never the Claude key.

## Let Claude reach the data (optional)

In https://claude.ai/code, add a cloud environment named `Gym app`:
- Network access **Custom**: allow `script.google.com` and `script.googleusercontent.com` (and the default package managers).
- Environment variables:
  ```
  GYMAPP_GATEWAY_URL=<the Web app URL>
  GYMAPP_GATEWAY_KEY=<the CLAUDE KEY>
  ```

If a key leaks: in the gateway, run `newKeysAndForgetOld`, then put the new keys back on your devices and in the environment.

## Publish with GitHub Pages

Once, in the repo on GitHub: **Settings**, **Pages**, Source: **GitHub Actions**. After that, every push to `main` is checked by `node tests/run.mjs` and then published in about a minute.

## Working on it

```
node tests/run.mjs      # must end with "0 failed"
node tools/bump.mjs     # raise the version in every push
```
