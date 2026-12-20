export const FINANCE_ACCOUNT_TYPES = ['Cash', 'Bank', 'Mobile money', 'Card', 'Other'];
export const FINANCE_TRANSACTION_TYPES = ['Income', 'Expense', 'Transfer', 'Adjustment', 'Opening balance'];
export const FINANCE_TRANSACTION_STATUSES = ['Draft', 'Posted', 'Reconciled', 'Void'];
export const DEFAULT_BASE_CURRENCY = 'MWK';

export const DEFAULT_FUNDS = [
  { name: 'Savings', code: 'savings', allocationPercent: 10 },
  { name: 'Sustainability', code: 'sustainability', allocationPercent: 20 },
  { name: 'Upkeep', code: 'upkeep', allocationPercent: 70 },
];

export const DEFAULT_CATEGORIES = [
  { name: 'Client income', type: 'Income' },
  { name: 'Other income', type: 'Income' },
  { name: 'Bank/payment fees', type: 'Expense' },
  { name: 'Software and tools', type: 'Expense' },
  { name: 'Connectivity', type: 'Expense' },
  { name: 'Operations', type: 'Expense' },
  { name: 'Staff/upkeep', type: 'Expense' },
];
