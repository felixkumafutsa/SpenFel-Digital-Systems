import { DEFAULT_BASE_CURRENCY } from './financeConstants';
import { normalizeText, roundMoney, toDateInputValue } from './financeUtils';

const ACCEPTED_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/heic',
  'image/heif',
];

export const FINANCE_RECEIPT_ACCEPT = '.pdf,image/*';
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

export function isSupportedReceipt(file) {
  if (!file) return false;
  if (ACCEPTED_TYPES.includes(file.type)) return true;
  const name = String(file.name || '').toLowerCase();
  return /\.(pdf|png|jpe?g|webp|heic|heif)$/i.test(name);
}

export function isPdfReceipt(file) {
  if (!file) return false;
  return file.type === 'application/pdf' || /\.pdf$/i.test(String(file.name || ''));
}

export function isImageReceipt(file) {
  if (!file) return false;
  return String(file.type || '').startsWith('image/') || /\.(png|jpe?g|webp|heic|heif)$/i.test(String(file.name || ''));
}

function cleanLine(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function parseAmount(raw) {
  if (raw == null) return null;
  const cleaned = String(raw)
    .replace(/[A-Z]{2,3}\s*/gi, '')
    .replace(/[$£€]/g, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return roundMoney(n);
}

function monthIndex(name) {
  const months = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
    may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
    september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
  };
  return months[String(name || '').toLowerCase()];
}

function toIsoDate(year, month, day) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return '';
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return '';
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function normalizeDateCandidate(value) {
  const raw = cleanLine(value).replace(/[.,]/g, '');
  if (!raw) return '';

  let match = raw.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (match) return toIsoDate(match[1], match[2], match[3]);

  match = raw.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2})\b/);
  if (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    // Prefer day-first (common on invoices); fall back to month-first when obvious.
    if (a > 12 && b <= 12) return toIsoDate(match[3], b, a);
    if (b > 12 && a <= 12) return toIsoDate(match[3], a, b);
    return toIsoDate(match[3], b, a);
  }

  match = raw.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b/);
  if (match) {
    const m = monthIndex(match[2]);
    if (m != null) return toIsoDate(match[3], m + 1, match[1]);
  }

  match = raw.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})\s+(20\d{2})\b/);
  if (match) {
    const m = monthIndex(match[1]);
    if (m != null) return toIsoDate(match[3], m + 1, match[2]);
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime()) && /20\d{2}/.test(raw)) return toDateInputValue(parsed);
  return '';
}

function scoreDateLine(line) {
  const l = line.toLowerCase();
  let score = 0;
  if (/\b(invoice date|date issued|issue date|transaction date|payment date|paid on|date)\b/.test(l)) score += 5;
  if (/\b(due date|due)\b/.test(l)) score -= 2;
  if (/\b(period|statement)\b/.test(l)) score -= 1;
  return score;
}

export function extractDate(text) {
  const lines = String(text || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  const candidates = [];
  const patterns = [
    /\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2})\b/g,
    /\b(\d{1,2}[-/]\d{1,2}[-/]20\d{2})\b/g,
    /\b(\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2})\b/g,
    /\b([A-Za-z]{3,9}\s+\d{1,2}\s+20\d{2})\b/g,
  ];

  lines.forEach((line, index) => {
    patterns.forEach((pattern) => {
      for (const match of line.matchAll(pattern)) {
        const iso = normalizeDateCandidate(match[1]);
        if (iso) candidates.push({ iso, score: scoreDateLine(line) - index * 0.01, line });
      }
    });
  });

  if (candidates.length === 0) {
    const inline = String(text || '').match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]20\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2}|[A-Za-z]{3,9}\s+\d{1,2}\s+20\d{2})\b/);
    return inline ? normalizeDateCandidate(inline[1]) : '';
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].iso;
}

function detectCurrency(text) {
  const upper = String(text || '').toUpperCase();
  if (/\bMWK\b|\bMALAWI KWACHA\b|MK\s*[0-9]/.test(upper)) return 'MWK';
  if (/\bUSD\b|\bUS\$|\$\s*[0-9]/.test(upper)) return 'USD';
  if (/\bZAR\b|\bR\s*[0-9]/.test(upper)) return 'ZAR';
  if (/\bGBP\b|£\s*[0-9]/.test(upper)) return 'GBP';
  if (/\bEUR\b|€\s*[0-9]/.test(upper)) return 'EUR';
  return DEFAULT_BASE_CURRENCY;
}

