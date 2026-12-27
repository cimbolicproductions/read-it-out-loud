import "./vendor/headtts/worker-tts.mjs";

// HeadTTS notices a failed start only by running out of time. Report it right
// away, so the next way of starting the voice gets its turn.
self.addEventListener("unhandledrejection", event => { throw event.reason; });
