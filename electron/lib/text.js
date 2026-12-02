"use strict";
// Pure text steps between the speech engine and the paste. No I/O, so they are unit tested.

// whisper.cpp marks silence and sounds with tags: [BLANK_AUDIO], (keyboard clicking),
// *coughs*. Square brackets are always tags; parentheses and asterisks count as tags
// when they hold only lowercase words, which is how whisper writes sound descriptions.
const NON_SPEECH = /\[[^\]]*\]|\([a-z][a-z ,'-]*\)|\*[a-z][a-z ,'-]*\*/g;

function cleanTranscript(raw) {
  const text = String(raw || "")
    .replace(NON_SPEECH, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^[\s.,!?…-]*$/.test(text) ? "" : text;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Applies "from → to" replacements as whole words or phrases, ignoring case. */
function applyReplacements(text, replacements) {
  let result = text;
  for (const { from, to } of replacements || []) {
    const phrase = from.trim();
    if (!phrase) continue;
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`, "giu");
    result = result.replace(pattern, () => to);
  }
  return result;
}

/** Writes each dictionary word with the user's spelling wherever it was heard in another case. */
function applySpelling(text, words) {
  return applyReplacements(text, (words || []).map((word) => ({ from: word, to: word.trim() })));
}

/** The vocabulary hint whisper takes as its initial prompt: the user's words, in order. */
function vocabularyPrompt(words) {
  const list = (words || []).map((word) => word.trim()).filter(Boolean);
  if (!list.length) return "";
  const prompt = list.join(", ");
  return prompt.length > 800 ? prompt.slice(0, prompt.lastIndexOf(",", 800)) : prompt;
}

/** Final shape of what gets pasted. */
function finishForPaste(text, { addTrailingSpace }) {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return addTrailingSpace && !/\s$/.test(trimmed) ? `${trimmed} ` : trimmed;
}

/**
 * A cleanup model may only tidy the dictation. Text that grew a lot, or gained line breaks
 * or control characters the speaker never said, is a model answering or following
 * instructions in the dictation, and pasting that (into a terminal, say) could run it.
 */
function plausibleCleanup(original, cleaned) {
  if (!cleaned.trim()) return false;
  if (cleaned.length > original.length * 1.5 + 40) return false;
  // eslint-disable-next-line no-control-regex
  const control = /[\u0000-\u0008\u000b-\u001f\u007f]/;
  if (control.test(cleaned)) return false;
  const breaks = (value) => (value.match(/\n/g) || []).length;
  return breaks(cleaned) <= breaks(original);
}

module.exports = { plausibleCleanup, cleanTranscript, applyReplacements, applySpelling, vocabularyPrompt, finishForPaste };
