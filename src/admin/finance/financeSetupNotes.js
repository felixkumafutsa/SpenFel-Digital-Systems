const DEFAULT_FUND_NAMES = ['Savings', 'Sustainability', 'Upkeep'];

const hasText = (value) => String(value ?? '').trim().length > 0;
const hasAmount = (value) => value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value));

export const OPEN_FINANCE_CONFIRMATIONS = [
  {
    id: 'total-cash',
    title: 'Map “Total Cash”',
    detail: 'Confirm which real bank, cash, or provider account the workbook total represents.',
  },
  {
    id: 'opening',
    title: 'Opening balance and date',
    detail: 'Provide the real opening balances and the date they apply from.',
  },
  {
    id: 'fee-basis',
    title: 'Gross vs net allocation',
    detail: 'Confirm whether the 10/20/70 split applies to gross receipts or receipts net of fees.',
  },
  {
    id: 'fx',
    title: 'FX source and convention',
    detail: 'Confirm the source and convention used for USD-to-MWK rates.',
  },
  {
    id: 'shortfall',
    title: 'Fund shortfall policy',
    detail: 'Confirm whether any fund may go negative or requires an explicit transfer/adjustment.',
  },
];

export function allocationTotal(policy = {}) {
  const rows = Array.isArray(policy.allocations) ? policy.allocations : [];
  return rows.reduce((sum, row) => sum + (Number.isFinite(Number(row.percent)) ? Number(row.percent) : 0), 0);
}

export function getFinanceReadiness({ accounts = [], funds = [], policies = [] } = {}) {
  const fundNames = funds.map((fund) => String(fund.name ?? '').trim().toLowerCase());
  const validPolicy = policies.find((policy) => policy.active !== false && allocationTotal(policy) === 100);
  const hasOpening = accounts.some((account) => (
    hasAmount(account.openingBalance) && /^\d{4}-\d{2}-\d{2}$/.test(String(account.openingDate ?? ''))
  ));

  return [
    {
      id: 'accounts',
      label: 'Real accounts configured',
      hint: 'Bank, cash, card, or mobile-money accounts',
      done: accounts.length > 0,
    },
    {
      id: 'opening',
      label: 'Opening balance and date captured',
      hint: 'Required before importing historical rows',
      done: hasOpening,
    },
    {
      id: 'funds',
      label: 'Savings, Sustainability, and Upkeep funds present',
      hint: 'Default fund structure used by the workbook',
      done: DEFAULT_FUND_NAMES.every((name) => fundNames.includes(name.toLowerCase())),
    },
    {
      id: 'policy',
      label: 'Active allocation policy totals 100%',
      hint: validPolicy?.name || 'No valid active policy yet',
      done: Boolean(validPolicy),
    },
  ];
}

const TSOGOLO_REQUIRED_FIELDS = [
  { key: 'ownerId', label: 'Owner' },
  { key: 'startDate', label: 'Start date' },
  { key: 'targetEndDate', label: 'Target end date' },
  { key: 'scope', label: 'Scope' },
  { key: 'budgetAmount', label: 'Approved budget' },
];

export function getTsogoloReadiness(projects = []) {
  const project = projects.find((item) => /tsogolo\s+lathu/i.test(`${item.name ?? ''} ${item.clientName ?? ''}`));
  if (!project) {
    return {
      exists: false,
      missing: TSOGOLO_REQUIRED_FIELDS.map((field) => field.label),
      note: 'Capture the owner, dates, scope, milestones, and budget from the client before creating this project.',
    };
  }
  const missing = TSOGOLO_REQUIRED_FIELDS
    .filter((field) => (field.key === 'budgetAmount' ? !hasAmount(project[field.key]) : !hasText(project[field.key])))
    .map((field) => field.label);
  return {
    exists: true,
    missing,
    note: missing.length
      ? 'This project exists, but confirmed details are still missing. Do not invent them.'
      : 'Confirmed owner, dates, scope, and budget are captured. Confirm milestones separately.',
  };
}
