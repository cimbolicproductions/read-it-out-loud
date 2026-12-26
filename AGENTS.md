# Read It Out Loud

- Serve the repo over HTTP with `python -m http.server 8000`. GitHub Pages publishes the repository root from `main`. There is no build step or app backend.
- `script.js` owns Say it dictation, device-voice playback, and the shared text box and controls. `natural-voice.mjs` handles the default Heart voice. Start model downloads during input or playback and keep synthesis browser-side.
- `pronunciation.mjs` provides context-dependent phonetics for Heart. Keep the original word in HeadTTS subtitles so word timing and displayed spelling stay aligned.
- The HeadTTS browser modules and license in `vendor/headtts/` come from `@met4citizen/headtts@2.0.0`. Keep its worker scripts on the same origin. Set synthesis speed with `engine.setup({ speed })` before calling `synthesize()`; this worker overwrites per-request speeds.
- Verify the affected flow in Chrome with actual playback and word highlights. For speech changes, also check that Stop clears pending playback and switching engines preserves the editable transcript.
