export const CLIENT_TYPES = [
  'NGO',
  'School / College',
  'Business / SME',
  'Training sponsor',
  'Development partner',
  'Product subscriber',
  'Other',
];

export const CLIENT_STATUSES = ['Active', 'Onboarding', 'At risk', 'Paused', 'Former'];

export const SERVICE_LINES = [
  { id: 'ngo-infrastructure', label: 'NGO digital infrastructure', description: 'Websites, donor reporting, project management, M&E, beneficiary databases and dashboards.' },
  { id: 'education-subscription', label: 'Education technology', description: 'Student and staff records, fees, academic reporting, attendance and parent communication for schools and colleges.' },
  { id: 'sme-software', label: 'SME software packages', description: 'Affordable monthly inventory, sales, purchases, customer, reporting and SMS tools for businesses.' },
  { id: 'institutional-training', label: 'Institutional training', description: 'Sponsored digital skills, ICT, STEM and robotics cohorts paid for by institutions.' },
  { id: 'development-subcontract', label: 'Development subcontracting', description: 'Software, data collection, beneficiary registration, M&E, dashboards and hosting as an implementation partner.' },
  { id: 'digital-product', label: 'Owned digital products', description: 'Repeatable product access: agriculture, NGO, school, USSD and SME platforms.' },
  { id: 'infrastructure', label: 'Hosting & domains', description: 'Hosting, domain registration, DNS and renewals.' },
  { id: 'other', label: 'Other', description: 'Ad-hoc support and services.' },
];

export const SERVICE_CATEGORIES = [
  'Hosting',
  'Domain',
  'Software subscription',
  'Maintenance & support',
  'Implementation',
  'Reporting & support contract',
  'Sponsored training cohort',
  'Product licence',
  'Subcontract component',
  'Other',
];

export const BILLING_TYPES = ['Recurring', 'One-off'];

export const BILLING_CYCLES = ['Monthly', 'Quarterly', 'Annual', 'Every 2 years', 'None'];

export const CLIENT_SERVICE_STATUSES = ['Pending', 'Active', 'Paused', 'Cancelled', 'Completed'];

export const DEFAULT_CURRENCY = 'MWK';

export const RENEWAL_SOON_DAYS = 30;

export const SERVICE_LINE_LABELS = Object.fromEntries(SERVICE_LINES.map((line) => [line.id, line.label]));
