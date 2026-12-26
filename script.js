/* ===========================================================================
   Read It Out Loud! — speech logic
   Uses the browser's built-in Web Speech API. No app server,
   no API keys, no cost. Voice quality comes from the device's own voices.
   ========================================================================= */

(function () {
  "use strict";

  const synth = window.speechSynthesis;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const canUseHeart = AudioContext && window.Worker && window.WebAssembly;
  const heartVoice = "heart";

  // --- Grab the page elements we need ---
  const els = {
    text: document.getElementById("text"),
    dictateBtn: document.getElementById("dictateBtn"),
    dictationStatus: document.getElementById("dictationStatus"),
    speakBtn: document.getElementById("speakBtn"),
    stopBtn: document.getElementById("stopBtn"),
    stage: document.getElementById("stage"),
    reading: document.getElementById("reading"),
    voiceSelect: document.getElementById("voiceSelect"),
    voiceHelp: document.getElementById("voiceHelp"),
    voiceStatus: document.getElementById("voiceStatus"),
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
  let playbackRun = 0;
  let isSpeaking = false;
  let recognition = null;
  let finishingDictation = false;
  let heartPlayback = null;
  let audioContext;
  let heartModule;
  let heartWarmup;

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

    // Reward known "natural / neural" voice families — the whole point of the
    // "as natural as possible" goal.
    if (/natural|neural/.test(name)) score += 30;
    if (/google/.test(name)) score += 22;
    if (/siri|premium|enhanced/.test(name)) score += 20;

    // Gentle nudge toward local voices as a tiebreaker: they need no network,
    // and on Mac/iPhone/Android the local voices ARE the natural ones (Siri,
    // Samantha). Small enough that it won't override a nicer network voice.
    if (v.localService) score += 10;
    // Nice-sounding named voices across platforms.
    if (/samantha|aria|jenny|libby|sonia|guy|ava|allison|nicky|zira|david|mark/.test(name)) score += 10;

    if (v.default) score += 4;

    // Penalize the tinny, robotic fallback voices.
    if (/compact|espeak|robo|synth|pico/.test(name)) score -= 25;

    return score;
  }

  function loadVoices() {
    const selection = els.voiceSelect.value || (canUseHeart ? heartVoice : "0");
    const previousVoice = voices[Number(selection)];
    voices = synth.getVoices().slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
    els.voiceSelect.replaceChildren();
    if (canUseHeart) els.voiceSelect.add(new Option("Heart (natural)", heartVoice));
    if (!voices.length) els.voiceSelect.add(new Option("Browser default", "0"));
    voices.forEach((v, i) => {
      const opt = document.createElement("option");
      opt.value = String(i);
      // Show a friendly, cleaned-up label.
      const flag = v.lang ? ` — ${v.lang}` : "";
      opt.textContent = `${v.name}${flag}`;
      els.voiceSelect.appendChild(opt);
    });

    const previousIndex = voices.findIndex(voice => previousVoice && voice.voiceURI === previousVoice.voiceURI);
    els.voiceSelect.value = selection === heartVoice ? heartVoice : String(Math.max(0, previousIndex));
    els.voiceHelp.hidden = els.voiceSelect.value !== heartVoice;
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
  function updateSpeakingUI() {
    updateStopButton();
    els.speakBtn.classList.toggle("is-speaking", isSpeaking);
    els.speakBtn.innerHTML = isSpeaking
      ? '<span class="btn-emoji">🔊</span> Reading…'
      : '<span class="btn-emoji">▶️</span> Read it!';
  }

  function updateStopButton() {
    els.stopBtn.disabled = !isSpeaking && (!recognition || finishingDictation);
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
  function speakNow(text, run) {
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
        if (run === playbackRun && (e.name === "word" || e.name === undefined)) {
          highlightAt(chunk.start + (e.charIndex || 0));
        }
      };

      if (idx === 0) {
        u.onstart = () => {
          if (run !== playbackRun) return;
          started = true;
          keepAlive();
        };
      }

      // When the final chunk ends, reset everything.
      if (idx === chunks.length - 1) {
        u.onend = () => {
          if (run === playbackRun) finishSpeaking();
        };
      }

      u.onerror = (e) => {
        if (run !== playbackRun) return;
        const err = e.error;
        finishSpeaking();
        if (err !== "canceled" && err !== "interrupted") showAudioHint(true);
      };

      synth.speak(u);
    });
    synth.resume(); // nudge in case the engine came up paused

    // If nothing actually starts, gently remind about volume / silent switch.
    setTimeout(() => {
      if (run === playbackRun && !started && !synth.speaking && !synth.pending) {
        finishSpeaking();
        showAudioHint(true);
      }
    }, 1500);
  }

  function speak() {
    cancelDictation();
    const text = els.text.value.trim();
    if (!text) {
      els.text.focus();
      return;
    }

    const wasSpeaking = (isSpeaking && !heartPlayback) || synth.speaking || synth.pending;
    cancelHeart();
    const run = ++playbackRun;
    isSpeaking = true;
    updateSpeakingUI();
    showAudioHint(false);
    ensureVoices();
    renderWords(text);

    if (els.voiceSelect.value === heartVoice) {
      synth.cancel();
      clearInterval(resumeTimer);
      speakWithHeart(text, run);
    } else if (wasSpeaking) {
      // We're interrupting ongoing speech. Cancelling then speaking in the same
      // tick can be swallowed by Chrome, so defer just this case.
      synth.cancel();
      setTimeout(() => {
        if (run === playbackRun) speakNow(text, run);
      }, 130);
    } else {
      // Fresh play: stay INSIDE the user gesture so iOS/Safari will allow it.
      synth.cancel();  // harmless no-op here
      synth.resume();  // unpause if a previous run left it paused (silent)
      speakNow(text, run);
    }
  }

  async function speakWithHeart(text, run) {
    const controller = new AbortController();
    heartPlayback = controller;
    const speed = selectedRate;
    els.voiceStatus.textContent = "Getting the Heart voice ready…";
    try {
      // Resume during the tap, before waiting on the model.
      audioContext ??= new AudioContext();
      const [voice] = await Promise.all([
        loadHeartModule(),
        audioContext.resume(),
      ]);
      if (controller.signal.aborted) return;
      await voice.readWithHeart(text, speed, audioContext, controller.signal, index => {
        els.voiceStatus.textContent = "";
        if (index === null) clearHighlight();
        else highlightAt(index);
      });
    } catch {
      if (!controller.signal.aborted) {
        els.voiceSelect.value = "0";
        els.voiceHelp.hidden = true;
        els.voiceStatus.textContent = "Heart couldn’t read this. Tap Read it again to use your browser voice.";
      }
    } finally {
      if (run === playbackRun) {
        heartPlayback = null;
        finishSpeaking();
      }
    }
  }

  function loadHeartModule() {
    heartModule ??= import("./natural-voice.mjs?v=2").catch(error => {
      heartModule = undefined;
      throw error;
    });
    return heartModule;
  }

  function warmHeart() {
    if (heartWarmup || els.voiceSelect.value !== heartVoice || navigator.connection?.saveData ||
        !/[\p{L}\p{N}]/u.test(els.text.value)) return;
    heartWarmup = loadHeartModule().then(voice => {
      if (els.voiceSelect.value !== heartVoice) {
        heartWarmup = undefined;
        return;
      }
      audioContext ??= new AudioContext();
      return voice.prepareHeart(audioContext);
    }).catch(() => {
      // If the warm-up fails, an explicit playback gets a fresh attempt.
      heartWarmup = undefined;
    });
  }

  function cancelHeart() {
    heartPlayback?.abort();
    heartPlayback = null;
    els.voiceStatus.textContent = "";
  }

  function finishSpeaking() {
    isSpeaking = false;
    clearInterval(resumeTimer);
    updateSpeakingUI();
    clearHighlight();
  }

  function stopSpeaking() {
    playbackRun++;
    cancelHeart();
    synth.cancel();
    finishSpeaking();
    showAudioHint(false);
  }

  /* -------------------------------------------------------------------------
     DICTATION
     ---------------------------------------------------------------------- */
  function resetDictation(message = "") {
    recognition = null;
    finishingDictation = false;
    els.dictateBtn.setAttribute("aria-pressed", "false");
    els.dictationStatus.textContent = message;
    updateStopButton();
  }

  function cancelDictation() {
    if (!recognition) return;
    const session = recognition;
    resetDictation();
    session.abort();
  }

  function finishDictation() {
    if (!recognition || finishingDictation) return;
    finishingDictation = true;
    els.dictationStatus.textContent = "Finishing up…";
    updateStopButton();
    recognition.stop();
  }

  function dictationError(error) {
    switch (error) {
      case "not-allowed":
      case "service-not-allowed":
        return "Allow microphone access to talk, or type your words.";
      case "audio-capture":
        return "I couldn't find a microphone. You can type your words.";
      case "no-speech":
        return "I didn't hear any words. Try again or type them.";
      default:
        return "I couldn't hear you just now. Try again or type your words.";
    }
  }

  function startDictation() {
    stopSpeaking();
    const previousText = els.text.value;
    try {
      const session = new SpeechRecognition();
      session.lang = "en-US";
      session.interimResults = true;

      session.onstart = () => {
        if (recognition === session && !finishingDictation) {
          els.dictationStatus.textContent = "Listening… say a word or sentence";
        }
      };
      session.onresult = (event) => {
        if (recognition !== session) return;
        // Results include the whole session. Each update replaces the guess
        // on screen while keeping any words the browser has already finalized.
        const transcript = Array.from(event.results, (result) => result[0].transcript)
          .join("").trim();
        els.text.value = transcript ? transcript.slice(0, els.text.maxLength) : previousText;
        if (transcript) warmHeart();
      };
      session.onerror = (event) => {
        if (recognition === session) resetDictation(dictationError(event.error));
      };
      session.onend = () => {
        if (recognition === session) resetDictation();
      };

      recognition = session;
      els.dictateBtn.setAttribute("aria-pressed", "true");
      els.dictationStatus.textContent = "Starting microphone…";
      updateStopButton();
      session.start();
    } catch (error) {
      resetDictation(dictationError(error.name === "NotAllowedError" ? "not-allowed" : ""));
    }
  }

  /* -------------------------------------------------------------------------
     WIRING UP THE BUTTONS
     ---------------------------------------------------------------------- */
  els.speakBtn.addEventListener("click", speak);
  els.voiceSelect.addEventListener("change", () => {
    els.voiceHelp.hidden = els.voiceSelect.value !== heartVoice;
    els.voiceStatus.textContent = "";
  });
  els.stopBtn.addEventListener("click", () => {
    if (recognition) finishDictation();
    else stopSpeaking();
  });

  if (SpeechRecognition) {
    els.dictateBtn.hidden = false;
    els.dictateBtn.addEventListener("click", () => {
      if (recognition) finishDictation();
      else startDictation();
    });
    els.text.addEventListener("input", cancelDictation);
  } else {
    els.dictationStatus.textContent = "Talking works best in Chrome. You can type your words here.";
  }

  // Enter reads it; Shift+Enter makes a new line.
  els.text.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      speak();
    }
  });
  els.text.addEventListener("input", warmHeart);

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
  window.addEventListener("pagehide", () => {
    cancelDictation();
    stopSpeaking();
  });
})();
