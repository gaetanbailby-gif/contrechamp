/**
 * Formatage (français) — fonctions pures, sans dépendance au fuseau horaire.
 */

const MONTHS_FR = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

/** 84 → '1:24' ; 3725 → '1:02:05'. Valeurs négatives / non finies → '0:00'. */
export function formatDuration(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

/**
 * '1:24' → 84 ; '90' → 90 ; '1:02:05' → 3725 ; '1:24.5' → 84.5.
 * Invalide (vide, négatif, minutes/secondes ≥ 60 après un « : ») → null.
 */
export function parseDuration(input: string): number | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (trimmed === '') return null;
  const parts = trimmed.split(':');
  if (parts.length > 3) return null;
  const num = /^\d+(?:[.,]\d+)?$/;
  const int = /^\d+$/;
  if (parts.length === 1) {
    if (!num.test(parts[0])) return null;
    return Number(parts[0].replace(',', '.'));
  }
  const last = parts[parts.length - 1];
  if (!num.test(last)) return null;
  const sec = Number(last.replace(',', '.'));
  if (sec >= 60) return null;
  const head = parts.slice(0, -1);
  if (!head.every((p) => int.test(p))) return null;
  if (head.length === 1) {
    return Number(head[0]) * 60 + sec;
  }
  const minutes = Number(head[1]);
  if (minutes >= 60) return null;
  return Number(head[0]) * 3600 + minutes * 60 + sec;
}

/**
 * '2026-12-12' → '12 déc. 2026' ; '2027-01-01' → '1er janv. 2027'.
 * La date est lue telle qu'écrite (parsing manuel de 'YYYY-MM-DD', aussi pour
 * une date-heure) : le résultat ne dépend jamais du fuseau de l'appareil.
 * Entrée non reconnue → renvoyée telle quelle.
 */
export function formatDateFr(iso: string): string {
  if (typeof iso !== 'string') return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return iso;
  const dayLabel = day === 1 ? '1er' : String(day);
  return `${dayLabel} ${MONTHS_FR[month - 1]} ${year}`;
}

/** Retire la ponctuation de tête (guillemets, parenthèses…). Sans regex Unicode (Hermes). */
function stripLeadingNonAlnum(word: string): string {
  const chars = Array.from(word);
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    const isLetter = ch.toLowerCase() !== ch.toUpperCase();
    if (isLetter || (ch >= '0' && ch <= '9')) break;
    i++;
  }
  return chars.slice(i).join('');
}

/** 'Jean-Luc Martin' → 'JM' ; 'Alice' → 'A' ; '' → '?'. */
export function initials(name: string): string {
  if (typeof name !== 'string') return '?';
  const words = name
    .trim()
    .split(/\s+/)
    .map(stripLeadingNonAlnum)
    .filter((w) => w.length > 0);
  if (words.length === 0) return '?';
  const first = (w: string) => (Array.from(w)[0] ?? '').toUpperCase();
  if (words.length === 1) return first(words[0]);
  return first(words[0]) + first(words[words.length - 1]);
}
