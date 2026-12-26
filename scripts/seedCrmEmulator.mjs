import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ensureAuthUser,
  ensureEmulators,
  initEmulatorApp,
  setAdminGrant,
} from './crmEmulatorHelpers.mjs';
import {
  EMPTY_LEAD,
  addDaysToDateInput,
  buildSearchTokens,
  collectDedupeKeys,
  sanitizeLead,
} from '../src/admin/crm/crmUtils.js';

import { DEFAULT_BASE_CURRENCY, DEFAULT_CATEGORIES, DEFAULT_FUNDS } from '../src/admin/finance/financeConstants.js';
import { buildTransactionEntries } from '../src/admin/finance/financeService.js';
import { toDateInputValue } from '../src/admin/finance/financeUtils.js';

const seedSamples = process.argv.includes('--samples') || process.env.CRM_SEED_SAMPLES === 'true';

function sample(overrides) {
  return { ...EMPTY_LEAD, ...overrides };
}

function sampleDefinitions() {
  return [
    {
      id: 'sample-lead-001',
      values: sample({
        organisationName: 'Northern Region Water Board',
        industry: 'Public utilities',
        contactPerson: 'Grace Banda',
        contactPosition: 'ICT Manager',
        email: 'grace.banda@nrwater.example',
        phone: '+265 999 100 101',
        productService: 'Enterprise resource planning',
        opportunityDescription: 'Replace spreadsheets with a central finance and asset register.',
        estimatedValue: '4500000',
        leadSource: 'Referral',
        status: 'Discussion',
        priority: 'High',
        nextAction: 'Prepare scoping document and cost estimate',
        nextFollowUpDate: addDaysToDateInput(new Date(), -3),
        generalNotes: 'Referred by the finance director. Procurement committee meets monthly.',
      }),
    },
    {
      id: 'sample-lead-002',
      values: sample({
        organisationName: 'Mzuzu Coffee Cooperative',
        industry: 'Agriculture',
        contactPerson: 'Chikondi Mwale',
        contactPosition: 'Operations Lead',
        email: 'chikondi@mzuzucoffee.example',
        phone: '+265 888 200 202',
        productService: 'E-commerce storefront',
        opportunityDescription: 'Sell cooperative coffee directly to regional buyers.',
        estimatedValue: '1800000',
        leadSource: 'Website',
        status: 'Proposal Submitted',
        priority: 'Medium',
        nextAction: 'Follow up on the submitted proposal',
        nextFollowUpDate: toDateInputValue(new Date()),
        generalNotes: 'Proposal sent last week. Waiting for board feedback.',
      }),
    },
    {
      id: 'sample-lead-003',
      values: sample({
        organisationName: 'Lilongwe Technical College',
        industry: 'Education',
        contactPerson: 'Dr. Witness Phiri',
        contactPosition: 'Principal',
        email: 'witness.phiri@ltc.example',
        phone: '+265 991 300 303',
        productService: 'Learning management system',
        opportunityDescription: 'Digitise course delivery and student assessment.',
        estimatedValue: '7200000',
        leadSource: 'Direct Contact',
        status: 'Won',
        priority: 'High',
        nextAction: 'Hand over to client area and delivery team',
        nextFollowUpDate: '',
        generalNotes: 'Three-year licence preferred. Needs offline-friendly content.',
        convertedClientAccountId: 'lead_sample-lead-003',
      }),
    },
    {
      id: 'sample-lead-004',
      values: sample({
        organisationName: 'Blue Sky Logistics',
        industry: 'Transport',
        contactPerson: 'Tadala Nkhoma',
        contactPosition: 'Fleet Supervisor',
        email: 'tadala@blueskylogistics.example',
        phone: '+265 997 400 404',
        productService: 'Fleet tracking dashboard',
        opportunityDescription: 'Live vehicle location and maintenance scheduling.',
        estimatedValue: '3200000',
        leadSource: 'Social Media',
        status: 'Contacted',
        priority: 'Medium',
        nextAction: 'Book a discovery call with operations',
        nextFollowUpDate: addDaysToDateInput(new Date(), 9),
        generalNotes: 'Interested in a phased rollout across two depots.',
      }),
    },
    {
      id: 'sample-lead-005',
      values: sample({
        organisationName: 'Sunbird Hotels',
        industry: 'Hospitality',
        contactPerson: 'Memory Kachale',
        contactPosition: 'Group Revenue Manager',
        email: 'memory@sunbirdhotels.example',
        phone: '+265 999 500 505',
        productService: 'Booking analytics',
        opportunityDescription: 'Consolidate occupancy and revenue reporting across properties.',
        estimatedValue: '5400000',
        leadSource: 'Existing Client',
        status: 'Won',
        priority: 'High',
        nextAction: 'Hand over to client area and delivery team',
        nextFollowUpDate: '',
        generalNotes: 'Signed for the pilot. Expansion decision after six months.',
        convertedClientAccountId: 'lead_sample-lead-005',
      }),
    },
  ];
}

