import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_LEAD,
  addDaysToDateInput,
  buildArchiveUpdate,
  buildSearchQueryTokens,
  buildSearchTokens,
  categorizeFollowUp,
  collectDedupeKeys,
  csvEscape,
  dateInRange,
  filterAndSortLeads,
  findPotentialDuplicates,
  flattenDuplicateMatches,
  followUpInRange,
  isDueToday,
  isOverdue,
  isUpcoming,
  isValidDateInput,
  leadsToCsv,
  matchesLeadFilters,
  matchesLeadSearch,
  normalizeEmail,
  normalizePhone,
  normalizeText,
  normalizeWebsite,
  sanitizeLead,
  sortLeads,
  toDateInputValue,
  validateLead,
} from '../../src/admin/crm/crmUtils.js';

test('normalizes text, email, phone, and website values', () => {
  assert.equal(normalizeText('  Acme  '), 'Acme');
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeEmail(' USER@Example.COM '), 'user@example.com');
  assert.equal(normalizePhone('+265 999 123 456'), '+265999123456');
  assert.equal(normalizePhone('0999 123 456'), '0999123456');
  assert.equal(normalizePhone(''), '');
  assert.equal(normalizeWebsite('example.com'), 'https://example.com');
  assert.equal(normalizeWebsite('http://example.com'), 'http://example.com');
});

test('converts and classifies follow-up dates against a fixed reference date', () => {
  const referenceDate = new Date('2026-06-15T12:00:00');
  assert.equal(categorizeFollowUp('2026-06-14', { referenceDate }), 'overdue');
  assert.equal(categorizeFollowUp('2026-06-15', { referenceDate }), 'today');
  assert.equal(categorizeFollowUp('2026-06-20', { referenceDate }), 'upcoming');
  assert.equal(categorizeFollowUp('2026-07-15', { referenceDate }), 'later');
  assert.equal(categorizeFollowUp('', { referenceDate }), 'none');
  assert.equal(isOverdue('2026-06-14', referenceDate), true);
  assert.equal(isDueToday('2026-06-15', referenceDate), true);
  assert.equal(isUpcoming('2026-06-20', 14, referenceDate), true);
  assert.equal(isUpcoming('2026-07-15', 14, referenceDate), false);
  assert.equal(addDaysToDateInput('2026-06-15', 3), '2026-06-18');
  assert.equal(addDaysToDateInput('2026-06-15', -1), '2026-06-14');
  assert.equal(toDateInputValue('2026-06-15'), '2026-06-15');
  assert.equal(toDateInputValue(new Date(2026, 5, 15, 23, 30)), '2026-06-15');
});

test('builds search tokens and client-side search terms', () => {
  const tokens = buildSearchTokens({
    organisationName: 'Acme Corporation',
    contactPerson: 'Jane Doe',
    email: 'Info@Acme.com',
    phone: '+265 999 123 456',
  });
  assert.ok(tokens.includes('ac'));
  assert.ok(tokens.includes('acm'));
  assert.ok(tokens.includes('acme'));
  assert.ok(tokens.includes('corp'));
  assert.ok(tokens.includes('info@acme.com'));
  assert.ok(tokens.includes('265999123456'));
  assert.deepEqual(buildSearchQueryTokens('Acme Corp'), ['acme', 'corp']);
  assert.deepEqual(buildSearchQueryTokens(' a '), []);
});

