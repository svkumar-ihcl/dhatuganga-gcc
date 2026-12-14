/**
 * Sanitizes LLM/agent text for natural voice synthesis (TTS) and voice transcripts:
 * - Removes raw UUID strings so TTS never reads hex IDs aloud.
 * - Removes markdown symbols (*, #, _, `, ~, |, >, •) and emojis.
 * - Replaces hyphens/dashes and slashes with natural spaces so TTS never says "dash" or "slash".
 */
export function sanitizeForSpeech(text: string): string {
  if (!text) return "";

  return text
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      ""
    )
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    .replace(/->|=>|→/g, " to ")
    .replace(/[\/\\—–-]+/g, " ")
    .replace(/[*#_`~|>•[\]]+/g, "")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}
