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
        nextFollowUpDate: addDaysToDateInput(new Date(), 0),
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
        status: 'Negotiation',
        priority: 'High',
        nextAction: 'Agree implementation timeline and payment schedule',
        nextFollowUpDate: addDaysToDateInput(new Date(), 4),
        generalNotes: 'Three-year licence preferred. Needs offline-friendly content.',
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
        nextAction: 'Hand over to delivery team',
        nextFollowUpDate: '',
        generalNotes: 'Signed for the pilot. Expansion decision after six months.',
      }),
    },
    {
      id: 'sample-lead-006',
      values: sample({
        organisationName: 'Green Field Agri Supplies',
        industry: 'Agriculture',
        contactPerson: 'Blessings Moyo',
        contactPosition: 'Managing Director',
        email: 'blessings@greenfield.example',
        phone: '+265 888 600 606',
        productService: 'Inventory management',
        opportunityDescription: 'Track stock across two warehouses.',
        estimatedValue: '900000',
        leadSource: 'Other',
        status: 'Lost',
        priority: 'Low',
        nextAction: '',
        nextFollowUpDate: '',
        lossReason: 'Budget postponed to the next financial year.',
      }),
    },
    {
      id: 'sample-lead-007',
      values: sample({
        organisationName: 'Capital City Press',
        industry: 'Media',
        contactPerson: 'Ruth Kamanga',
        contactPosition: 'Digital Editor',
        email: 'ruth@capitalcitypress.example',
        phone: '+265 991 700 707',
        productService: 'Content management system',
        opportunityDescription: 'Modern publishing workflow with subscription support.',
        estimatedValue: '1500000',
        leadSource: 'Website',
        status: 'New',
        priority: 'Medium',
        nextAction: 'Send introductory email and case studies',
        nextFollowUpDate: addDaysToDateInput(new Date(), 12),
      }),
    },
    {
      id: 'sample-lead-008',
      values: sample({
        organisationName: 'Malawi Mobile Money',
        industry: 'Financial services',
        contactPerson: 'Yamikani Tembo',
        contactPosition: 'Partnerships Manager',
        email: 'yamikani@mobilemoney.example',
        phone: '+265 997 800 808',
        productService: 'API integration',
        opportunityDescription: 'Integrate payment notifications into a merchant dashboard.',
        estimatedValue: '0',
        leadSource: 'Referral',
        status: 'New',
        priority: 'Low',
        nextAction: '',
        nextFollowUpDate: '',
      }),
    },
    {
      id: 'sample-lead-009',
      values: sample({
        organisationName: 'Zomba Mountain Lodge',
        industry: 'Hospitality',
        contactPerson: 'Linda Chirwa',
        contactPosition: 'Owner',
        email: 'linda@zombamountain.example',
        phone: '+265 999 900 909',
        productService: 'Direct booking website',
        opportunityDescription: 'Reduce reliance on third-party booking platforms.',
        estimatedValue: '1200000',
        leadSource: 'Website',
        status: 'Contacted',
        priority: 'Medium',
        nextAction: 'Share booking platform comparison',
        nextFollowUpDate: addDaysToDateInput(new Date(), -10),
      }),
    },
    {
      id: 'sample-lead-010',
      values: sample({
        organisationName: 'Kasungu Solar Solutions',
        industry: 'Renewable energy',
        contactPerson: 'Peter Nyirenda',
        contactPosition: 'Technical Director',
        email: 'peter@kasungusolar.example',
        phone: '+265 888 110 111',
        productService: 'Customer portal',
        opportunityDescription: 'Installation tracking and customer support portal.',
        estimatedValue: '2800000',
        leadSource: 'Referral',
        status: 'Discussion',
        priority: 'High',
        nextAction: 'Map the installation workflow',
        nextFollowUpDate: addDaysToDateInput(new Date(), 2),
      }),
    },
    {
      id: 'sample-lead-011',
      values: sample({
        organisationName: 'Mangochi Fisheries',
        industry: 'Fisheries',
        contactPerson: 'Alfred Kalua',
        contactPosition: 'Cold Chain Coordinator',
        email: 'alfred@mangochifisheries.example',
        phone: '+265 991 120 121',
        productService: 'Cold-chain tracking',
        opportunityDescription: 'Temperature monitoring from landing site to market.',
        estimatedValue: '800000',
        leadSource: 'Other',
        status: 'Proposal Submitted',
        priority: 'Low',
        nextAction: 'Confirm sensor quantities',
        nextFollowUpDate: addDaysToDateInput(new Date(), 7),
      }),
    },
    {
      id: 'sample-lead-012',
      values: sample({
        organisationName: 'Dedza Dairy',
        industry: 'Dairy',
        contactPerson: 'Esnart Chikopa',
        contactPosition: 'Logistics Manager',
        email: 'esnart@dedzadairy.example',
        phone: '+265 997 130 131',
        productService: 'Route optimisation',
        opportunityDescription: 'Plan collection routes and reduce fuel costs.',
        estimatedValue: '2100000',
        leadSource: 'Direct Contact',
        status: 'Negotiation',
        priority: 'Medium',
        nextAction: 'Finalise pilot route list',
        nextFollowUpDate: addDaysToDateInput(new Date(), 1),
      }),
    },
    {
      id: 'sample-lead-013',
      values: sample({
        organisationName: 'Salima Tourism Association',
        industry: 'Tourism',
        contactPerson: 'Fatsani Mbewe',
        contactPosition: 'Secretary',
        email: 'fatsani@salimatourism.example',
        phone: '+265 888 140 141',
        productService: 'Membership portal',
        opportunityDescription: 'Manage member listings, renewals, and events.',
        estimatedValue: '950000',
        leadSource: 'Social Media',
        status: 'New',
        priority: 'Medium',
        nextAction: 'Send membership portal outline',
        nextFollowUpDate: addDaysToDateInput(new Date(), 14),
      }),
    },
    {
      id: 'sample-lead-014',
      values: sample({
        organisationName: 'Nkhotakota Furniture',
        industry: 'Manufacturing',
        contactPerson: 'John Banda',
        contactPosition: 'Finance Officer',
        email: 'john@nkhotakotafurniture.example',
        phone: '+265 999 150 151',
        productService: 'Inventory and invoicing',
        opportunityDescription: 'Replace manual stock cards and paper invoices.',
        estimatedValue: '3600000',
        leadSource: 'Existing Client',
        status: 'Won',
        priority: 'High',
        nextAction: 'Schedule kick-off workshop',
        nextFollowUpDate: '',
      }),
    },
    {
      id: 'sample-lead-015',
      values: sample({
        organisationName: 'Balaka Building Supplies',
        industry: 'Retail',
        contactPerson: 'Chimwemwe Zulu',
        contactPosition: 'Branch Manager',
        email: 'chimwemwe@balakabuild.example',
        phone: '+265 991 160 161',
        productService: 'Quotation automation',
        opportunityDescription: 'Generate quotes from a central price list.',
        estimatedValue: '700000',
        leadSource: 'Website',
        status: 'Lost',
        priority: 'Low',
        nextAction: '',
        nextFollowUpDate: '',
        lossReason: 'Selected a cheaper provider.',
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

  // Seed a default book/account only when none exist; never seed transactions/entries.
  const existingAccounts = await getDocs(query(collection(db, 'financeAccounts'), limit(1)));
  if (!existingAccounts.empty) {
    summary.skipped += 1;
  } else {
    await addDoc(collection(db, 'financeAccounts'), {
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
      console.log('Seeding sample leads (deterministic IDs; existing samples are left untouched)...');
      const samples = await seedSampleLeads(db, adminUid);
      console.log(`  Created ${samples.created}; skipped ${samples.skipped} existing sample(s).`);
    } else {
      console.log('Sample leads were not requested. No CRM/finance transaction data was seeded. Re-run with --samples to add the demo lead pipeline only.');
    }

    console.log('Emulator seed complete (CRM + finance setup, no transaction data).');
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
