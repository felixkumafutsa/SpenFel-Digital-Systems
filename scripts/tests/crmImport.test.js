import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  applyMappingSelection,
  assessImportRows,
  buildImportRecord,
  excelSerialToDateInput,
  guessMapping,
  normalizeHeader,
  parseDateCell,
  parseNumberCell,
  parseWorkbook,
  summarizeImportResult,
} from '../../src/admin/crm/crmImportUtils.js';

function buildWorkbookBuffer(rows, sheetName = 'Leads') {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
}

test('parses Excel dates, serials, ISO strings, and day-first strings', () => {
  assert.equal(parseDateCell(new Date(2025, 0, 15)), '2025-01-15');
  assert.equal(excelSerialToDateInput(45672), '2025-01-15');
  assert.equal(parseDateCell(45672), '2025-01-15');
  assert.equal(parseDateCell('45672'), '2025-01-15');
  assert.equal(parseDateCell('2025-01-15'), '2025-01-15');
  assert.equal(parseDateCell('2025/01/15'), '2025-01-15');
  assert.equal(parseDateCell('15/01/2025'), '2025-01-15');
  assert.equal(parseDateCell('01/15/2025'), '2025-01-15');
  assert.equal(parseDateCell('2025-13-40'), '');
  assert.equal(parseDateCell('not a date'), '');
  assert.equal(parseDateCell(''), '');
  assert.equal(parseDateCell(0), '');
});

test('parses numbers from formatted spreadsheet cells', () => {
  assert.equal(parseNumberCell(1000), '1000');
  assert.equal(parseNumberCell('MWK 1,250.50'), '1250.5');
  assert.equal(parseNumberCell('—'), '');
  assert.equal(parseNumberCell(''), '');
});

test('normalizes headers and guesses column mappings', () => {
  assert.equal(normalizeHeader('Next Follow-up Date'), 'nextfollowupdate');
  assert.equal(normalizeHeader('Lead Name'), 'leadname');
  const mapping = guessMapping([
    'Lead Name', 'Product', 'Email', 'Whatsapp', 'Status', 'Next Steps', 'Next Follow-up Date', 'Company',
  ]);
  assert.equal(mapping['Lead Name'], 'organisationName');
  assert.equal(mapping.Product, 'productService');
  assert.equal(mapping.Email, 'email');
  assert.equal(mapping.Whatsapp, 'whatsapp');
  assert.equal(mapping.Status, 'status');
  assert.equal(mapping['Next Steps'], 'nextAction');
  assert.equal(mapping['Next Follow-up Date'], 'nextFollowUpDate');
  assert.equal(mapping.Company, undefined);
});

test('builds import records with defaults and canonical values', () => {
  const headers = ['Lead Name', 'Product', 'Email', 'Status', 'Priority', 'Next Follow-up Date', 'Estimated Value', 'Lead Source'];
  const mapping = guessMapping(headers);
  const record = buildImportRecord(
    ['Acme', 'Website', 'INFO@ACME.COM', 'new', 'high', new Date(2025, 0, 15), '1,250.50', 'website'],
    headers,
    mapping,
  );
  assert.equal(record.organisationName, 'Acme');
  assert.equal(record.productService, 'Website');
  assert.equal(record.email, 'info@acme.com');
  assert.equal(record.status, 'New');
  assert.equal(record.priority, 'High');
  assert.equal(record.nextFollowUpDate, '2025-01-15');
  assert.equal(record.estimatedValue, '1250.5');
  assert.equal(record.leadSource, 'Website');
  assert.equal(record.currency, 'MWK');

  const empty = buildImportRecord([], headers, mapping);
  assert.equal(empty.status, 'New');
  assert.equal(empty.priority, 'Medium');
  assert.equal(empty.currency, 'MWK');
  assert.equal(empty.organisationName, '');
});

