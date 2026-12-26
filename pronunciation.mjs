// HeadTTS's dictionary uses the first pronunciation for each spelling.
// Give Kokoro a different sound only where the surrounding words help.
const pronunciations = {
  read(before, after) {
    const baseForm = /\b(?:to|will|can|could|would|should|must|may|might|do|does|did|please|(?:wo|ca|could|would|should|do|does|did)n['’]t)(?:\s+not)?\s*$/i;
    const perfect = /(?:\b(?:have|has|had)|['’]ve)(?:\s+(?:already|just|never|not))*\s*$/i;
    const pastBefore = /\b(?:yesterday|last (?:night|week|month|year))\b(?:,?\s+(?:[\p{L}]+\s+){0,3})$/iu;
    const pastAfter = /^(?:\s+(?!(?:and|but|or|that|if|when|because|so)\b)[\p{L}]+){0,6}\s+(?:yesterday|last (?:night|week|month|year)|(?:a|two|three) (?:days?|weeks?) ago)(?=\s|[.,!?;:]|$)/iu;
    const past = !baseForm.test(before) && (perfect.test(before) || pastBefore.test(before) || pastAfter.test(after));
    return past ? "ɹˈɛd" : "ɹˈid";
  },
  wind(before, after) {
    const winding = /^(?:\s+up)?\s+(?:the|a|my|your|this)\s+(?:clock|watch|toy|string|rope|yarn)\b/i.test(after) ||
      (/\b(?:to|please|let['’]s)\s*$/i.test(before) && /^\s+(?:up|down)\b/i.test(after));
    return winding ? "wˈInd" : "wˈɪnd";
  },
  live(before, after) {
    const adjective = /\b(?:go|goes|going|went|gone|is|are|was|were)\s*$/i.test(before) ||
      /^\s+(?:music|concert|show|broadcast|stream|performance|audience|animals|coverage|on (?:TV|television))\b/i.test(after);
    return adjective ? "lˈIv" : "lˈɪv";
  },
  lead(before, after) {
    const metal = /\bmade (?:of|from)\s*$/i.test(before) ||
      /^\s+(?:pipes?|paint|poisoning|pencils?)\b/i.test(after);
    return metal ? "lˈɛd" : "lˈid";
  },
  close(before, after) {
    const verb = /\bplease\s*$/i.test(before) ||
      /^\s+(?:your|the|my|his|her|their|this|that|a)\s+(?:doors?|windows?|books?|boxes|box|eyes|lids?)\b/i.test(after);
    return verb ? "klˈOz" : "klˈOs";
  },
};

export function pronunciationInput(text) {
  // Keep the original spelling for the timed word highlight.
  const matches = Array.from(text.matchAll(/[\p{L}]+(?:['’\-][\p{L}]+)*/gu));
  const items = [];
  let from = 0;
  for (const match of matches) {
    const spelling = match[0];
    const word = spelling.toLowerCase();
    if (!Object.hasOwn(pronunciations, word)) continue;
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + spelling.length);
    if (match.index > from) items.push(text.slice(from, match.index));
    items.push({ type: "phonetic", value: pronunciations[word](before, after), subtitles: spelling });
    from = match.index + spelling.length;
  }
  if (!items.length) return text;
  if (from < text.length) items.push(text.slice(from));
  return items;
}
