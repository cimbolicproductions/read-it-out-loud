import { HeadTTS } from "./vendor/headtts/headtts.mjs";
import { pronunciationInput } from "./pronunciation.mjs";

const dictionaryURL = "https://cdn.jsdelivr.net/npm/@met4citizen/headtts@2.0.0/dictionaries/";
const transformersModule = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";
let readyEngine;

export function prepareHeart(audioCtx) {
  readyEngine ??= (async () => {
    // The smaller GPU model requires half-precision support.
    const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
    const endpoints = adapter?.features.has("shader-f16") ? ["webgpu", "wasm"] : ["wasm"];
    const engine = new HeadTTS({
      audioCtx, endpoints, dictionaryURL, transformersModule,
      dtypeWebgpu: "q8f16", dtypeWasm: "q8",
      defaultVoice: "af_heart", voices: ["af_heart"], splitSentences: false,
    });
    await engine.connect();
    return engine;
  })().catch(error => {
    readyEngine = undefined;
    throw error;
  });
  return readyEngine;
}

function passageParts(text) {
  const sentences = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "sentence" }).segment(text)
    : [{ segment: text, index: 0 }];
  return Array.from(sentences).flatMap(({ segment, index }) =>
    Array.from(segment.matchAll(/.{1,160}(?:\s|$)|\S{1,160}/gsu), match => ({
      text: match[0], start: index + match.index,
    })),
  ).filter(part => /[\p{L}\p{N}]/u.test(part.text));
}

async function renderPart(engine, part, speed) {
  let timeout;
  try {
    // The browser worker uses the client's configured speed for each request.
    await engine.setup({ speed });
    const messages = await Promise.race([
      engine.synthesize({ input: pronunciationInput(part.text) }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Voice took too long to read")), 35000);
      }),
    ]);
    if (messages.length !== 1 || messages[0].type !== "audio") throw new Error("Voice produced no audio");
    return { audio: messages[0].data };
  } catch (error) {
    engine.clear();
    return { error };
  } finally {
    clearTimeout(timeout);
  }
}

function wordCues(part, { words, wtimes, wdurations }) {
  let from = 0;
  return words.flatMap((word, index) => {
    const value = word.trim();
    const start = /[\p{L}\p{N}]/u.test(value) ? part.text.indexOf(value, from) : -1;
    if (start < 0) return [];
    from = start + value.length;
    return { index: part.start + start, start: wtimes[index], end: wtimes[index] + wdurations[index] };
  });
}

function playPart(audioCtx, part, buffer, signal, onWord) {
  return new Promise(resolve => {
    if (signal.aborted) return resolve();
    const source = audioCtx.createBufferSource();
    const cues = wordCues(part, buffer);
    source.buffer = buffer.audio;
    source.connect(audioCtx.destination);
    let frame;
    let currentWord;
    let cueIndex = 0;
    const start = audioCtx.currentTime;
    function highlight() {
      const elapsed = (audioCtx.currentTime - start) * 1000;
      while (cueIndex + 1 < cues.length && elapsed >= cues[cueIndex + 1].start) cueIndex++;
      const cue = cues[cueIndex];
      const word = cue && elapsed >= cue.start && elapsed < cue.end ? cue.index : null;
      if (word !== currentWord) onWord(word);
      currentWord = word;
      frame = requestAnimationFrame(highlight);
    }
    function stop() {
      cancelAnimationFrame(frame);
      source.stop();
    }
    source.onended = () => {
      cancelAnimationFrame(frame);
      signal.removeEventListener("abort", stop);
      source.disconnect();
      if (!signal.aborted) onWord(null);
      resolve();
    };
    signal.addEventListener("abort", stop, { once: true });
    source.start(start);
    highlight();
  });
}

export async function readWithHeart(text, speed, audioCtx, signal, onWord) {
  const parts = passageParts(text);
  if (!parts.length) throw new Error("No words to read");
  const engine = await prepareHeart(audioCtx);
  if (signal.aborted) return;
  let pending = renderPart(engine, parts[0], speed);
  for (const [index, part] of parts.entries()) {
    const result = await pending;
    if (signal.aborted) return;
    if (result.error) throw result.error;
    // Generate at most one part ahead so longer passages start promptly.
    const next = parts[index + 1];
    pending = next && renderPart(engine, next, speed);
    await playPart(audioCtx, part, result.audio, signal, onWord);
    if (signal.aborted) return;
  }
}