test('assesses every row exactly once and flags existing and in-file duplicates', () => {
  const headers = ['Lead Name', 'Email', 'Phone', 'Product'];
  const mapping = guessMapping(headers);
  const rows = [
    ['Acme', 'info@acme.com', '+265 999 111 222', 'Website'],
    ['', 'missing@example.com', '', 'CRM'],
    ['Existing Co', 'existing@example.com', '', 'CRM'],
    ['Acme', 'other@acme.com', '', 'CRM'],
  ];
  const existingKeyMap = new Map([
    ['email:existing@example.com', [{ id: 'lead-1', organisationName: 'Existing Co' }]],
  ]);
  const assessed = assessImportRows({ rows, headers, mapping, existingKeyMap });

  assert.equal(assessed.totalRows, 4);
  assert.equal(assessed.invalidEntries.length, 1);
  assert.equal(assessed.invalidEntries[0].rowIndex, 3);
  assert.equal(assessed.validEntries.length, 3);
  assert.equal(assessed.duplicateEntries.length, 2);
  assert.deepEqual(assessed.duplicateEntries.map((entry) => entry.rowIndex).sort(), [4, 5]);

  const existingDuplicate = assessed.validEntries.find((entry) => entry.rowIndex === 4);
  assert.equal(existingDuplicate.existingMatches[0].id, 'lead-1');

  const batchDuplicate = assessed.validEntries.find((entry) => entry.rowIndex === 5);
  assert.equal(batchDuplicate.batchMatches[0].rowIndex, 2);

  const accountedRows = [
    ...assessed.validEntries.map((entry) => entry.rowIndex),
    ...assessed.invalidEntries.map((entry) => entry.rowIndex),
  ];
  assert.deepEqual(accountedRows.sort((a, b) => a - b), [2, 3, 4, 5]);
});

test('summarizes imports so every input row is imported, skipped, or failed', () => {
  const summary = summarizeImportResult({
    totalRows: 10,
    imported: 6,
    failed: 1,
    invalid: 2,
    duplicateSkipped: 1,
    manualSkipped: 0,
  });
  assert.deepEqual(summary, {
    totalRows: 10,
    imported: 6,
    failed: 1,
    invalid: 2,
    duplicateSkipped: 1,
    manualSkipped: 0,
    skipped: 3,
    accounted: 10,
    consistent: true,
  });

  const allInvalid = summarizeImportResult({
    totalRows: 2,
    imported: 0,
    failed: 0,
    invalid: 2,
  });
  assert.equal(allInvalid.failed, 0);
  assert.equal(allInvalid.skipped, 2);
  assert.equal(allInvalid.consistent, true);

  const inconsistent = summarizeImportResult({
    totalRows: 2,
    imported: 1,
    failed: 2,
    invalid: 1,
  });
  assert.equal(inconsistent.consistent, false);
});

test('reads workbooks, filters blank rows, and preserves dates and numbers', () => {
  const buffer = buildWorkbookBuffer([
    ['Lead Name', 'Product', 'Email', 'Next Follow-up Date', 'Estimated Value'],
    ['Acme', 'Website', 'info@acme.com', new Date(2025, 0, 15), 1200],
    ['Beta', 'CRM', 'beta@example.com', 45672, '2,500'],
    ['', '', '', '', ''],
  ]);
  const parsed = parseWorkbook(buffer);
  assert.deepEqual(parsed.headers, ['Lead Name', 'Product', 'Email', 'Next Follow-up Date', 'Estimated Value']);
  assert.equal(parsed.rows.length, 2);

  const mapping = guessMapping(parsed.headers);
  const first = buildImportRecord(parsed.rows[0], parsed.headers, mapping);
  const second = buildImportRecord(parsed.rows[1], parsed.headers, mapping);
  assert.equal(first.organisationName, 'Acme');
  assert.equal(first.nextFollowUpDate, '2025-01-15');
  assert.equal(first.estimatedValue, '1200');
  assert.equal(second.nextFollowUpDate, '2025-01-15');
  assert.equal(second.estimatedValue, '2500');

  const headerOnly = parseWorkbook(buildWorkbookBuffer([['Lead Name', 'Email']]));
  assert.equal(headerOnly.rows.length, 0);

  const blankSheet = XLSX.utils.aoa_to_sheet([]);
  const blankWorkbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(blankWorkbook, blankSheet, 'Empty');
  const blankBuffer = XLSX.write(blankWorkbook, { type: 'array', bookType: 'xlsx' });
  assert.deepEqual(parseWorkbook(blankBuffer), { headers: [], rows: [], sheetName: '', headerRowNumber: 1 });
});

