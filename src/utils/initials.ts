/**
 * Returns consistent 2-letter initials for an athlete's name across all UI screens.
 * e.g. "Test Athlete" -> "TA", "Mohammad" -> "MO", "" -> "WA".
 */
export function getAthleteInitials(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return 'WA';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}