async function backfillLeads(db, adminUid) {
  const snapshot = await getDocs(collection(db, 'crmLeads'));
  let updated = 0;
  for (const item of snapshot.docs) {
    const lead = item.data();
    const searchTokens = buildSearchTokens(lead);
    const dedupeKeys = collectDedupeKeys(lead);
    const update = {};
    if (!Array.isArray(lead.searchTokens) || lead.searchTokens.length === 0) update.searchTokens = searchTokens;
    if (!Array.isArray(lead.dedupeKeys) || lead.dedupeKeys.length === 0) update.dedupeKeys = dedupeKeys;
    if (!Object.prototype.hasOwnProperty.call(lead, 'archivedAt')) update.archivedAt = null;
    if (!Object.prototype.hasOwnProperty.call(lead, 'archivedBy')) update.archivedBy = null;
    if (Object.keys(update).length === 0) continue;
    update.updatedAt = serverTimestamp();
    update.updatedBy = lead.updatedBy || adminUid;
    await updateDoc(item.ref, update);
    updated += 1;
  }
  return { scanned: snapshot.size, updated };
}

async function seedSampleLeads(db, adminUid) {
  let created = 0;
  let skipped = 0;
  for (const { id, values } of sampleDefinitions()) {
    const ref = doc(db, 'crmLeads', id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      skipped += 1;
      continue;
    }
    const payload = sanitizeLead(values, adminUid);
    await setDoc(ref, {
      ...payload,
      archived: false,
      archivedAt: null,
      archivedBy: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: adminUid,
    });
    created += 1;
  }
  return { created, skipped };
}