test('builds stable dedupe keys and finds duplicate leads', () => {
  const keys = collectDedupeKeys({
    organisationName: 'Acme   Corp',
    email: 'INFO@ACME.COM',
    phone: '+265 999 123 456',
    whatsapp: '0999 123 456',
  });
  assert.ok(keys.includes('name:acme corp'));
  assert.ok(keys.includes('email:info@acme.com'));
  assert.ok(keys.includes('phone:265999123456'));
  assert.ok(keys.includes('phone:0999123456'));

  const leads = [
    { id: 'a', organisationName: 'Acme Corp', email: '', phone: '', whatsapp: '', archived: false },
    { id: 'b', organisationName: 'Other Co', email: 'info@acme.com', phone: '', whatsapp: '', archived: false },
    { id: 'c', organisationName: 'Acme Corp', email: '', phone: '', whatsapp: '', archived: true },
  ];
  const matches = findPotentialDuplicates(
    { organisationName: 'Acme Corp', email: '', phone: '', whatsapp: '' },
    leads,
  );
  assert.deepEqual(matches.map((lead) => lead.id), ['a']);
  assert.deepEqual(findPotentialDuplicates(
    { organisationName: 'Acme Corp', email: '', phone: '', whatsapp: '' },
    leads,
    { ignoreId: 'a' },
  ).map((lead) => lead.id), []);

  const flattened = flattenDuplicateMatches(new Map([
    ['name:acme', [{ id: 'a', organisationName: 'Acme' }]],
    ['email:info@acme.com', [{ id: 'a', organisationName: 'Acme' }, { id: 'b', organisationName: 'Beta' }]],
  ]));
  assert.deepEqual(flattened.map((lead) => lead.id), ['a', 'b']);
  assert.deepEqual(flattenDuplicateMatches(new Map([
    ['name:acme', [{ id: 'a' }]],
    ['email:info@acme.com', [{ id: 'a' }, { id: 'b' }]],
  ]), 'a').map((lead) => lead.id), ['b']);
});

test('applies filters, search, and sorting consistently', () => {
  const lead = {
    organisationName: 'Acme Corp',
    contactPerson: 'Jane Doe',
    email: 'info@acme.com',
    phone: '+265 999 123 456',
    whatsapp: '',
    productService: 'CRM Pilot',
    leadSource: 'Website',
    status: 'New',
    priority: 'High',
    archived: false,
    createdAt: new Date(2026, 5, 10, 12, 0, 0),
    nextFollowUpDate: '2026-06-20',
  };
  assert.equal(matchesLeadSearch(lead, 'acme'), true);
  assert.equal(matchesLeadSearch(lead, 'missing'), false);
  assert.equal(matchesLeadFilters(lead, { archived: 'active', status: 'New', product: 'crm', priority: 'High' }), true);
  assert.equal(matchesLeadFilters(lead, { archived: 'active', product: 'website' }), false);
  assert.equal(matchesLeadFilters(lead, { archived: 'active', source: 'Referral' }), false);
  assert.equal(matchesLeadFilters(lead, {
    archived: 'active',
    createdFrom: '2026-06-01',
    createdTo: '2026-06-30',
    followUpFrom: '2026-06-15',
    followUpTo: '2026-06-25',
  }), true);
  assert.equal(matchesLeadFilters(lead, { archived: 'archived' }), false);
  assert.equal(dateInRange(lead.createdAt, '2026-06-11', ''), false);
  assert.equal(followUpInRange(lead.nextFollowUpDate, '', '2026-06-19'), false);

  const leads = [
    { ...lead, id: 'a', organisationName: 'Zeta', updatedAt: { toMillis: () => 1 }, createdAt: { toMillis: () => 1 }, nextFollowUpDate: '2026-06-20' },
    { ...lead, id: 'b', organisationName: 'Alpha', updatedAt: { toMillis: () => 3 }, createdAt: { toMillis: () => 3 }, nextFollowUpDate: '2026-06-10' },
    { ...lead, id: 'c', organisationName: 'Beta', updatedAt: { toMillis: () => 2 }, createdAt: { toMillis: () => 2 }, nextFollowUpDate: '2026-06-15' },
  ];
  assert.deepEqual(sortLeads(leads, 'org-asc').map((item) => item.id), ['b', 'c', 'a']);
  assert.deepEqual(sortLeads(leads, 'updated-desc').map((item) => item.id), ['b', 'c', 'a']);
  assert.deepEqual(sortLeads(leads, 'followup-asc').map((item) => item.id), ['b', 'c', 'a']);
  assert.deepEqual(filterAndSortLeads(leads, { archived: 'active', product: 'crm' }, 'acme', 'org-desc').map((item) => item.id), ['a', 'c', 'b']);
});

