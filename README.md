# 🗣️ Read It Out Loud!

A free, kid-friendly web app. A child types **any word or sentence** and the app reads it out loud in a friendly, natural voice — with each word lighting up as it's spoken.

No sign-up. No cost. No servers. It runs entirely in the browser using the built-in **Web Speech API**, so there's nothing to install and no API keys to manage.

> **[▶️ Live demo](#-put-it-online-free-github-pages)** — see below to publish your own copy for free in ~2 minutes.

---

## ✨ Features

- **Type anything** — a single word or a whole sentence.
- **Reads out loud** using the device's built-in text-to-speech voices.
- **Words light up** right where you typed them, one at a time as they're read. Great for early readers learning to follow along.
- **A space dinosaur does the reading.** Its mouth moves with each word.
- **Auto-picks the most natural voice** available, and lets you choose a different one.
- **Speed buttons:** Slow, Normal and Fast, with 1, 2 or 3 footprints for children who can't read yet.
- **Tap-to-try example phrases** for kids who can't type much yet.
- **Big buttons** that stay on screen on tablets and phones, even with long text.
- **Needs no account.** Offline playback can use a voice installed on your device.

## 🎈 How to use

1. Open the app.
2. Type a word or sentence in the dinosaur's speech bubble (or tap an example).
3. Press the yellow **Read it!** button (or just hit **Enter**).
4. Watch the words light up as they're read. Press **Stop** any time.

### 🎙️ Say it

Tap **Say it**, allow microphone access, and say a word or sentence. The words
appear in the box as you speak. You can fix any word before pressing **Read it!**
to hear what's in the box. Tap **Say it** again or press **Stop** to finish listening.

Dictation works best in Chrome. It uses the browser's built-in speech recognition,
which may send audio to the browser's speech service and require an internet
connection. The app itself does not store or send microphone audio. You can
always type your words instead.

## 🔊 Getting the most natural voice

**Heart (natural)** is selected by default on computers with a supported graphics
card. Without one, each reading takes about 11 seconds to start, so the page starts
with a browser voice and nothing downloads. Heart stays in the Voice menu. It reads
English with Kokoro speech and highlights each word using the model's timings.
The first use downloads the voice and its playback engine: about 330 MB on a
computer with a supported graphics card, or about 100 MB without one. The browser
keeps it, so later visits start much faster. While it downloads, a little T. rex
walks the voice across the page, and your best browser voice does the reading.
Heart takes over on the first reading after it arrives. The download starts when you
first type, dictate or tap Read it, never just from opening the page.

Once Heart is saved, it starts when the page opens and quietly practices one
sentence, so readings begin in about a second. Synthesis runs in
your browser, and typed text stays on your device when using Heart. The Voice
menu also offers your browser voices.

Heart uses the surrounding words to help pronounce common spellings like
“read,” “wind,” and “live.” The text box and highlights keep the original spelling.

Heart uses the MIT-licensed [HeadTTS 2.0.0](https://github.com/wasya-co/head_tts),
the [Apache-2.0 Kokoro model](https://huggingface.co/met4citizen/Kokoro-82M-v1.0-ONNX-HeadTTS)
and [Transformers.js](https://github.com/huggingface/transformers.js).
The HeadTTS browser modules are bundled with their license. The dictionary and
engine assets download on demand.

Available browser voices vary by device and operating system:

- **Google Chrome / Microsoft Edge (desktop):** include "Google" and "Natural/Neural" voices. The online Google voices don't report word timings, so the app doesn't pick them for you when another English voice is there.
- **Safari on Mac / iPhone / iPad:** Siri-based voices sound very natural.
- **Android:** Google's voices are built in and sound great.

The app automatically selects the best voice it can find. You can pick a different one from the **Voice** menu. On some devices you can download extra "enhanced/natural" voices in your system settings (e.g. *Settings → Accessibility → Spoken Content → Voices*), and they'll show up in the menu.

> Note: some voices, including those in Chrome on Android, don't report which word they are on. The app then estimates the timing and learns each voice's pace, so words still light up, but a word can light a little early or late.

## 🖥️ Run it locally

It's just static files, so you can simply **double-click `index.html`** to open it in your browser.

For a proper local server (recommended, avoids any browser quirks):

```bash
# Python 3
python -m http.server 8000
# then open http://127.0.0.1:8000
```

## 🚀 Put it online free (GitHub Pages)

1. Create a new repository on GitHub and push these files to it (see below).
2. On GitHub, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Choose branch **`main`** and folder **`/ (root)`**, then **Save**.
5. Wait ~1 minute. Your app is live at:
   `https://<your-username>.github.io/<your-repo-name>/`

That's it — share the link with anyone.

### Pushing to GitHub

```bash
git init
git add .
git commit -m "Read It Out Loud! — a kid-friendly text-to-speech app"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```

## 🧩 Project structure

```
index.html    # the page and layout
styles.css    # layout and colors
DESIGN.md     # what the page should look like, and why
script.js     # dictation, playback, voice picking, word highlighting
natural-voice.mjs # on-device Heart synthesis and timing
```

## 🛠️ Customizing

- **Change the example phrases:** edit the `.chip` buttons in `index.html`.
- **Change colors:** edit the CSS variables at the top of `styles.css` (`--sky`, `--voice`, etc.). Read `DESIGN.md` first.
- **Tune voice selection:** edit `scoreVoice()` in `script.js` to prefer different voices.
- **Change default speed:** edit `selectedRate` in `script.js` (and which speed button has `aria-pressed="true"` in `index.html`).

## ♿ Accessibility

- Large fonts and touch targets.
- High-contrast colors.
- Keyboard friendly (Enter to read).
- Respects `prefers-reduced-motion`.

## 📄 License

[MIT](LICENSE) — free to use, change, and share.
