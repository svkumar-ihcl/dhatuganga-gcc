/**
 * Lightweight browser-safe CSV cell escaper (no Node/Supabase imports).
 */
export function escapeCsvCell(value: unknown): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