function slug(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

async function seedFinanceSetup(db, adminUid) {
  const summary = { categories: 0, funds: 0, policies: 0, accounts: 0, skipped: 0 };

  for (const category of DEFAULT_CATEGORIES) {
    const id = `default-${slug(category.type)}-${slug(category.name)}`;
    const ref = doc(db, 'financeCategories', id);
    if ((await getDoc(ref)).exists()) { summary.skipped += 1; continue; }
    await setDoc(ref, {
      name: category.name,
      type: category.type,
      active: true,
      isDefault: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: adminUid,
      updatedBy: adminUid,
    });
    summary.categories += 1;
  }

  for (const fund of DEFAULT_FUNDS) {
    const id = `default-${slug(fund.name)}`;
    const ref = doc(db, 'financeFunds', id);
    if ((await getDoc(ref)).exists()) { summary.skipped += 1; continue; }
    await setDoc(ref, {
      name: fund.name,
      code: fund.code,
      allocationPercent: fund.allocationPercent,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: adminUid,
      updatedBy: adminUid,
    });
    summary.funds += 1;
  }

  const policyId = 'default-income-allocation';
  const policyRef = doc(db, 'financeAllocationPolicies', policyId);
  if ((await getDoc(policyRef)).exists()) {
    summary.skipped += 1;
  } else {
    await setDoc(policyRef, {
      name: 'Default 10/20/70 income allocation',
      effectiveDate: toDateInputValue(new Date()),
      baseCurrency: DEFAULT_BASE_CURRENCY,
      active: true,
      isDefault: true,
      allocations: DEFAULT_FUNDS.map((f) => ({ name: f.name, percent: f.allocationPercent })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: adminUid,
      updatedBy: adminUid,
    });
    summary.policies += 1;
  }

  // Seed a deterministic default book/account only when none exist; never seed transactions/entries here.
  const existingAccounts = await getDocs(query(collection(db, 'financeAccounts'), limit(1)));
  const accountRef = doc(db, 'financeAccounts', 'default-main-cash-book');
  if (!existingAccounts.empty || (await getDoc(accountRef)).exists()) {
    summary.skipped += 1;
  } else {
    await setDoc(accountRef, {
      name: 'Main Cash Book',
      type: 'Cash',
      currency: DEFAULT_BASE_CURRENCY,
      openingBalance: 0,
      openingDate: toDateInputValue(new Date()),
      notes: 'Default local finance book. Confirm opening balance before posting real transactions.',
      active: true,
      isDefault: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: adminUid,
      updatedBy: adminUid,
    });
    summary.accounts += 1;
  }

  return summary;
}

function sampleClientAccounts(adminUid) {
  const convertedAt = new Date().toISOString();
  const created = {
    createdBy: adminUid,
    updatedBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  return [
    {
      id: 'lead_sample-lead-003',
      values: {
        name: 'Lilongwe Technical College',
        clientType: 'School / College',
        status: 'Active',
        contactName: 'Dr. Witness Phiri',
        contactEmail: 'witness.phiri@ltc.example',
        contactPhone: '+265 991 300 303',
        whatsapp: '',
        accountOwner: 'Client Area Team',
        notes: 'Converted from Won CRM lead. Three-year school administration subscription.',
        leadId: 'sample-lead-003',
        convertedFromLeadAt: convertedAt,
        ...created,
      },
    },
    {
      id: 'lead_sample-lead-005',
      values: {
        name: 'Sunbird Hotels',
        clientType: 'Product subscriber',
        status: 'Active',
        contactName: 'Memory Kachale',
        contactEmail: 'memory@sunbirdhotels.example',
        contactPhone: '+265 999 500 505',
        whatsapp: '',
        accountOwner: 'Client Area Team',
        notes: 'Converted from Won CRM lead. Booking analytics pilot across properties.',
        leadId: 'sample-lead-005',
        convertedFromLeadAt: convertedAt,
        ...created,
      },
    },
    {
      id: 'sample-client-001',
      values: {
        name: 'Tsogolo Lathu Foundation',
        clientType: 'NGO',
        status: 'At risk',
        contactName: 'Chifundo Msiska',
        contactEmail: 'chifundo@tsogolo.example',
        contactPhone: '+265 888 310 311',
        whatsapp: '+265 888 310 311',
        accountOwner: 'Client Area Team',
        notes: 'Donor reporting and beneficiary database; renewal overdue for follow-up.',
        ...created,
      },
    },
    {
      id: 'sample-client-002',
      values: {
        name: 'Chikondi SME Traders',
        clientType: 'Business / SME',
        status: 'Active',
        contactName: 'Chikondi Phiri',
        contactEmail: 'chikondi@chikonditraders.example',
        contactPhone: '+265 991 420 421',
        whatsapp: '+265 991 420 421',
        accountOwner: 'Client Area Team',
        notes: 'Affordable monthly accounting and inventory software subscription.',
        ...created,
      },
    },
    {
      id: 'sample-client-003',
      values: {
        name: 'Zomba Community Training Trust',
        clientType: 'Training sponsor',
        status: 'Onboarding',
        contactName: 'Thoko Kachingwe',
        contactEmail: 'thoko@zombatraining.example',
        contactPhone: '+265 999 530 531',
        whatsapp: '',
        accountOwner: 'Client Area Team',
        notes: 'Institutional sponsored digital skills cohort; one-off delivery.',
        ...created,
      },
    },
  ];
}

function sampleClientServices(adminUid) {
  const today = new Date();
  const startDate = addDaysToDateInput(today, -120);
  const created = {
    startDate,
    provider: '',
    domainName: '',
    externalReference: '',
    lastRenewedAt: '',
    projectId: '',
    renewalId: '',
    createdBy: adminUid,
    updatedBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  return [
    {
      id: 'sample-service-001',
      values: {
        clientId: 'lead_sample-lead-003',
        serviceName: 'School administration subscription',
        serviceLine: 'education-subscription',
        category: 'Software subscription',
        billingType: 'Recurring',
        billingCycle: 'Annual',
        amount: 1200000,
        currency: 'MWK',
        expiryDate: addDaysToDateInput(today, 14), // Due soon (<= 30 days)
        status: 'Active',
        autoRenew: true,
        leadId: 'sample-lead-003',
        financeTransactionId: 'sample-tx-001',
        notes: 'Annual student records, assessments and parent portal licence.',
        ...created,
      },
    },
    {
      id: 'sample-service-002',
      values: {
        clientId: 'lead_sample-lead-005',
        serviceName: 'Booking analytics licence',
        serviceLine: 'digital-product',
        category: 'Product licence',
        billingType: 'Recurring',
        billingCycle: 'Monthly',
        amount: 450000,
        currency: 'MWK',
        expiryDate: addDaysToDateInput(today, 120), // Active
        status: 'Active',
        autoRenew: false,
        leadId: 'sample-lead-005',
        financeTransactionId: 'sample-tx-002',
        notes: 'Owned booking analytics product, monthly multi-property licence.',
        ...created,
      },
    },
    {
      id: 'sample-service-003',
      values: {
        clientId: 'sample-client-001',
        serviceName: 'NGO digital operations package',
        serviceLine: 'ngo-infrastructure',
        category: 'Software subscription',
        billingType: 'Recurring',
        billingCycle: 'Monthly',
        amount: 250000,
        currency: 'MWK',
        expiryDate: addDaysToDateInput(today, -45), // Expired
        status: 'Active',
        autoRenew: false,
        financeTransactionId: 'sample-tx-003',
        notes: 'Donor reporting, project management, M&E and beneficiary database.',
        ...created,
      },
    },
    {
      id: 'sample-service-004',
      values: {
        clientId: 'sample-client-002',
        serviceName: 'Affordable SME accounting suite',
        serviceLine: 'sme-software',
        category: 'Software subscription',
        billingType: 'Recurring',
        billingCycle: 'Monthly',
        amount: 85000,
        currency: 'MWK',
        expiryDate: addDaysToDateInput(today, 25), // Due soon
        status: 'Active',
        autoRenew: false,
        financeTransactionId: 'sample-tx-004',
        notes: 'Monthly invoicing, stock and cashbook subscription for small businesses.',
        ...created,
      },
    },
    {
      id: 'sample-service-005',
      values: {
        clientId: 'sample-client-003',
        serviceName: 'Sponsored digital skills cohort',
        serviceLine: 'institutional-training',
        category: 'Sponsored training cohort',
        billingType: 'One-off',
        billingCycle: 'None',
        amount: 600000,
        currency: 'MWK',
        expiryDate: '',
        status: 'Completed',
        autoRenew: false,
        financeTransactionId: 'sample-tx-005',
        notes: 'One-off sponsored cohort for community trainers, including materials.',
        ...created,
      },
    },
  ];
}

function sampleFinanceTransactions(adminUid, accountId) {
  const today = new Date();
  const policy = { allocations: DEFAULT_FUNDS.map((f) => ({ name: f.name, percent: f.allocationPercent })) };
  const created = {
    createdBy: adminUid,
    updatedBy: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    source: 'seed-sample',
  };
  const definitions = [
    {
      id: 'sample-tx-001',
      header: {
        date: addDaysToDateInput(today, -10),
        type: 'Income',
        status: 'Posted',
        currency: DEFAULT_BASE_CURRENCY,
        baseAmount: 1200000,
        accountId,
        reference: 'SAMPLE-INV-001',
        description: 'Annual school administration subscription — Lilongwe Technical College',
        leadId: 'sample-lead-003',
        clientAccountId: 'lead_sample-lead-003',
        clientServiceId: 'sample-service-001',
        allocationPolicyId: 'default-income-allocation',
        allocationPolicyName: 'Default 10/20/70 income allocation',
        allocationSnapshot: null,
        notes: 'Linked to converted CRM lead and client service.',
        ...created,
      },
    },
    {
      id: 'sample-tx-002',
      header: {
        date: addDaysToDateInput(today, -20),
        type: 'Income',
        status: 'Reconciled',
        reconciledAt: addDaysToDateInput(today, -12),
        reconciledBy: adminUid,
        currency: DEFAULT_BASE_CURRENCY,
        baseAmount: 450000,
        accountId,
        reference: 'SAMPLE-INV-002',
        description: 'Booking analytics licence — Sunbird Hotels',
        leadId: 'sample-lead-005',
        clientAccountId: 'lead_sample-lead-005',
        clientServiceId: 'sample-service-002',
        allocationPolicyId: 'default-income-allocation',
        allocationPolicyName: 'Default 10/20/70 income allocation',
        allocationSnapshot: null,
        notes: 'Matched to bank statement.',
        ...created,
      },
    },
    {
      id: 'sample-tx-003',
      header: {
        date: addDaysToDateInput(today, -75),
        type: 'Income',
        status: 'Posted',
        currency: DEFAULT_BASE_CURRENCY,
        baseAmount: 250000,
        accountId,
        reference: 'SAMPLE-INV-003',
        description: 'NGO digital operations package — Tsogolo Lathu Foundation',
        clientAccountId: 'sample-client-001',
        clientServiceId: 'sample-service-003',
        allocationPolicyId: 'default-income-allocation',
        allocationPolicyName: 'Default 10/20/70 income allocation',
        allocationSnapshot: null,
        notes: 'Service now past expiry; renewal follow-up needed.',
        ...created,
      },
    },
    {
      id: 'sample-tx-004',
      header: {
        date: addDaysToDateInput(today, -35),
        type: 'Expense',
        status: 'Posted',
        currency: DEFAULT_BASE_CURRENCY,
        baseAmount: 85000,
        accountId,
        fundId: DEFAULT_FUNDS[0]?.name || 'Upkeep',
        reference: 'SAMPLE-EXP-004',
        description: 'Support and hosting cost — Affordable SME accounting suite',
        clientAccountId: 'sample-client-002',
        clientServiceId: 'sample-service-004',
        notes: 'Allocated to the main fund.',
        ...created,
      },
    },
    {
      id: 'sample-tx-005',
      header: {
        date: addDaysToDateInput(today, -25),
        type: 'Income',
        status: 'Reconciled',
        reconciledAt: addDaysToDateInput(today, -20),
        reconciledBy: adminUid,
        currency: DEFAULT_BASE_CURRENCY,
        baseAmount: 600000,
        accountId,
        reference: 'SAMPLE-INV-005',
        description: 'Sponsored digital skills cohort — Zomba Community Training Trust',
        clientAccountId: 'sample-client-003',
        clientServiceId: 'sample-service-005',
        allocationPolicyId: 'default-income-allocation',
        allocationPolicyName: 'Default 10/20/70 income allocation',
        allocationSnapshot: null,
        notes: 'Backdated to the statement date during reconciliation.',
        ...created,
      },
    },
  ];
  return definitions.map(({ id, header }) => {
    const entries = buildTransactionEntries({
      type: header.type,
      amount: header.baseAmount,
      accountId,
      fundId: header.fundId,
      categoryId: null,
      policy: header.type === 'Income' ? policy : null,
      description: header.description,
    });
    return {
      id,
      header: {
        ...header,
        allocationSnapshot: header.type === 'Income'
          ? computeSimpleShares(header.baseAmount, policy.allocations)
          : null,
      },
      entries: entries.map((entry) => ({
        ...entry,
        transactionId: id,
        date: header.date,
        type: header.type,
        status: header.status,
        createdAt: serverTimestamp(),
        createdBy: adminUid,
      })),
    };
  });
}

function computeSimpleShares(amount, allocations) {
  const shares = allocations.map((row) => ({
    fundName: row.name,
    percent: row.percent,
    amount: Math.round((amount * row.percent) / 100),
  }));
  const total = shares.reduce((sum, row) => sum + row.amount, 0);
  if (shares.length) shares[shares.length - 1].amount += amount - total;
  return shares;
}

async function seedDeterministic(db, collectionName, definitions) {
  let created = 0;
  let skipped = 0;
  for (const { id, values } of definitions) {
    const ref = doc(db, collectionName, id);
    if ((await getDoc(ref)).exists()) { skipped += 1; continue; }
    try {
      await setDoc(ref, values);
    } catch (error) {
      throw new Error(`Failed to seed ${collectionName}/${id}: ${error.message}`);
    }
    created += 1;
  }
  return { created, skipped };
}

async function seedClientAreaSamples(db, adminUid) {
  const accounts = await seedDeterministic(db, 'clientAccounts', sampleClientAccounts(adminUid));
  const services = await seedDeterministic(db, 'clientServices', sampleClientServices(adminUid));
  return { accounts, services };
}

async function seedFinanceSamples(db, adminUid) {
  const existingAccounts = await getDocs(query(collection(db, 'financeAccounts'), limit(1)));
  const accountId = existingAccounts.docs[0]?.id || 'default-main-cash-book';
  let created = 0;
  let skipped = 0;
  let entries = 0;
  for (const { id, header, entries: entryRows } of sampleFinanceTransactions(adminUid, accountId)) {
    const ref = doc(db, 'financeTransactions', id);
    if ((await getDoc(ref)).exists()) { skipped += 1; continue; }
    await setDoc(ref, header);
    created += 1;
    for (const entry of entryRows) {
      await addDoc(collection(db, 'financeEntries'), entry);
      entries += 1;
    }
  }
  return { created, skipped, entries };
}

async function main() {
  console.log('Checking local Firebase emulators...');
  await ensureEmulators();

  console.log('Ensuring local admin user and grant...');
  const adminUid = await ensureAuthUser(ADMIN_EMAIL, ADMIN_PASSWORD);
  await setAdminGrant(adminUid);
  console.log(`  Admin: ${ADMIN_EMAIL} (uid ${adminUid}) / ${ADMIN_PASSWORD}`);

  const { app, auth, db } = initEmulatorApp('crm-seed');
  try {
    await signInWithEmailAndPassword(auth, ADMIN_EMAIL, ADMIN_PASSWORD);

    console.log('Backfilling searchTokens, dedupeKeys, and archive metadata...');
    const backfill = await backfillLeads(db, adminUid);
    console.log(`  Scanned ${backfill.scanned} lead(s); updated ${backfill.updated}.`);

    console.log('Seeding finance setup (account/book + defaults; no transactions)...');
    const finance = await seedFinanceSetup(db, adminUid);
    console.log(`  Finance setup: ${finance.accounts} account(s), ${finance.funds} fund(s), ${finance.categories} categor(ies), ${finance.policies} policy(ies) created; ${finance.skipped} existing/default item(s) skipped.`);

    if (seedSamples) {
      console.log('Seeding 5 deterministic sample records in each of CRM, Client Area and Finance...');
      const leads = await seedSampleLeads(db, adminUid);
      const clientArea = await seedClientAreaSamples(db, adminUid);
      const financeSamples = await seedFinanceSamples(db, adminUid);
      console.log(`  crmLeads: ${leads.created} created, ${leads.skipped} skipped.`);
      console.log(`  clientAccounts: ${clientArea.accounts.created} created, ${clientArea.accounts.skipped} skipped.`);
      console.log(`  clientServices: ${clientArea.services.created} created, ${clientArea.services.skipped} skipped.`);
      console.log(`  financeTransactions: ${financeSamples.created} created, ${financeSamples.skipped} skipped (${financeSamples.entries} balanced ledger entries).`);
      console.log('  No clientServiceCatalogue records are created; offerings are derived from clientServices.');
    } else {
      console.log('Sample data was not requested. No CRM/client/finance transaction data was seeded. Re-run with --samples to add 5 linked demo records per collection.');
    }

    console.log('Emulator seed complete (CRM + finance setup).');
  } finally {
    await deleteApp(app);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('\nCRM emulator seed failed:', error.message);
    process.exit(1);
  });
