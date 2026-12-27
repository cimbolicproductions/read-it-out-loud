import { HeadTTS } from "./vendor/headtts/headtts.mjs";
import { pronunciationInput } from "./pronunciation.mjs";

const dictionaryURL = "https://cdn.jsdelivr.net/npm/@met4citizen/headtts@2.0.0/dictionaries/";
const transformersModule = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";
const model = "met4citizen/Kokoro-82M-v1.0-ONNX-HeadTTS";
let readyEngine;

async function usesGraphicsCard() {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  return Boolean(adapter?.features.has("shader-f16"));
}

// What the first visit has to download, whether this browser already has it, and
// whether readings start quickly. Without a graphics card each one takes about
// 11 seconds to start.
export async function voiceDownload() {
  const isQuick = await usesGraphicsCard();
  const [file, megabytes] = isQuick ? ["model", 330] : ["model_quantized", 100];
  const saved = await caches.match(`https://huggingface.co/${model}/resolve/main/onnx/${file}.onnx`);
  return { megabytes, saved: Boolean(saved), isQuick };
}

export function prepareHeart(audioCtx, onProgress) {
  readyEngine ??= (async () => {
    const isQuick = await usesGraphicsCard();
    const engine = new HeadTTS({
      audioCtx, model, dictionaryURL, transformersModule,
      workerModule: new URL("./heart-worker.mjs", import.meta.url).href,
      endpoints: isQuick ? ["webgpu", "wasm"] : ["wasm"],
      // Only the full size model works on a graphics card. The fp16 file plays
      // silence there, and q8f16 never finishes a sentence.
      dtypeWebgpu: "fp32", dtypeWasm: "q8",
      defaultVoice: "af_heart", voices: ["af_heart"], splitSentences: false,
    });
    // HeadTTS gives up 10 seconds after the last progress report. Starting the
    // engine can take longer, and giving up throws the whole download away, so
    // keep it waiting for up to a minute without news.
    let lastNews = Date.now();
    const keepWaiting = setInterval(() => {
      if (Date.now() - lastNews < 60000) engine.ww?.onmessage?.({ data: { type: "progress", data: {} } });
    }, 5000);
    try {
      await engine.connect(null, ({ loaded, total }) => {
        // Tiny settings files arrive first and would read as finished.
        if (total < 1e6) return;
        lastNews = Date.now();
        onProgress?.(loaded, total);
      });
    } finally {
      clearInterval(keepWaiting);
    }
    // The first reading is about a second slower than the rest, so do one now
    // that nobody hears. It also proves the voice works before the page uses it.
    if (isQuick) {
      const practice = await renderPart(engine, { text: "Hello there." }, 1);
      if (practice.error) {
        engine.ww?.terminate();
        throw practice.error;
      }
    }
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
