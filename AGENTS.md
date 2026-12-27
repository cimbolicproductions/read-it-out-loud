# Read It Out Loud

- Serve the repo over HTTP with `python -m http.server 8000`. GitHub Pages publishes the repository root from `main`. There is no build step or app backend.
- `script.js` owns Say it dictation, device-voice playback, and the shared text box and controls. `natural-voice.mjs` handles the Heart voice. Start a model download only on input or playback, never on opening the page. A voice that is already saved does start on opening (`checkDelivery`). Keep synthesis browser-side.
- Heart is the default only with a supported graphics card, because each reading takes about 11 seconds to start without one. Everyone else starts on a browser voice (`defaultVoice` in `script.js`), and nothing downloads until they pick Heart.
- A voice that reports word timings highlights exactly. For one that does not, such as Chrome on Android, `estimatePace` in `script.js` estimates each word and learns the voice's pace. The first real report turns the estimate off.
- Prefer a default browser voice that reports word timings. On 2026-12-26 Chrome's online Google voices reported none, so `scoreVoice` gives them no bonus. Playwright hides those voices unless `--disable-extensions` and `--disable-component-extensions-with-background-pages` are removed.
- While Heart downloads, the best browser voice reads (`isWaitingForDownload`). A reading keeps the voice it started with. If Heart cannot load, the page stays on the browser voice until someone picks Heart again, so taps never repeat a huge download.
- `prepareHeart` reads one practice sentence that is never played. It makes the first reading about a second faster and proves the voice works before the page switches to it.
- The first visit is a long download, so the wait is part of the design. See "The wait" in `DESIGN.md`. The trail must show real progress only. Play no sound, light no word and move no mouth until the words are read. Humming during the wait seemed like broken reading and was removed.
- Graphics cards need the full size `fp32` model (325 MB). On 2026-12-26 the `fp16` file played silence and `q8f16` never finished a sentence. Listen to or measure the sound before trying a smaller one.
- HeadTTS quits 10 seconds after its last progress report, which is shorter than some computers need to start the engine. `prepareHeart` keeps it waiting, and `heart-worker.mjs` reports real failures at once. Test voice changes with an empty browser profile, because a saved voice hides both problems.
- `pronunciation.mjs` provides context-dependent phonetics for Heart. Keep the original word in HeadTTS subtitles so word timing and displayed spelling stay aligned.
- Read `DESIGN.md` before changing how the page looks. Outer space, dinosaurs and rocks were asked for by the owner.
- `#reading` is an invisible copy of the text box. It sizes the bubble and says where to put the yellow mark, so it must keep the same type styles as `#text`. Do not split it into elements per word; that shifts the letters.
- Raise the `?v=` numbers in `index.html` when `styles.css` or `script.js` changes.
- The HeadTTS browser modules and license in `vendor/headtts/` come from `@met4citizen/headtts@2.0.0`. Keep its worker scripts on the same origin. Set synthesis speed with `engine.setup({ speed })` before calling `synthesize()`; this worker overwrites per-request speeds.
- Verify the affected flow in Chrome with actual playback and word highlights. For speech changes, also check that Stop clears pending playback and switching engines preserves the editable transcript.