test('detects the lead sheet and header row below title rows, keeping real row numbers', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['Quarterly register'],
    ['Generated by finance'],
  ]), 'Notes');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['Lead register — 2026'],
    [''],
    ['Lead Name', 'Email', 'Email', 'Next Follow-up Date'],
    ['Acme', 'info@acme.com', 'copy@acme.com', new Date(2025, 0, 15)],
    ['', '', '', ''],
    ['Beta', 'beta@example.com', '', '2025-01-16'],
  ]), 'Leads');
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });

  const parsed = parseWorkbook(buffer);
  assert.equal(parsed.sheetName, 'Leads');
  assert.equal(parsed.headerRowNumber, 3);
  assert.deepEqual(parsed.headers, ['Lead Name', 'Email', 'Email (2)', 'Next Follow-up Date']);
  assert.deepEqual(parsed.rows.map((row) => row.rowNumber), [4, 6]);

  const mapping = guessMapping(parsed.headers);
  assert.equal(mapping.Email, 'email');
  assert.equal(mapping['Email (2)'], undefined);
  assert.equal(applyMappingSelection(mapping, 'Email (2)', 'phone')['Email (2)'], 'phone');
  const remapped = applyMappingSelection(mapping, 'Email (2)', 'email');
  assert.equal(remapped.Email, '');
  assert.equal(remapped['Email (2)'], 'email');

  const assessed = assessImportRows({ rows: parsed.rows, headers: parsed.headers, mapping, headerRowNumber: parsed.headerRowNumber });
  assert.deepEqual(
    [...assessed.validEntries, ...assessed.invalidEntries].map((entry) => entry.rowIndex),
    [4, 6],
  );
});

test('runs the import pipeline end to end without double counting', () => {
  const buffer = buildWorkbookBuffer([
    ['Lead Name', 'Email', 'Product'],
    ['Alpha', 'alpha@example.com', 'CRM'],
    ['Beta', 'beta@example.com', 'CRM'],
    ['', 'invalid@example.com', 'CRM'],
    ['Alpha', 'alpha2@example.com', 'CRM'],
    ['Existing', 'existing@example.com', 'CRM'],
  ]);
  const parsed = parseWorkbook(buffer);
  const mapping = guessMapping(parsed.headers);
  const existingKeyMap = new Map([
    ['email:existing@example.com', [{ id: 'lead-x', organisationName: 'Existing' }]],
  ]);
  const assessed = assessImportRows({
    rows: parsed.rows,
    headers: parsed.headers,
    mapping,
    existingKeyMap,
  });
  const importable = assessed.validEntries.filter((entry) => !entry.isDuplicate);
  const summary = summarizeImportResult({
    totalRows: assessed.totalRows,
    imported: importable.length,
    failed: 0,
    invalid: assessed.invalidEntries.length,
    duplicateSkipped: assessed.duplicateEntries.length,
    manualSkipped: 0,
  });

  assert.equal(summary.totalRows, 5);
  assert.equal(summary.imported, 2);
  assert.equal(summary.invalid, 1);
  assert.equal(summary.duplicateSkipped, 2);
  assert.equal(summary.skipped, 3);
  assert.equal(summary.accounted, 5);
  assert.equal(summary.consistent, true);
  assert.deepEqual(importable.map((entry) => entry.record.organisationName).sort(), ['Alpha', 'Beta']);
});
