import { isValidDateInput, normalizeText } from './crmUtils';

export const NEXT_ACTION_MAX = 240;
export const GENERAL_NOTES_MAX = 4000;

export function buildFollowUpPayload(values = {}) {
  const rawDate = normalizeText(values.nextFollowUpDate);
  return {
    nextAction: normalizeText(values.nextAction).slice(0, NEXT_ACTION_MAX),
    nextFollowUpDate: isValidDateInput(rawDate) ? rawDate : '',
    generalNotes: normalizeText(values.generalNotes).slice(0, GENERAL_NOTES_MAX),
  };
}

export function describeFollowUpChange(before = {}, after = {}) {
  const lines = [
    `Next action: ${normalizeText(after.nextAction) || '—'}`,
    `Next follow-up date: ${normalizeText(after.nextFollowUpDate) || '—'}`,
  ];
  if (normalizeText(before.generalNotes) !== normalizeText(after.generalNotes)) {
    lines.push(`Notes: ${normalizeText(after.generalNotes) || '—'}`);
  }
  return lines.join('\n');
}

export function hasFollowUpChange(before = {}, after = {}) {
  return (
    normalizeText(before.nextAction) !== normalizeText(after.nextAction)
    || normalizeText(before.nextFollowUpDate) !== normalizeText(after.nextFollowUpDate)
    || normalizeText(before.generalNotes) !== normalizeText(after.generalNotes)
  );
}
