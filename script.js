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
  let heartIsQuick; // unknown until the graphics card has been checked
  let voiceIsChosen = false; // someone picked a voice, so the default stays out of it

  // --- Grab the page elements we need ---
  const els = {
    text: document.getElementById("text"),
    dictateBtn: document.getElementById("dictateBtn"),
    dictationStatus: document.getElementById("dictationStatus"),
    speakBtn: document.getElementById("speakBtn"),
    speakLabel: document.getElementById("speakLabel"),
    stopBtn: document.getElementById("stopBtn"),
    bubble: document.getElementById("bubble"),
    reading: document.getElementById("reading"),
    marks: document.getElementById("marks"),
    jaw: document.getElementById("jaw"),
    pupil: document.getElementById("pupil"),
    taps: document.getElementById("taps"),
    delivery: document.getElementById("delivery"),
    trail: document.getElementById("trail"),
    deliveryTitle: document.getElementById("deliveryTitle"),
    deliveryNote: document.getElementById("deliveryNote"),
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
  let words = []; // each word in the box: its text, and where it starts and ends
  let readingOffset = 0; // spaces before the first word, which the voice never sees
  let followWords = true; // scroll along with a long passage
  let resumeTimer = null; // guards against Chrome's ~15s auto-pause bug
  let playbackRun = 0;
  let isSpeaking = false;
  let isGettingReady = false; // Heart is loading or making the first words
  let recognition = null;
  let finishingDictation = false;
  let heartPlayback = null;
  let audioContext;
  let heartModule;
  let heartWarmup;
  let textIsTaken = false; // the voice has been given its words
  let tune = 0; // counts hums, so a new one cuts off the last
  let humVolume = null; // set while the dinosaur is humming
  let lastTap = { index: -1, times: 0 };
  const delivery = { state: "waiting", isFirst: false, megabytes: 0, loaded: 0, total: 0, seen: [], timer: null };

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
    // Google's online voices don't say which word they are on, so nothing would
    // light up. Only the ones on the device get the bonus.
    if (/google/.test(name) && v.localService) score += 22;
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

  // Heart is the default only where a graphics card makes it quick. Until that is
  // known, and on every other device, the best browser voice reads instead.
  function defaultVoice() {
    const nothingElse = heartIsQuick === false && !voices.length;
    return canUseHeart && (heartIsQuick || nothingElse) ? heartVoice : "0";
  }

  function loadVoices() {
    const selection = els.voiceSelect.value;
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
    els.voiceSelect.value = !voiceIsChosen ? defaultVoice()
      : selection === heartVoice ? heartVoice : String(Math.max(0, previousIndex));
    showVoiceHelp();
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
     The typed text never changes while it is read. An invisible copy of it
     (#reading) lies exactly over the text box, so we can ask the browser where
     a word sits and put a yellow mark behind it.
     Note: some ultra-natural network voices don't fire boundary events. The
     text still reads perfectly, it just won't highlight.
     ---------------------------------------------------------------------- */

  // The copy also sizes the bubble, so it has to follow every change to the box.
  function fitBubble() {
    const text = els.text.value;
    // The zero-width space gives a trailing new line its full height.
    els.reading.textContent = (text || els.text.placeholder) + "\u200b";
    els.bubble.dataset.size = text.length <= 48 ? "big" : text.length <= 160 ? "medium" : "small";
  }

  function findWords() {
    const text = els.text.value;
    words = Array.from(text.matchAll(/\S+/g), ({ 0: word, index }) => ({ word, start: index, end: index + word.length }));
    readingOffset = text.search(/\S/);
  }

  function highlightAt(index) {
    const at = index + readingOffset;
    const target = words.find(({ start, end }) => at >= start && at < end);
    clearHighlight();
    moveJaw(target ? target.word : "a", 17);
    if (target) markWord(target);
  }

  function markWord(target) {
    const range = rangeOf(target);
    // A very long word can wrap, which gives it one box per line.
    for (const box of range.getClientRects()) {
      const mark = document.createElement("span");
      mark.className = "mark";
      placeOver(mark, box);
      els.marks.append(mark);
    }
    keepInView(range.getBoundingClientRect());
  }

  function rangeOf({ start, end }) {
    const range = document.createRange();
    range.setStart(els.reading.firstChild, start);
    range.setEnd(els.reading.firstChild, end);
    return range;
  }

  function placeOver(element, box) {
    const bubble = els.bubble.getBoundingClientRect();
    element.style.cssText = `left:${box.left - bubble.left}px;top:${box.top - bubble.top}px;width:${box.width}px;height:${box.height}px`;
  }

  // Only moves the page when the word is off the screen or behind the buttons,
  // and never after the reader has scrolled away on purpose.
  function keepInView(word) {
    const buttons = els.speakBtn.parentElement.getBoundingClientRect().top;
    const bottom = Math.max(window.innerHeight / 2, Math.min(window.innerHeight, buttons));
    if (!followWords || (word.top >= 0 && word.bottom <= bottom)) return;
    window.scrollBy({ top: word.top - bottom / 3, behavior: reducedMotion.matches ? "auto" : "smooth" });
  }

  function clearHighlight() {
    els.marks.replaceChildren();
    els.taps.querySelector(".is-humming")?.classList.remove("is-humming");
  }

  // The dinosaur opens its mouth about once per vowel sound in the word.
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  function beatsIn(word) {
    return Math.min(4, word.replace(/e\b/i, "").match(/[aeiouy]+/gi)?.length || 1);
  }

  function moveJaw(word, opening, beat = 190 / selectedRate) {
    if (reducedMotion.matches) return;
    els.jaw.getAnimations().forEach((animation) => animation.cancel());
    els.jaw.animate(
      [{ transform: "rotate(-4deg)" }, { transform: `rotate(-${opening}deg)`, offset: 0.4 }, { transform: "rotate(-4deg)" }],
      { duration: beat, iterations: beatsIn(word), easing: "ease-in-out" },
    );
  }

  /* -------------------------------------------------------------------------
     WAITING FOR THE VOICE
     The first visit downloads a big voice file. Two things make that wait
     feel short: you can see it coming, and there is something to do.
     - The little T. rex carries the voice along a trail. Where it stands is
       the real share of the file that has arrived.
     - Until the voice is ready the dinosaur hums. It hums the words in the
       bubble, then hums back any word you tap, one beat for each vowel sound.
     ---------------------------------------------------------------------- */
  const humMelody = [174.6, 220, 261.6, 220, 293.7, 261.6, 196, 220]; // every note fits with every other

  function startHumming(run) {
    if (run !== playbackRun || !isGettingReady) return;
    humVolume = audioContext.createGain();
    humVolume.connect(audioContext.destination);
    els.voiceStatus.textContent = "The dinosaur can hum while it gets ready. Tap a word!";
    placeTaps();
    humThrough(++tune);
  }

  function stopHumming() {
    if (!humVolume) return;
    tune++;
    humVolume.gain.setTargetAtTime(0, audioContext.currentTime, 0.03);
    humVolume = null;
    lastTap = { index: -1, times: 0 };
    els.taps.hidden = true;
    els.taps.replaceChildren();
    els.voiceStatus.textContent = "";
    els.pupil.style.transform = "";
    clearHighlight();
  }

  // Shows how it works by humming the start of the passage once.
  async function humThrough(thisTune) {
    for (let index = 0; index < Math.min(words.length, 12); index++) {
      await hum(index, index);
      if (thisTune !== tune) return;
    }
  }

  function hum(index, note) {
    const { word } = words[index];
    const beat = 0.24 / selectedRate;
    const length = beat * beatsIn(word);
    clearHighlight();
    markWord(words[index]);
    els.taps.children[index]?.classList.add("is-humming");
    moveJaw(word, 9, beat * 1000);
    playHum(humMelody[note % humMelody.length], beat, length);
    const thisTune = tune;
    return new Promise((resolve) => setTimeout(() => {
      if (thisTune === tune) clearHighlight();
      setTimeout(resolve, 70);
    }, length * 1000));
  }

  // A soft "mm" made by the browser, so it needs no download of its own.
  function playHum(pitch, beat, length) {
    const start = audioContext.currentTime + 0.01;
    const end = start + length;
    const envelope = audioContext.createGain();
    const closedMouth = audioContext.createBiquadFilter();
    closedMouth.type = "lowpass";
    closedMouth.frequency.value = 720;
    envelope.gain.setValueAtTime(0, start);
    envelope.connect(closedMouth).connect(humVolume);
    for (const [type, detune] of [["sawtooth", 0], ["triangle", 9]]) {
      const voice = audioContext.createOscillator();
      voice.type = type;
      voice.detune.value = detune;
      for (let at = start; at < end - 0.01; at += beat) {
        voice.frequency.setValueAtTime(pitch * 0.9, at);
        voice.frequency.exponentialRampToValueAtTime(pitch, at + 0.07);
      }
      voice.connect(envelope);
      voice.start(start);
      voice.stop(end + 0.1);
    }
    for (let at = start; at < end - 0.01; at += beat) {
      envelope.gain.linearRampToValueAtTime(0.2, at + 0.04);
      envelope.gain.linearRampToValueAtTime(0.03, at + beat - 0.01);
    }
    envelope.gain.linearRampToValueAtTime(0, end + 0.08);
  }

  // Puts a button over each word. The typed text underneath never changes.
  function placeTaps() {
    els.taps.hidden = false;
    els.taps.replaceChildren(...words.map((target, index) => {
      const tap = document.createElement("button");
      tap.type = "button";
      tap.className = "tap";
      tap.dataset.index = index;
      tap.setAttribute("aria-label", target.word);
      tap.tabIndex = index < 12 ? 0 : -1; // a long passage shouldn't trap the Tab key
      placeOver(tap, rangeOf(target).getClientRects()[0]);
      return tap;
    }));
  }

  function lookAt(x, y) {
    const eye = els.pupil.parentNode.getBoundingClientRect();
    const scale = eye.width / 250;
    const dx = x - (eye.left + 112 * scale);
    const dy = y - (eye.top + 72 * scale);
    const far = Math.hypot(dx, dy) || 1;
    // The drawing already looks 5 left and 4 down from the middle of the eye.
    els.pupil.style.transform = `translate(${(dx / far) * 7 + 5}px, ${(dy / far) * 7 - 4}px)`;
  }

  function showDownload(loaded, total) {
    if (total !== delivery.total) delivery.seen = [];
    Object.assign(delivery, { loaded, total });
    if (delivery.state !== "walking") return;
    // The last step waits for the voice to be working, not just downloaded.
    const share = (loaded / total) * 0.95;
    els.trail.style.setProperty("--at", share.toFixed(4));
    els.trail.setAttribute("aria-valuenow", Math.round(share * 100));
  }

  function showDelivery(state) {
    delivery.state = state;
    clearInterval(delivery.timer);
    if (state === "walking") delivery.timer = setInterval(showTimeLeft, 1000);
    if (state !== "walking") {
      els.trail.style.setProperty("--at", state === "arrived" ? 1 : 0);
      els.trail.setAttribute("aria-valuenow", state === "arrived" ? 100 : 0);
    }
    els.delivery.dataset.state = state;
    els.deliveryTitle.textContent = {
      waiting: "First time here? The dinosaur needs its voice.",
      walking: "The little T. rex is bringing the dinosaur its voice.",
      arrived: "The dinosaur has its voice!",
    }[state];
    els.deliveryNote.textContent = {
      waiting: `The little T. rex brings it when you start. That can take a minute or two (about ${delivery.megabytes}\u00a0MB), then it stays here.`,
      walking: "Setting off…",
      arrived: heartIsQuick ? "It stays here, so next time is quick." : "It stays here, so it won’t need to download again.",
    }[state];
    showDeliveryPanel();
  }

  function showDeliveryPanel() {
    els.delivery.hidden = !delivery.isFirst || els.voiceSelect.value !== heartVoice;
  }

  // Works out the time left from the last few seconds of the download.
  function showTimeLeft() {
    const { loaded, total, seen } = delivery;
    seen.push({ loaded, at: performance.now() });
    if (seen.length > 8) seen.shift();
    const speed = (loaded - seen[0].loaded) / (performance.now() - seen[0].at || 1);
    const isMoving = speed > 0 && loaded < total;
    els.delivery.classList.toggle("is-moving", isMoving);
    if (!total || seen.length < 3) return;
    const seconds = (total - loaded) / speed / 1000 + 8; // the voice takes a moment to start up
    els.deliveryNote.textContent = loaded >= total ? "Almost there! The dinosaur is trying it on."
      : !isMoving ? "The internet is slow right now. It is still coming."
      : seconds >= 100 ? `About ${Math.round(seconds / 60)} minutes to go. This only happens the first time.`
      : seconds >= 55 ? "About a minute to go. This only happens the first time."
      : `About ${Math.ceil(seconds / 10) * 10} seconds to go. This only happens the first time.`;
  }

  /* -------------------------------------------------------------------------
     SPEAKING
     ---------------------------------------------------------------------- */
  function updateSpeakingUI() {
    updateStopButton();
    els.speakBtn.classList.toggle("is-speaking", isSpeaking);
    els.speakLabel.textContent = !isSpeaking ? "Read it!" : isGettingReady ? "Getting ready" : "Reading";
    els.jaw.ownerSVGElement.classList.toggle("is-talking", isSpeaking && !isGettingReady);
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
    isGettingReady = els.voiceSelect.value === heartVoice;
    textIsTaken = false;
    updateSpeakingUI();
    showAudioHint(false);
    ensureVoices();
    fitBubble();
    findWords();
    followWords = true;

    if (els.voiceSelect.value === heartVoice) {
      synth.cancel();
      clearInterval(resumeTimer);
      speakWithHeart(run);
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

  async function speakWithHeart(run) {
    const controller = new AbortController();
    heartPlayback = controller;
    // A loaded voice usually answers within 2 seconds, too soon for a hum.
    const humSoon = setTimeout(startHumming, delivery.state === "arrived" ? 2000 : 600, run);
    try {
      // Resume during the tap, before waiting on the model.
      audioContext ??= new AudioContext();
      const [voice] = await Promise.all([
        fetchHeart(),
        audioContext.resume(),
      ]);
      if (controller.signal.aborted) return;
      // The words and the speed may have changed during the wait.
      const text = els.text.value.trim();
      if (!text) return;
      findWords();
      textIsTaken = true;
      await voice.readWithHeart(text, selectedRate, audioContext, controller.signal, index => {
        if (isGettingReady) {
          isGettingReady = false;
          stopHumming();
          updateSpeakingUI();
        }
        if (index === null) clearHighlight();
        else highlightAt(index);
      });
    } catch {
      if (!controller.signal.aborted) {
        stopHumming();
        els.voiceSelect.value = "0";
        voiceIsChosen = true;
        showVoiceHelp();
        els.voiceStatus.textContent = "Heart couldn’t read this. Tap Read it again to use your browser voice.";
      }
    } finally {
      clearTimeout(humSoon);
      if (run === playbackRun) {
        heartPlayback = null;
        finishSpeaking();
      }
    }
  }

  function loadHeartModule() {
    heartModule ??= import("./natural-voice.mjs?v=4").catch(error => {
      heartModule = undefined;
      throw error;
    });
    return heartModule;
  }

  async function fetchHeart() {
    const voice = await loadHeartModule();
    audioContext ??= new AudioContext();
    if (delivery.state === "waiting") showDelivery("walking");
    try {
      await voice.prepareHeart(audioContext, showDownload);
    } catch (error) {
      showDelivery("waiting");
      throw error;
    }
    if (delivery.state === "walking") showDelivery("arrived");
    return voice;
  }

  // Says what the first visit needs before anyone is left waiting for it.
  async function checkDelivery() {
    const { megabytes, saved, isQuick } = await (await loadHeartModule()).voiceDownload();
    heartIsQuick = isQuick;
    if (!voiceIsChosen) els.voiceSelect.value = defaultVoice();
    Object.assign(delivery, { megabytes, isFirst: !saved });
    els.voiceHelp.textContent = (saved
      ? "Heart reads English. It is saved in this browser."
      : `Heart reads English. The first use downloads about ${megabytes} MB, then it stays in this browser.`)
      + (isQuick ? "" : " Each reading takes longer to start on this device.");
    if (delivery.state === "waiting") showDelivery("waiting");
    showVoiceHelp();
  }

  function showVoiceHelp() {
    els.voiceHelp.hidden = els.voiceSelect.value !== heartVoice;
    showDeliveryPanel();
  }

  function warmHeart() {
    if (heartWarmup || els.voiceSelect.value !== heartVoice || navigator.connection?.saveData ||
        !/[\p{L}\p{N}]/u.test(els.text.value)) return;
    heartWarmup = fetchHeart().catch(() => {
      // If the warm-up fails, an explicit playback gets a fresh attempt.
      heartWarmup = undefined;
    });
  }

  function cancelHeart() {
    stopHumming();
    heartPlayback?.abort();
    heartPlayback = null;
    els.voiceStatus.textContent = "";
  }

  function finishSpeaking() {
    isSpeaking = false;
    isGettingReady = false;
    stopHumming();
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
        fitBubble();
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
    voiceIsChosen = true;
    showVoiceHelp();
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

  els.text.addEventListener("input", () => {
    fitBubble();
    clearHighlight();
    tune++;
    if (humVolume && !textIsTaken) {
      // Still waiting: the dinosaur will read whatever the box says by then.
      findWords();
      placeTaps();
    } else {
      // The voice finishes the words it was given, but they no longer match the
      // box, so nothing lights up.
      words = [];
      els.taps.hidden = true;
    }
    if (delivery.state === "arrived" && !isSpeaking) {
      delivery.isFirst = false;
      showDeliveryPanel();
    }
  });

  // Tap a word to hear it hummed. Tapping the same one again climbs the tune.
  els.taps.addEventListener("click", (e) => {
    const index = Number(e.target.closest(".tap")?.dataset.index ?? -1);
    if (index < 0) return;
    lastTap = { index, times: index === lastTap.index ? lastTap.times + 1 : 0 };
    const box = e.target.getBoundingClientRect();
    lookAt(box.left + box.width / 2, box.top + box.height / 2);
    tune++;
    hum(index, index + lastTap.times);
  });
  window.addEventListener("pointermove", (e) => {
    if (humVolume && !reducedMotion.matches) lookAt(e.clientX, e.clientY);
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (!els.taps.hidden) placeTaps();
  });
  ["wheel", "touchmove"].forEach((type) => {
    window.addEventListener(type, () => { followWords = false; }, { passive: true });
  });
  // A reload or the Back button can bring earlier text back into the box.
  window.addEventListener("pageshow", fitBubble);
  fitBubble();
  if (canUseHeart) checkDelivery().catch(() => {}); // the voice still loads on its own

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
      els.speedBtns.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    });
  });

  // Safety net: stop speaking if the page is closed/refreshed.
  window.addEventListener("pagehide", () => {
    cancelDictation();
    stopSpeaking();
  });
})();
