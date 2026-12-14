/**
 * Sanitizes LLM/agent text for natural voice synthesis (TTS) and voice transcripts:
 * - Removes raw UUID strings so TTS never reads hex IDs aloud.
 * - Removes markdown symbols (*, #, _, `, ~, |, >, •) and emojis.
 * - Replaces hyphens/dashes and slashes with natural spaces so TTS never says "dash" or "slash".
 */
export function sanitizeForSpeech(text: string): string {
  if (!text) return "";

  return text
    // Remove raw UUIDs (v1-v5)
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      ""
    )
    // Remove emojis & pictographs
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "")
    // Replace arrows with spoken "to"
    .replace(/->|=>|→/g, " to ")
    // Replace slashes & dashes/hyphens with spaces
    .replace(/[\/\\—–-]+/g, " ")
    // Strip markdown and special symbols
    .replace(/[*#_`~|>•[\]]+/g, "")
    // Clean extra whitespace and punctuation spacing
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}
