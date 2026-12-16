# MeetMate

Live meeting assistant. It transcribes the call and suggests answers based on **your own MoveInSync knowledge pack**.

- **Online calls (Meet / Teams / Zoom in Chrome):** Chrome extension side panel, captures the meeting tab's audio.
- **Onsite meetings:** same extension with **Mic** mode on a laptop, or the phone web app (Mic only).

Keys, knowledge pack and call history stay in your browser. Call audio goes to Deepgram (speech-to-text) and the text goes to Claude.

## Install on laptop (Chrome extension)
1. Unzip `meetmate-extension.zip`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick the unzipped folder.
3. Click the MeetMate icon (pin it), and the side panel opens.
4. ⚙ Settings: paste your **Claude API key** (console.anthropic.com) and **Deepgram key** (console.deepgram.com).
5. Knowledge → **Import pack** → choose `moveinsync-pack.json`.
6. In a meeting tab: **Meeting tab** mode → **Start**. Onsite: **Mic (onsite)** → **Start**.
   The first time you use the mic, a tab opens asking you to allow it.

Pop-out: opens a small always-on-top window. It does not appear if you share **only the meeting tab**; it **does** appear if you share your whole screen.

## Phone (onsite)
Host `dist/web` on any HTTPS site (e.g. GitHub Pages), open it in Chrome/Safari on the phone, "Add to Home screen",
add your keys, import the pack file, choose Mic, Start. The pack is never put on the website; you import it on the phone.

## Refresh the knowledge
Ask Claude: "refresh my MeetMate pack". It reads your office Gmail and Drive and gives you a new `moveinsync-pack.json` to import.

## Developer
```
npm install
npm test        # unit tests
npm run build   # dist/extension + dist/web
npm run e2e     # full flow with fake mic, mocked Deepgram and Claude
```
Pack files are git-ignored because they contain company data.
