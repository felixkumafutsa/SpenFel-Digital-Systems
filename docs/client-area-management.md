# Client Area Management

## Purpose

Internal admin module (`/admin/clients`) for managing SpenFel's client service relationships: who has which hosting, domain, subscription, one-off implementation, sponsored training cohort or product licence, when it started, what it costs, and when it expires or renews.

Clients do **not** get login accounts in this release. The module is for SpenFel staff only, and is deliberately standalone: CRM lead conversion, delivery project links, finance posting and automated reminders are future phases.

## Structure

| Screen | Route | What it does |
| --- | --- | --- |
| Renewal radar | `/admin/clients` | Active clients, active recurring services, due within 30/60 days, expired count, normalised monthly recurring equivalent, one-off total, upcoming expiries, and service-line breakdown. |
| Clients | `/admin/clients/accounts` | Searchable directory with type/status filters, client create/edit, and a client detail page listing all services with inline renew/edit actions. |
| Services & renewals | `/admin/clients/services` | Master list of all services sorted by expiry, with client, renewal-window, billing, and service-line filters; create/edit from scratch or from the catalogue; one-click **Renew**. |
| Service catalogue | `/admin/clients/catalogue` | Reusable offerings with default billing type, cycle, price and currency; enable/disable items; explicit one-time starter import. |

## Data model

All three collections are private and admin-only.

### `clientAccounts/{accountId}`
`name`, `clientType`, `status`, optional `contactName`, `contactEmail`, `contactPhone`, `whatsapp`, `accountOwner`, `notes`, `createdAt`, `createdBy`, `updatedAt`, `updatedBy`.

### `clientServices/{serviceId}`
`clientId`, `serviceName`, `serviceLine`, `category`, `billingType` (`Recurring` / `One-off`), `billingCycle` (`Monthly`, `Quarterly`, `Annual`, `Every 2 years`, `None`), `amount`, `currency`, `startDate`, `expiryDate`, `status` (`Pending`, `Active`, `Paused`, `Cancelled`, `Completed`), `autoRenew`, optional `provider`, `domainName`, `externalReference`, `notes`, `lastRenewedAt`, and audit fields.

Service lines mirror the six service strategies plus `infrastructure` (hosting/domains) and `other`:

1. `ngo-infrastructure` — digital operations package for NGOs (Tsogolo Lathu Foundation is the starting case study).
2. `education-subscription` — multi-school/college administration subscriptions.
3. `sme-software` — affordable monthly packages for pharmacies, wholesalers, shops, SACCOs, clinics and distributors.
4. `institutional-training` — institution-sponsored training cohorts.
5. `development-subcontract` — implementation components for international development organisations.
6. `digital-product` — licences for SpenFel-owned platforms.
7. `infrastructure` — hosting, domain registration and renewals.
8. `other` — ad-hoc services.

### `clientServiceCatalogue/{itemId}`
`name`, `serviceLine`, `category`, `billingType`, `billingCycle`, `defaultAmount`, `currency`, `description`, `active`, and audit fields. Choosing a catalogue item pre-fills a new service record; later catalogue changes do not alter recorded services.

## Renewal rules

- Expiry urgency is computed from `expiryDate` and `status`, never stored as a badge: `Expired` when past, `Due soon` within 30 days, `Active` otherwise. One-off and non-dated services are excluded from expiry alerts.
- **Renew** extends `expiryDate` by one `billingCycle` from the later of the current expiry date or today, sets `status` to `Active`, and records `lastRenewedAt`.
- Calendar-month arithmetic clamps month-end dates (e.g. 31 Jan + Monthly → 28/29 Feb).
- Monthly recurring equivalent normalises Quarterly ÷ 3, Annual ÷ 12 and Every 2 years ÷ 24; mixed currencies are displayed without FX conversion.
- No passwords or access secrets are stored — only provider names, domain names and external references.

## Security and tests

`firestore.rules` grants admin-only `get/list/create/update` on the three collections with schema validation, `createdAt == request.time` on create, `createdAt` immutability on update, and `allow delete: if false`. The catch-all match rule denies unmatched collections.

```bash
npm run test:crm                   # includes scripts/tests/clientAreaUtils.test.js
npm run test:client-area:rules     # rules suite against running emulators
npm run test:crm:emulator          # all rules + integration suites
```

## Later phases

Won CRM lead → client account conversion, links to delivery projects and finance transactions, renewal notification emails/SMS, contract/invoice attachments, and a client-facing login portal.
