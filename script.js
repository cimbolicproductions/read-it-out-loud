/* ===========================================================================
   Read It Out Loud! — speech logic
   Uses the browser's built-in Web Speech API (speechSynthesis). No server,
   no API keys, no cost. Voice quality comes from the device's own voices.
   ========================================================================= */

(function () {
  "use strict";

  const synth = window.speechSynthesis;

  // --- Grab the page elements we need ---
  const els = {
    text: document.getElementById("text"),
    speakBtn: document.getElementById("speakBtn"),
    stopBtn: document.getElementById("stopBtn"),
    stage: document.getElementById("stage"),
    reading: document.getElementById("reading"),
    voiceSelect: document.getElementById("voiceSelect"),
    examples: document.getElementById("examples"),
    speedBtns: Array.from(document.querySelectorAll(".speed-btn")),
    noSupport: document.getElementById("noSupport"),
    audioHint: document.getElementById("audioHint"),
  };

  // If the browser has no speech engine, show a friendly message and stop.
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    els.noSupport.hidden = false;
    els.speakBtn.disabled = true;
    return;
  }

  // --- App state ---
  let voices = [];
  let selectedRate = 0.9; // "Normal" by default (gentle pace for young readers)
  let wordSpans = []; // <span> for each word currently on the reading stage
  let resumeTimer = null; // guards against Chrome's ~15s auto-pause bug

  /* -------------------------------------------------------------------------
     DIAGNOSTICS
     Open the page with "?debug" (e.g. .../index.html?debug) to show a little
     black box that reports exactly what the speech engine is doing. Great for
     figuring out "I pressed it but heard nothing" on a specific device.
     ---------------------------------------------------------------------- */
  const DEBUG = /[?&]debug/i.test(location.search);
  let diagEl = null, diagLog = null;

  // A short WebAudio beep — proves whether the browser can output ANY sound.
  // If you hear the beep but not the reading, it's the chosen voice (switch it);
  // if you hear neither, it's system/tab volume or the wrong output device.
  function playBeep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 440;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close(); }, 500);
      diag("beep played (WebAudio) — did you hear it?");
    } catch (e) { diag("beep failed: " + e.message); }
  }

  function diag(msg) {
    if (!DEBUG) return;
    if (!diagEl) {
      diagEl = document.createElement("div");
      diagEl.id = "diag";
      diagEl.style.cssText =
        "position:fixed;left:8px;bottom:8px;z-index:9999;max-width:92vw;background:#000;" +
        "color:#0f0;font:12px/1.45 monospace;padding:8px 10px;border-radius:8px;opacity:.93;";
      const btn = document.createElement("button");
      btn.textContent = "🔔 Beep test (is my audio working?)";
      btn.style.cssText = "display:block;margin:0 0 6px;font:12px monospace;cursor:pointer;";
      btn.addEventListener("click", playBeep);
      diagLog = document.createElement("pre");
      diagLog.style.cssText = "margin:0;max-height:38vh;overflow:auto;white-space:pre-wrap;";
      diagEl.appendChild(btn);
      diagEl.appendChild(diagLog);
      document.body.appendChild(diagEl);
    }
    diagLog.textContent += "[" + new Date().toLocaleTimeString() + "] " + msg + "\n";
    diagLog.scrollTop = diagLog.scrollHeight;
  }
  if (DEBUG) {
    window.addEventListener("error", (e) => diag("JS error: " + e.message));
    diag("Speech supported. Waiting for voices…");
  }

  /* -------------------------------------------------------------------------
     VOICE SELECTION
     scoreVoice() ranks each available voice so we can auto-pick the most
     natural-sounding one. This is the single most impactful knob for the
     "as natural as possible" goal — higher score = friendlier voice.
     ---------------------------------------------------------------------- */
  function scoreVoice(v) {
    const name = (v.name + " " + (v.voiceURI || "")).toLowerCase();
    let score = 0;

    // Prefer voices that match the page language (English here).
    if (v.lang && v.lang.toLowerCase().startsWith("en")) score += 40;
    // US/UK English tend to be the highest quality on most devices.
    if (/en[-_](us|gb)/i.test(v.lang || "")) score += 6;

    // Prefer LOCAL voices: they need no network so they play reliably, and on
    // Mac/iPhone/Android the local voices ARE the natural-sounding ones. On
    // desktop Chrome the "Google" voices are network-based and on Windows they
    // often fire their events but play NO audio — so a reliable local voice is
    // the safer default. (Users can still pick any voice from the menu.)
    if (v.localService) score += 28;

    // Reward known "natural / neural" voice families.
    if (/natural|neural/.test(name)) score += 30;
    if (/siri|premium|enhanced/.test(name)) score += 20;
    if (/google/.test(name)) score += 12;
    // Nice-sounding named voices across platforms.
    if (/samantha|aria|jenny|libby|sonia|guy|ava|allison|nicky|zira|david|mark/.test(name)) score += 10;

    if (v.default) score += 4;

    // Penalize the tinny, robotic fallback voices.
    if (/compact|espeak|robo|synth|pico/.test(name)) score -= 25;

    return score;
  }

  function loadVoices() {
    voices = synth.getVoices().slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
    if (!voices.length) return;

    els.voiceSelect.innerHTML = "";
    voices.forEach((v, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      // Show a friendly, cleaned-up label.
      const flag = v.lang ? ` — ${v.lang}` : "";
      opt.textContent = `${v.name}${flag}`;
      els.voiceSelect.appendChild(opt);
    });

    // The best-scoring voice is first, so select it by default.
    els.voiceSelect.value = "0";
    diag("voices loaded: " + voices.length + " (top: " + (voices[0] ? voices[0].name : "none") + ")");
  }

  // Voices sometimes aren't ready on the very first click — reload if empty.
  function ensureVoices() {
    if (!voices.length) loadVoices();
  }

  // Voices load asynchronously in most browsers — listen for them.
  loadVoices();
  if (synth.onvoiceschanged !== undefined) {
    synth.onvoiceschanged = loadVoices;
  }

  function currentVoice() {
    const i = parseInt(els.voiceSelect.value, 10);
    return voices[i] || voices[0] || null;
  }

  /* -------------------------------------------------------------------------
     BREAKING TEXT INTO PIECES
     - splitIntoChunks: sentence-sized pieces (dodges Chrome's 15s cutoff and
       gives natural pauses). Each piece remembers where it starts in the
       original text so we can highlight the right word later.
     ---------------------------------------------------------------------- */
  function splitIntoChunks(text) {
    const chunks = [];
    // Split after sentence-ending punctuation, keeping the punctuation.
    const regex = /[^.!?]+[.!?]*\s*/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
      const piece = match[0];
      if (piece.trim().length) chunks.push({ text: piece, start: match.index });
    }
    // Fallback: no sentence punctuation at all (e.g. a single word).
    if (!chunks.length && text.trim().length) chunks.push({ text, start: 0 });
    return chunks;
  }

  /* -------------------------------------------------------------------------
     WORD HIGHLIGHTING
     Render each word as its own <span>, tracking its character range in the
     original text. As the voice reads, "boundary" events tell us the current
     character position, and we light up the matching word.
     Note: some ultra-natural network voices don't fire boundary events — the
     text still reads perfectly, it just won't highlight. That's an accepted
     trade-off in favour of the nicer voice.
     ---------------------------------------------------------------------- */
  function renderWords(text) {
    els.reading.innerHTML = "";
    wordSpans = [];

    const wordRegex = /\S+/g;
    let match;
    let lastEnd = 0;
    while ((match = wordRegex.exec(text)) !== null) {
      // Preserve the spaces between words.
      if (match.index > lastEnd) {
        els.reading.appendChild(document.createTextNode(text.slice(lastEnd, match.index)));
      }
      const span = document.createElement("span");
      span.className = "word";
      span.textContent = match[0];
      span.dataset.start = String(match.index);
      span.dataset.end = String(match.index + match[0].length);
      els.reading.appendChild(span);
      wordSpans.push(span);
      lastEnd = match.index + match[0].length;
    }
    els.stage.hidden = false;
  }

  function highlightAt(globalIndex) {
    let target = null;
    for (const span of wordSpans) {
      const start = parseInt(span.dataset.start, 10);
      const end = parseInt(span.dataset.end, 10);
      if (globalIndex >= start && globalIndex < end) { target = span; break; }
    }
    if (!target) return;
    wordSpans.forEach((s) => s.classList.remove("active"));
    target.classList.add("active");
  }

  function clearHighlight() {
    wordSpans.forEach((s) => s.classList.remove("active"));
  }

  /* -------------------------------------------------------------------------
     SPEAKING
     ---------------------------------------------------------------------- */
  function setSpeakingUI(isSpeaking) {
    els.stopBtn.disabled = !isSpeaking;
    els.speakBtn.classList.toggle("is-speaking", isSpeaking);
    els.speakBtn.innerHTML = isSpeaking
      ? '<span class="btn-emoji">🔊</span> Reading…'
      : '<span class="btn-emoji">▶️</span> Read it!';
  }

  function keepAlive() {
    // Chrome pauses long speech after ~15s; nudging resume() keeps it going.
    clearInterval(resumeTimer);
    resumeTimer = setInterval(() => {
      if (synth.speaking) synth.resume();
      else clearInterval(resumeTimer);
    }, 10000);
  }

  function showAudioHint(show) {
    if (els.audioHint) els.audioHint.hidden = !show;
  }

  // Build and queue the utterances. This MUST be able to run synchronously
  // inside the click handler — Safari and iOS only allow speech that starts
  // directly from a user gesture, so we never bury the first speak() in a
  // setTimeout on a fresh play.
  function speakNow(text) {
    const voice = currentVoice();
    const chunks = splitIntoChunks(text);
    let started = false;

    chunks.forEach((chunk, idx) => {
      const u = new SpeechSynthesisUtterance(chunk.text);
      if (voice) u.voice = voice;
      u.lang = (voice && voice.lang) || "en-US";
      u.rate = selectedRate;
      u.pitch = 1.05; // a touch bright and friendly
      u.volume = 1;

      // Highlight the word being spoken (charIndex is relative to this chunk).
      u.onboundary = (e) => {
        if (e.name === "word" || e.name === undefined) {
          highlightAt(chunk.start + (e.charIndex || 0));
        }
      };

      if (idx === 0) {
        u.onstart = () => { started = true; diag("speaking started"); setSpeakingUI(true); keepAlive(); };
      }

      // When the final chunk ends, reset everything.
      if (idx === chunks.length - 1) {
        u.onend = () => { diag("speaking ended"); setSpeakingUI(false); clearHighlight(); clearInterval(resumeTimer); };
      }

      u.onerror = (e) => {
        const err = (e && e.error) || "unknown";
        diag("speech error: " + err);
        setSpeakingUI(false);
        clearInterval(resumeTimer);
        if (err !== "canceled" && err !== "interrupted") showAudioHint(true);
      };

      synth.speak(u);
    });
    synth.resume(); // nudge in case the engine came up paused
    diag("queued " + chunks.length + " chunk(s); voice=" +
      (voice ? voice.name + " [" + voice.lang + "] " + (voice.localService ? "LOCAL" : "NETWORK") : "browser default"));

    // If nothing actually starts, gently remind about volume / silent switch.
    setTimeout(() => {
      if (!started && !synth.speaking && !synth.pending) {
        diag("no audio after 1.5s — showing hint");
        showAudioHint(true);
      }
    }, 1500);
  }

  function speak() {
    const text = els.text.value.trim();
    if (!text) {
      els.text.focus();
      return;
    }

    showAudioHint(false);
    ensureVoices();
    renderWords(text);
    diag("Read pressed. voices=" + voices.length + " speaking=" + synth.speaking);

    if (synth.speaking || synth.pending) {
      // We're interrupting ongoing speech. Cancelling then speaking in the same
      // tick can be swallowed by Chrome, so defer just this case.
      synth.cancel();
      setTimeout(() => speakNow(text), 130);
    } else {
      // Fresh play: stay INSIDE the user gesture so iOS/Safari will allow it.
      synth.cancel();  // harmless no-op here
      synth.resume();  // unpause if a previous run left it paused (silent)
      speakNow(text);
    }
  }

  function stop() {
    synth.cancel();
    clearInterval(resumeTimer);
    setSpeakingUI(false);
    clearHighlight();
    showAudioHint(false);
  }

  /* -------------------------------------------------------------------------
     WIRING UP THE BUTTONS
     ---------------------------------------------------------------------- */
  els.speakBtn.addEventListener("click", speak);
  els.stopBtn.addEventListener("click", stop);

  // Enter reads it; Shift+Enter makes a new line.
  els.text.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      speak();
    }
  });

  // Tap an example to drop it into the box and read it right away.
  els.examples.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    els.text.value = chip.textContent;
    speak();
  });

  // Speed buttons.
  els.speedBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedRate = parseFloat(btn.dataset.rate);
      els.speedBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  // Safety net: stop speaking if the page is closed/refreshed.
  window.addEventListener("beforeunload", () => synth.cancel());
})();
