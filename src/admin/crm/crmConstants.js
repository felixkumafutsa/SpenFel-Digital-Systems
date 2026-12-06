export const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Discussion',
  'Proposal Submitted',
  'Negotiation',
  'Won',
  'Lost',
];

export const LEAD_PRIORITIES = ['Low', 'Medium', 'High'];

export const LEAD_SOURCES = [
  'Website',
  'Referral',
  'Direct Contact',
  'Social Media',
  'Existing Client',
  'Other',
];

export const ACTIVITY_TYPES = [
  'Call',
  'WhatsApp',
  'Email',
  'Meeting',
  'Note',
  'Follow-up',
  'Proposal',
];

export const DEFAULT_CURRENCY = 'MWK';

export const FOLLOW_UP_HORIZON_DAYS = 14;

export const LEADS_PAGE_SIZE = 12;

export const BOARD_COLUMN_LIMIT = 25;

export const FOLLOW_UP_BUCKET_LIMIT = 50;

export const LEAD_STATUS_TONES = {
  New: 'slate',
  Contacted: 'blue',
  Discussion: 'violet',
  'Proposal Submitted': 'amber',
  Negotiation: 'orange',
  Won: 'green',
  Lost: 'red',
};

export const PRIORITY_TONES = {
  Low: 'slate',
  Medium: 'amber',
  High: 'red',
};

export const LEAD_FIELD_LABELS = {
  organisationName: 'Organisation name',
  industry: 'Industry',
  website: 'Website',
  contactPerson: 'Contact person',
  contactPosition: 'Contact person position',
  email: 'Email',
  phone: 'Phone',
  whatsapp: 'WhatsApp',
  productService: 'Product or service of interest',
  opportunityDescription: 'Opportunity description',
  estimatedValue: 'Estimated value',
  currency: 'Currency',
  leadSource: 'Lead source',
  status: 'Status',
  priority: 'Priority',
  nextAction: 'Next action',
  nextFollowUpDate: 'Next follow-up date',
  generalNotes: 'General notes',
  lossReason: 'Loss reason',
};

export const IMPORT_TARGET_FIELDS = [
  { key: 'organisationName', label: 'Organisation name', required: true },
  { key: 'productService', label: 'Product / Service' },
  { key: 'email', label: 'Email' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'status', label: 'Status' },
  { key: 'nextAction', label: 'Next steps / Next action' },
  { key: 'contactPerson', label: 'Contact person' },
  { key: 'phone', label: 'Phone' },
  { key: 'contactPosition', label: 'Contact position' },
  { key: 'industry', label: 'Industry' },
  { key: 'website', label: 'Website' },
  { key: 'leadSource', label: 'Lead source' },
  { key: 'priority', label: 'Priority' },
  { key: 'nextFollowUpDate', label: 'Next follow-up date' },
  { key: 'generalNotes', label: 'General notes' },
  { key: 'opportunityDescription', label: 'Opportunity description' },
  { key: 'estimatedValue', label: 'Estimated value' },
  { key: 'currency', label: 'Currency' },
];