test('builds archive metadata and clears it on restore', () => {
  assert.deepEqual(buildArchiveUpdate({ archived: true, userId: 'admin', archivedAt: 'server-ts' }), {
    archived: true,
    archivedAt: 'server-ts',
    archivedBy: 'admin',
    updatedBy: 'admin',
  });
  assert.deepEqual(buildArchiveUpdate({ archived: false, userId: 'admin' }), {
    archived: false,
    archivedAt: null,
    archivedBy: null,
    updatedBy: 'admin',
  });
});

test('sanitizes leads and generates denormalized fields', () => {
  const record = sanitizeLead({
    organisationName: '  Acme Corp ',
    email: 'INFO@ACME.COM',
    phone: '+265 999 123 456',
    estimatedValue: '1000',
    status: 'Won',
    priority: 'High',
    leadSource: 'Website',
    nextFollowUpDate: '2026-06-20',
    lossReason: 'should be cleared',
  }, 'admin');
  assert.equal(record.organisationName, 'Acme Corp');
  assert.equal(record.email, 'info@acme.com');
  assert.equal(record.estimatedValue, 1000);
  assert.equal(record.status, 'Won');
  assert.equal(record.archived, false);
  assert.equal(record.updatedBy, 'admin');
  assert.equal(record.lossReason, '');
  assert.ok(record.searchTokens.includes('acm'));
  assert.ok(record.dedupeKeys.includes('email:info@acme.com'));
  assert.ok(record.dedupeKeys.includes('phone:265999123456'));

  const fallback = sanitizeLead({ organisationName: 'Acme', status: 'Unknown', priority: 'Urgent', leadSource: 'Unknown' }, 'admin');
  assert.equal(fallback.status, 'New');
  assert.equal(fallback.priority, 'Medium');
  assert.equal(fallback.leadSource, '');
  assert.equal(fallback.estimatedValue, null);
});

test('validates required fields, formats, and follow-up dates', () => {
  assert.deepEqual(validateLead({ ...EMPTY_LEAD, organisationName: 'Acme', status: 'New', priority: 'Medium' }), {});
  assert.equal(validateLead({ ...EMPTY_LEAD, organisationName: '' }).organisationName, 'Organisation name is required.');
  assert.equal(validateLead({ ...EMPTY_LEAD, organisationName: 'Acme', email: 'bad' }).email, 'Enter a valid email address.');
  assert.equal(validateLead({ ...EMPTY_LEAD, organisationName: 'Acme', phone: 'abc' }).phone, 'Enter a valid phone number.');
  assert.equal(validateLead({ ...EMPTY_LEAD, organisationName: 'Acme', website: 'not a url' }).website, 'Enter a valid website URL.');
  assert.equal(validateLead({ ...EMPTY_LEAD, organisationName: 'Acme', nextFollowUpDate: '15/06/2026' }).nextFollowUpDate, 'Enter a valid follow-up date.');
  assert.equal(isValidDateInput('2026-02-30'), false);
  assert.equal(isValidDateInput('2026-02-28'), true);
  assert.equal(validateLead({ ...EMPTY_LEAD, organisationName: 'Acme', nextFollowUpDate: '2026-02-30' }).nextFollowUpDate, 'Enter a valid follow-up date.');
});

test('escapes CSV values and exports lead headers', () => {
  assert.equal(csvEscape('plain'), 'plain');
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('a"b'), '"a""b"');
  assert.equal(csvEscape('a\nb'), '"a\nb"');
  const csv = leadsToCsv([{ ...EMPTY_LEAD, organisationName: 'Acme', status: 'New' }]);
  assert.match(csv, /Organisation/);
  assert.match(csv, /Acme/);
  assert.match(csv, /New/);
});
