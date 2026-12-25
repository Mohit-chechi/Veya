import { addDays, clinicDate } from './time';
import type { BookingDraft, ClinicConfig } from './types';

export const immediateHelpWords =
  /can't breathe|cannot breathe|chest pain|unconscious|severe bleeding|saans nahi|सांस नहीं|साँस नहीं/i;

function normalizeConfirmation(text: string) {
  return text
    .normalize('NFKC')
    .trim()
    .replace(/[.!?।,]+$/u, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Strict spoken/typed booking confirmation matcher.
 * Rejects bare acknowledgements ("yes", "haan", "han", "okay"), hedges,
 * conditions, and negations. Requires an explicit confirm/book intent.
 */
export function isExplicitBookingConfirmation(text: string) {
  const value = normalizeConfirmation(text);
  return /^(?:(?:yes|haan|han|हाँ|हां)[, ]+(?:please[, ]+|go ahead[, ]+|and[, ]+)?)?(?:confirm(?: (?:it|the booking|the appointment|booking|appointment)| kar ?do| karo)?|book(?: it| the appointment| kar ?do| karo)|कन्फर्म (?:करो|कर दो)|बुक (?:करो|कर दो))(?: please)?$/iu.test(
    value
  ) || /^(?:yes[, ]+go ahead(?: and)? (?:confirm|book)(?: it)?|go ahead(?: and)? (?:confirm|book)(?: it)?)$/iu.test(value);
}

export function requestedBookingTime(text: string) {
  const normalized = text
    .toLowerCase()
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966));
  const match = normalized.match(/\b(0?[1-9]|1[0-2])(?:[:.]([0-5]\d))?\s*([ap])\.?m\.?\b/);
  const regional = normalized.match(
    /(?:subah|su[bv]ah|morning|सुबह|dopahar|afternoon|दोपहर|shaam|evening|शाम)\s*(?:ke\s*)?(0?[1-9]|1[0-2])(?::([0-5]\d))?\s*(?:baje|बजे)/u
  );
  const noon = /\b(noon|midday)\b/i.test(text);
  if (!match && !regional && !noon) return null;
  const period = match
    ? match[3] === 'p'
    : Boolean(regional && /dopahar|afternoon|दोपहर|shaam|evening|शाम/u.test(regional[0]));
  const hour = match || regional ? (Number((match || regional)![1]) % 12) + (period ? 12 : 0) : 12;
  const time = `${String(hour).padStart(2, '0')}:${match?.[2] || regional?.[2] || '00'}`;
  const mode = /\b(before|pehle)\b/i.test(text)
    ? 'before'
    : /\b(after|baad)\b/i.test(text)
      ? 'after'
      : /\b(around|about|near|aas.?paas|lagbhag)\b/i.test(text)
        ? 'around'
        : 'exact';
  return { time, mode };
}

/** Deterministic offline intake parser used strictly by the disclosed typed fallback. */
export function infer(text: string, draft: BookingDraft, config: ClinicConfig) {
  const lower = text.toLowerCase();
  const patch: Partial<BookingDraft> = {};
  const explicit = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (explicit) patch.date = explicit[1];
  else if (/(?:day after tomorrow|\bparso\b|परसों)/.test(lower)) patch.date = addDays(clinicDate(), 2);
  else if (/(?:tomorrow|\bkal\b|कल)/.test(lower)) patch.date = addDays(clinicDate(), 1);
  else if (
    /(?:next week|\bin (?:a|1|one) week\b|\bafter (?:a|1|one) week\b|(?:\bek|1)\s*haft[ae]\s*(?:baad|ke baad|mein)?|agle\s*haft[ae]|एक\s*हफ्ते)/.test(
      lower
    )
  )
    patch.date = addDays(clinicDate(), 7);
  else if (
    /(?:in (?:2|two) weeks|after (?:2|two) weeks|(?:\bdo|2)\s*haft[ae]\s*(?:baad|ke baad|mein)?|दो\s*हफ्ते)/.test(
      lower
    )
  )
    patch.date = addDays(clinicDate(), 14);
  else {
    const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const target = names.findIndex(n => lower.includes(n));
    const hindi = /shukr|शुक्र|jumma/.test(lower) ? 5 : -1;
    const day = target >= 0 ? target : hindi;
    if (day >= 0) {
      const current = new Date(`${clinicDate()}T12:00Z`).getUTCDay();
      patch.date = addDays(clinicDate(), (day - current + 7) % 7 || 7);
    } else if (/(?:\btoday\b|\baaj\b|आज)/.test(lower) && !/(?:baad|after|haft|week)/.test(lower))
      patch.date = clinicDate();
  }
  const tags: string[] = [];
  if (/knee|leg|घुटन|pair|ghutn/.test(lower)) tags.push('Knee / leg');
  if (/shoulder|arm|hand|kandh|कंध/.test(lower)) tags.push('Shoulder / arm / hand');
  if (/back|neck|gardan|पीठ/.test(lower)) tags.push('Back / neck');
  if (/head|sir\b|सिर/.test(lower)) tags.push('Head / face');
  if (/weak|kamzor|कमजोर/.test(lower)) tags.push('General / multiple areas');
  if (tags.length) {
    patch.bodyAreas = tags;
    patch.concern = text.replace(
      /^(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:morning|afternoon|evening))?\s*[,;]\s*/i,
      ''
    );
  } else if (/pain|dard|दर्द|concern|correction|note|spelling|नाम|name/.test(lower) && !/doctor|dr\./.test(lower))
    patch.concern = text;
  if (/follow.?up|फॉलो[ -]?अप/.test(lower)) patch.visitType = 'follow_up';
  else if (/first (visit|time)|new consultation|pehli baar|पहली बार/.test(lower))
    patch.visitType = 'consultation';
  for (const doctor of config.doctors) {
    const surname = doctor.name.split(' ')[1]?.toLowerCase();
    if (surname && lower.includes(surname)) patch.doctorId = doctor.id;
  }
  if (
    Object.keys(patch).length === 0 &&
    !requestedBookingTime(text) &&
    !/slot|time|fee|clinic|address|hours|book|appointment|doctor|availability|evening|morning|shaam|subah/.test(
      lower
    )
  )
    patch.concern = text;
  return { patch, evening: /evening|shaam|शाम|after five/.test(lower), draft };
}
