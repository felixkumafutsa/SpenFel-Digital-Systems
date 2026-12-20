import * as XLSXNamespace from 'xlsx';
import { DEFAULT_CURRENCY, LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES } from './crmConstants';
import {
  collectDedupeKeys,
  normalizeEmail,
  normalizePhone,
  normalizeText,
  validateLead,
} from './crmUtils';

export const HEADER_ALIASES = {
  organisationname: 'organisationName',
  leadname: 'organisationName',
  name: 'organisationName',
  organization: 'organisationName',
  company: 'organisationName',
  product: 'productService',
  productorservice: 'productService',
  service: 'productService',
  email: 'email',
  whatsapp: 'whatsapp',
  whatsappphone: 'whatsapp',
  status: 'status',
  nextsteps: 'nextAction',
  nextaction: 'nextAction',
  contactperson: 'contactPerson',
  contact: 'contactPerson',
  phone: 'phone',
  phonenumber: 'phone',
  contactposition: 'contactPosition',
  position: 'contactPosition',
  industry: 'industry',
  website: 'website',
  leadsource: 'leadSource',
  source: 'leadSource',
  priority: 'priority',
  nextfollowupdate: 'nextFollowUpDate',
  followupdate: 'nextFollowUpDate',
  generalnotes: 'generalNotes',
  notes: 'generalNotes',
  opportunitydescription: 'opportunityDescription',
  description: 'opportunityDescription',
  estimatedvalue: 'estimatedValue',
  value: 'estimatedValue',
  currency: 'currency',
  lossreason: 'lossReason',
};

const IMPORT_HEADERS = [
  'organisationName', 'industry', 'website', 'contactPerson', 'contactPosition', 'email', 'phone', 'whatsapp',
  'productService', 'opportunityDescription', 'estimatedValue', 'currency', 'leadSource', 'status',
  'priority', 'nextAction', 'nextFollowUpDate', 'generalNotes', 'lossReason',
];

