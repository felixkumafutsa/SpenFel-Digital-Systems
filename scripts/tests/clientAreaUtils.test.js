import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addBillingCycle,
  buildAccountPayload,
  buildServicePayload,
  computeClientAreaMetrics,
  daysUntilExpiry,
  deriveCatalogueFromServices,
  emptyAccountForm,
  emptyServiceForm,
  getRenewalState,
  isValidOptionalDateString,
  monthlyEquivalent,
  serviceFromCatalogue,
  validateClientAccount,
  validateClientService,
} from '../../src/admin/clients/clientAreaUtils.js';

const reference = new Date(2026, 11, 25); // 25 Dec 2026 local

test('extends recurring services by calendar months and clamps short months', () => {
  assert.equal(addBillingCycle('2026-01-31', 'Monthly'), '2026-02-28');
  assert.equal(addBillingCycle('2026-12-25', 'Annual'), '2027-12-25');
  assert.equal(addBillingCycle('2026-12-25', 'Quarterly'), '2027-03-25');
  assert.equal(addBillingCycle('2026-12-25', 'Every 2 years'), '2028-12-25');
  assert.equal(addBillingCycle('2026-12-25', 'None'), '');
  assert.equal(addBillingCycle('', 'Annual'), '');
});

test('rejects impossible calendar dates', () => {
  assert.equal(isValidOptionalDateString('2026-02-28'), true);
  assert.equal(isValidOptionalDateString('2026-02-30'), false);
  assert.equal(isValidOptionalDateString(''), true);
  assert.equal(isValidOptionalDateString('25/12/2026'), false);
});

test('computes renewal windows from the expiry date', () => {
  const base = { status: 'Active', billingType: 'Recurring', billingCycle: 'Annual', amount: 100 };
  assert.equal(getRenewalState({ ...base, expiryDate: '2026-12-25' }, reference).key, 'expiring');
  assert.equal(getRenewalState({ ...base, expiryDate: '2027-01-20' }, reference).key, 'expiring');
  assert.equal(getRenewalState({ ...base, expiryDate: '2027-02-01' }, reference).key, 'active');
  assert.equal(getRenewalState({ ...base, expiryDate: '2026-12-24' }, reference).key, 'expired');
  assert.equal(daysUntilExpiry('2026-12-24', reference), -1);
  assert.equal(getRenewalState({ ...base, billingType: 'One-off', expiryDate: '' }, reference).key, 'one-off');
  assert.equal(getRenewalState({ ...base, status: 'Cancelled', expiryDate: '2026-12-01' }, reference).key, 'inactive');
});

test('validates recurring and one-off service rules', () => {
  const validRecurring = {
    ...emptyServiceForm('client-1'),
    serviceName: 'example.org hosting',
    amount: '150000',
    expiryDate: '2027-12-25',
  };
  assert.deepEqual(validateClientService(validRecurring), {});
  assert.ok(validateClientService({ ...validRecurring, expiryDate: '' }).expiryDate);
  assert.ok(validateClientService({ ...validRecurring, billingCycle: 'None' }).billingCycle);
  assert.ok(validateClientService({ ...validRecurring, expiryDate: '2026-01-01' }).expiryDate);
  assert.ok(validateClientService({ ...validRecurring, amount: '-5' }).amount);

  const oneOff = { ...validRecurring, billingType: 'One-off', billingCycle: 'None', expiryDate: '' };
  assert.deepEqual(validateClientService(oneOff), {});
});

test('validates client accounts', () => {
  assert.deepEqual(validateClientAccount({ name: 'Tsogolo Lathu Foundation', clientType: 'NGO', status: 'Active' }), {});
  assert.ok(validateClientAccount({ name: '', clientType: 'NGO', status: 'Active' }).name);
  assert.ok(validateClientAccount({ name: 'A', clientType: 'Unknown', status: 'Active' }).clientType);
});

test('builds Firestore payloads without secrets and normalises one-off auto-renew', () => {
  const payload = buildServicePayload({
    ...emptyServiceForm('client-1'),
    serviceName: '  example.org  ',
    amount: '25000',
    billingType: 'One-off',
    billingCycle: 'None',
    expiryDate: '2027-01-01',
    autoRenew: true,
  }, 'user-1');
  assert.equal(payload.serviceName, 'example.org');
  assert.equal(payload.amount, 25000);
  assert.equal(payload.expiryDate, '');
  assert.equal(payload.autoRenew, false);
  assert.equal(payload.createdBy, 'user-1');
});