function collectMoneyCandidates(text) {
  const lines = String(text || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  const candidates = [];
  const amountPattern = /(?:MWK|USD|ZAR|GBP|EUR|MK|K|US\$|[$£€])?\s*([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2}))/gi;
  lines.forEach((line, index) => {
    for (const match of line.matchAll(amountPattern)) {
      const amount = parseAmount(match[1]);
      if (amount == null) continue;
      const lower = line.toLowerCase();
      let score = 0;
      if (/\b(total|amount due|grand total|balance due|amount paid|total paid|payment|paid)\b/.test(lower)) score += 8;
      if (/\b(subtotal|sub total)\b/.test(lower)) score += 2;
      if (/\b(fee|charge|vat|tax)\b/.test(lower)) score -= 2;
      if (/\b(invoice|receipt|ref|reference|no|number|#)\b/.test(lower)) score -= 3;
      if (/[A-Z]{2,3}\s*[0-9]/.test(line) || /[$£€]/.test(line)) score += 1;
      score -= index * 0.01;
      candidates.push({ amount, score, line });
    }
  });
  candidates.sort((a, b) => b.score - a.score || b.amount - a.amount);
  return candidates;
}

export function extractAmount(text) {
  const candidates = collectMoneyCandidates(text);
  if (candidates.length === 0) return null;
  const strong = candidates.find((item) => item.score >= 5);
  return (strong || candidates[0]).amount;
}

export function extractFee(text) {
  const lines = String(text || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  for (const line of lines) {
    if (!/\b(fee|service charge|bank charge|processing fee|transaction fee)\b/i.test(line)) continue;
    const match = line.match(/([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2}))/);
    const amount = parseAmount(match?.[1]);
    if (amount != null) return amount;
  }
  return null;
}

export function extractReference(text) {
  const patterns = [
    /\b(?:invoice\s*(?:no|number|#)?|inv\s*(?:no|number|#)?|receipt\s*(?:no|number|#)?|reference|ref(?:erence)?\s*(?:no|number|#)?|transaction\s*(?:id|no|number|#))\s*[:#-]?\s*([A-Z0-9][A-Z0-9\-\/]{3,40})\b/i,
    /\b(INV[-\/]?[A-Z0-9\-\/]{3,40})\b/i,
    /\b(REC[-\/]?[A-Z0-9\-\/]{3,40})\b/i,
  ];
  for (const pattern of patterns) {
    const match = String(text || '').match(pattern);
    if (match?.[1]) return cleanLine(match[1]).slice(0, 120);
  }
  return '';
}

function looksLikeNoise(line) {
  const lower = line.toLowerCase();
  if (line.length < 4 || line.length > 90) return true;
  if (/^(invoice|receipt|tax invoice|statement|quotation|quote|page \d+)/i.test(lower)) return true;
  if (/^\d[\d\s.,:/-]*$/.test(line)) return true;
  if (/\b(total|subtotal|amount due|balance|vat|tax|date|due date|phone|email|www|https?:)\b/i.test(lower)) return true;
  return false;
}

export function extractVendor(text) {
  const lines = String(text || '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  const labeled = lines.find((line) => /^(from|vendor|supplier|merchant|payee|company)\s*[:\-]/i.test(line));
  if (labeled) return labeled.replace(/^(from|vendor|supplier|merchant|payee|company)\s*[:\-]\s*/i, '').slice(0, 160);

  for (const line of lines.slice(0, 12)) {
    if (looksLikeNoise(line)) continue;
    if (/[A-Za-z]/.test(line)) return line.slice(0, 160);
  }
  return '';
}

export function suggestFinanceFields(text, { fileName = '' } = {}) {
  const raw = String(text || '');
  const date = extractDate(raw);
  const amount = extractAmount(raw);
  const feeAmount = extractFee(raw);
  const currency = detectCurrency(raw);
  const reference = extractReference(raw);
  const vendor = extractVendor(raw);

  const descriptionParts = [];
  if (vendor) descriptionParts.push(vendor);
  if (reference && !/invoice|receipt|ref/i.test(vendor || '')) descriptionParts.push(reference);
  let description = descriptionParts.join(' - ').slice(0, 160);
  if (!description && fileName) {
    description = cleanLine(fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')).slice(0, 160);
  }

  return {
    date,
    amount: amount != null ? String(amount) : '',
    currency: currency || DEFAULT_BASE_CURRENCY,
    reference,
    description,
    feeAmount: feeAmount != null ? String(feeAmount) : '',
    vendor,
  };
}

export function hasExtractedValues(suggestion) {
  if (!suggestion) return false;
  return Boolean(suggestion.date || suggestion.amount || suggestion.reference || suggestion.description || suggestion.feeAmount || (suggestion.currency && suggestion.currency !== DEFAULT_BASE_CURRENCY));
}