export function normalizeHeader(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function guessMapping(headers) {
  const mapping = {};
  headers.forEach((header) => {
    const key = HEADER_ALIASES[normalizeHeader(header)];
    if (key && !Object.values(mapping).includes(key)) mapping[header] = key;
  });
  return mapping;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function validYmd(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function toYmd(year, month, day) {
  return validYmd(year, month, day) ? `${year}-${pad2(month)}-${pad2(day)}` : '';
}

function toLocalYmd(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return toYmd(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function normalizeYear(value) {
  const year = Number(value);
  if (year >= 100) return year;
  return year >= 70 ? 1900 + year : 2000 + year;
}

export function excelSerialToDateInput(serial) {
  const value = Number(serial);
  if (!Number.isFinite(value) || value <= 0) return '';
  // Excel's 1900 date system includes a fictitious 1900-02-29 at serial 60.
  const wholeDays = Math.floor(value);
  const epoch = wholeDays < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
  const date = new Date(epoch + wholeDays * 86400000);
  if (Number.isNaN(date.getTime())) return '';
  return toYmd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/**
 * Accepts Excel date cells (Date), Excel serials (number or numeric string),
 * ISO values and common day-first strings such as 31/12/2024.
 */
export function parseDateCell(value) {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) return toLocalYmd(value);
  if (typeof value === 'number' && Number.isFinite(value)) return excelSerialToDateInput(value);

  const text = normalizeText(value);
  if (!text) return '';

  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (iso) return toYmd(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const ymdSlash = text.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})$/);
  if (ymdSlash) return toYmd(Number(ymdSlash[1]), Number(ymdSlash[2]), Number(ymdSlash[3]));

  if (/^\d+(\.\d+)?$/.test(text)) return excelSerialToDateInput(Number(text));

  const dmy = text.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = normalizeYear(dmy[3]);
    if (first > 12 && second <= 12) return toYmd(year, second, first);
    if (second > 12 && first <= 12) return toYmd(year, first, second);
    return toYmd(year, second, first); // day-first default
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? '' : toLocalYmd(parsed);
}

export function parseNumberCell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  const text = normalizeText(value);
  if (!text) return '';
  const cleaned = text.replace(/[^\d.\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return '';
  const number = Number(cleaned);
  return Number.isFinite(number) ? String(number) : '';
}

function cellToText(value) {
  if (value instanceof Date) return parseDateCell(value);
  return normalizeText(value);
}

function canonicalize(value, options, fallback = '') {
  const text = normalizeText(value);
  if (!text) return fallback;
  if (options.includes(text)) return text;
  const matched = options.find((option) => option.toLowerCase() === text.toLowerCase());
  return matched || fallback;
}

export function parseWorkbook(fileBuffer) {
  const workbook = XLSXNamespace.read(fileBuffer, { type: 'array', cellDates: true, cellNF: false, cellText: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSXNamespace.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: false });
  if (rows.length === 0) return { headers: [], rows: [] };
  const headers = rows[0].map((header, index) => normalizeText(header) || `Column ${index + 1}`);
  const dataRows = rows.slice(1).filter((row) => row.some((cell) => normalizeText(cell) !== ''));
  return { headers, rows: dataRows };
}

export function buildImportRecord(row, headers, mapping) {
  const record = Object.fromEntries(IMPORT_HEADERS.map((key) => [key, '']));
  record.currency = DEFAULT_CURRENCY;
  record.status = 'New';
  record.priority = 'Medium';

  headers.forEach((header, index) => {
    const target = mapping[header];
    if (!target) return;
    const cell = row[index];
    if (target === 'nextFollowUpDate') {
      record[target] = parseDateCell(cell);
      return;
    }
    if (target === 'estimatedValue') {
      record[target] = parseNumberCell(cell);
      return;
    }
    const value = cellToText(cell);
    if (value !== '') record[target] = value;
  });

  record.email = normalizeEmail(record.email);
  record.phone = normalizePhone(record.phone);
  record.whatsapp = normalizePhone(record.whatsapp);
  record.status = canonicalize(record.status, LEAD_STATUSES, 'New');
  record.priority = canonicalize(record.priority, LEAD_PRIORITIES, 'Medium');
  record.currency = normalizeText(record.currency) || DEFAULT_CURRENCY;
  if (record.leadSource && !LEAD_SOURCES.includes(record.leadSource)) {
    record.leadSource = canonicalize(record.leadSource, LEAD_SOURCES, 'Other');
  }
  return record;
}

function uniqueMatches(existingKeyMap, keys) {
  const matches = new Map();
  keys.forEach((key) => {
    const entries = existingKeyMap.get(key) || [];
    entries.forEach((entry) => {
      if (entry?.id && !matches.has(entry.id)) matches.set(entry.id, entry);
    });
  });
  return Array.from(matches.values());
}

/**
 * Assess every input row exactly once. Invalid rows are "skipped"; valid rows
 * are either importable or flagged as duplicates (existing record or earlier
 * row in the same file).
 */
export function assessImportRows({ rows = [], headers = [], mapping = {}, existingKeyMap = new Map() } = {}) {
  const totalRows = rows.length;
  const validEntries = [];
  const invalidEntries = [];
  const seenKeys = new Map();

  rows.forEach((row, index) => {
    const rowIndex = index + 2;
    const record = buildImportRecord(row, headers, mapping);
    const errors = validateLead(record);
    if (!normalizeText(record.organisationName) || Object.keys(errors).length > 0) {
      const reason = !normalizeText(record.organisationName)
        ? 'Missing organisation name.'
        : Object.values(errors)[0];
      invalidEntries.push({ rowIndex, record, errors, reason });
      return;
    }

    const keys = collectDedupeKeys(record);
    const existingMatches = uniqueMatches(existingKeyMap, keys);
    const batchMatches = [];
    const batchSeen = new Set();
    keys.forEach((key) => {
      const prior = seenKeys.get(key);
      if (prior && !batchSeen.has(prior.rowIndex)) {
        batchSeen.add(prior.rowIndex);
        batchMatches.push(prior);
      }
    });
    keys.forEach((key) => {
      if (!seenKeys.has(key)) {
        seenKeys.set(key, { rowIndex, organisationName: record.organisationName });
      }
    });

    validEntries.push({
      rowIndex,
      record,
      isDuplicate: existingMatches.length > 0 || batchMatches.length > 0,
      existingMatches,
      batchMatches,
    });
  });

  return {
    totalRows,
    validEntries,
    invalidEntries,
    duplicateEntries: validEntries.filter((entry) => entry.isDuplicate),
  };
}

/**
 * Every input row must end up in exactly one of imported, skipped or failed.
 */
export function summarizeImportResult({
  totalRows = 0,
  imported = 0,
  failed = 0,
  invalid = 0,
  duplicateSkipped = 0,
  manualSkipped = 0,
} = {}) {
  const skipped = invalid + duplicateSkipped + manualSkipped;
  const accounted = imported + failed + skipped;
  return {
    totalRows,
    imported,
    failed,
    invalid,
    duplicateSkipped,
    manualSkipped,
    skipped,
    accounted,
    consistent: accounted === totalRows,
  };
}