test('derives catalogue offerings from recorded services and pre-fills without inventing an expiry', () => {
  const services = [
    { id: 's1', serviceName: 'Shared hosting & maintenance', serviceLine: 'infrastructure', category: 'Hosting', billingType: 'Recurring', billingCycle: 'Annual', amount: 180000, currency: 'MWK', notes: 'Annual hosting', updatedAt: { toMillis: () => 10 } },
    { id: 's2', serviceName: 'shared hosting & maintenance', serviceLine: 'infrastructure', category: 'Hosting', billingType: 'Recurring', billingCycle: 'Annual', amount: 200000, currency: 'MWK', updatedAt: { toMillis: () => 20 } },
    { id: 's3', serviceName: 'Sponsored training cohort', serviceLine: 'institutional-training', category: 'Sponsored training cohort', billingType: 'One-off', billingCycle: 'None', amount: 0, currency: 'MWK', updatedAt: { toMillis: () => 5 } },
    { id: 's4', serviceName: '', serviceNameIgnored: true },
  ];
  const catalogue = deriveCatalogueFromServices(services);
  assert.equal(catalogue.length, 2);
  const hosting = catalogue.find((item) => item.name === 'shared hosting & maintenance');
  assert.equal(hosting.usageCount, 2);
  assert.equal(hosting.defaultAmount, 200000);
  assert.equal(hosting.sourceServiceId, 's2');

  const hostingForm = serviceFromCatalogue(hosting, 'client-1');
  assert.equal(hostingForm.billingCycle, 'Annual');
  assert.equal(hostingForm.amount, '200000');
  assert.equal(hostingForm.expiryDate, addBillingCycle(hostingForm.startDate, 'Annual'));
  const cohortForm = serviceFromCatalogue(catalogue.find((item) => item.name === 'Sponsored training cohort'), 'client-1');
  assert.equal(cohortForm.billingType, 'One-off');
  assert.equal(cohortForm.expiryDate, '');
});

test('summarises renewals and monthly recurring equivalent', () => {
  const accounts = [{ id: 'c1', name: 'Tsogolo', status: 'Active' }];
  const services = [
    { id: 's1', clientId: 'c1', serviceName: 'Hosting', category: 'Hosting', billingType: 'Recurring', billingCycle: 'Annual', amount: 120000, currency: 'MWK', startDate: '2026-01-01', expiryDate: '2027-01-10', status: 'Active' },
    { id: 's2', clientId: 'c1', serviceName: 'Domain', category: 'Domain', billingType: 'Recurring', billingCycle: 'Annual', amount: 12000, currency: 'MWK', startDate: '2026-01-01', expiryDate: '2026-12-20', status: 'Active' },
    { id: 's3', clientId: 'c1', serviceName: 'Implementation', category: 'Implementation', billingType: 'One-off', billingCycle: 'None', amount: 500000, currency: 'MWK', startDate: '2026-05-01', expiryDate: '', status: 'Completed' },
  ];
  const metrics = computeClientAreaMetrics(accounts, services, reference);
  assert.equal(metrics.activeClients, 1);
  assert.equal(metrics.activeRecurring, 2);
  assert.equal(metrics.oneOffCount, 1);
  assert.equal(metrics.dueWithin30, 1);
  assert.equal(metrics.expiredCount, 1);
  assert.equal(metrics.monthlyRecurring, 11000);
  assert.deepEqual(metrics.monthlyRecurringByCurrency, [['MWK', 11000]]);
  assert.equal(metrics.oneOffTotal, 500000);
  assert.deepEqual(metrics.oneOffTotalsByCurrency, [['MWK', 500000]]);
  assert.equal(metrics.upcoming[0].id, 's2');
  assert.equal(monthlyEquivalent(services[2]), 0);

  const mixed = computeClientAreaMetrics(accounts, [
    { ...services[0], currency: 'USD' },
    { ...services[2], currency: 'MWK' },
  ], reference);
  assert.deepEqual(mixed.monthlyRecurringByCurrency, [['USD', 10000]]);
  assert.deepEqual(mixed.oneOffTotalsByCurrency, [['MWK', 500000]]);
});

test('payload builders preserve explicit CRM, delivery and finance links', () => {
  const account = buildAccountPayload({
    ...emptyAccountForm(),
    name: 'Tsogolo Lathu Foundation',
    leadId: 'lead-1',
    convertedFromLeadAt: '2026-12-26',
  }, 'user-1');
  assert.equal(account.leadId, 'lead-1');
  assert.equal(account.convertedFromLeadAt, '2026-12-26');

  const service = buildServicePayload({
    ...emptyServiceForm('client-1'),
    serviceName: 'example.org hosting',
    amount: '25000',
    expiryDate: '2027-12-25',
    leadId: 'lead-1',
    projectId: 'project-1',
    financeTransactionId: 'tx-1',
    renewalId: 'renewal-1',
  }, 'user-1');
  assert.equal(service.leadId, 'lead-1');
  assert.equal(service.projectId, 'project-1');
  assert.equal(service.financeTransactionId, 'tx-1');
  assert.equal(service.renewalId, 'renewal-1');
});
