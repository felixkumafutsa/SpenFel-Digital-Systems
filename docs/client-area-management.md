# Client Area Management

## Purpose

Internal admin module (`/admin/clients`) for managing SpenFel's client service relationships: who has which hosting, domain, subscription, one-off implementation, sponsored training cohort or product licence, when it started, what it costs, and when it expires or renews.

Clients do **not** get login accounts in this release. The module is for SpenFel staff only. Won CRM leads can be converted into client accounts on demand, and client records/services link to finance transactions; automated reminders and a client-facing portal remain future phases.

## Structure

| Screen | Route | What it does |
| --- | --- | --- |
| Renewal radar | `/admin/clients` | Active clients, active recurring services, due within 30/60 days, expired count, normalised monthly recurring equivalent, one-off total, upcoming expiries, and service-line breakdown. |
| Clients | `/admin/clients/accounts` | Searchable directory with type/status filters, client create/edit, and a client detail page listing all services with inline renew/edit actions. |
| Services & renewals | `/admin/clients/services` | Master list of all services sorted by expiry, with client, renewal-window, billing, and service-line filters; create/edit from scratch or from the catalogue; one-click **Renew**. |
| Service catalogue | `/admin/clients/catalogue` | Read-only offerings derived from recorded `clientServices`: distinct service names with the latest billing type, cycle, price, currency and usage count. Choosing one pre-fills a new service; no catalogue records are created. |

## Data model

Both collections are private and admin-only. The catalogue is derived in memory from `clientServices`; there is no `clientServiceCatalogue` collection.

### `clientAccounts/{accountId}`
`name`, `clientType`, `status`, optional `contactName`, `contactEmail`, `contactPhone`, `whatsapp`, `accountOwner`, `notes`, `leadId`, `convertedFromLeadAt`, `createdAt`, `createdBy`, `updatedAt`, `updatedBy`.

`leadId` points back to the originating `crmLeads/{leadId}` when the account was created with **Create client** on a Won lead. Conversion is idempotent (`clientAccounts/lead_{leadId}`) and writes `crmLeads/{leadId}.convertedClientAccountId` in the same transaction.

### `clientServices/{serviceId}`
`clientId`, `serviceName`, `serviceLine`, `category`, `billingType` (`Recurring` / `One-off`), `billingCycle` (`Monthly`, `Quarterly`, `Annual`, `Every 2 years`, `None`), `amount`, `currency`, `startDate`, `expiryDate`, `status` (`Pending`, `Active`, `Paused`, `Cancelled`, `Completed`), `autoRenew`, optional `provider`, `domainName`, `externalReference`, `notes`, `lastRenewedAt`, `leadId`, `projectId`, `financeTransactionId`, `renewalId`, and audit fields.

Service lines mirror the six service strategies plus `infrastructure` (hosting/domains) and `other`:

1. `ngo-infrastructure` — digital operations package for NGOs (Tsogolo Lathu Foundation is the starting case study).
2. `education-subscription` — multi-school/college administration subscriptions.
3. `sme-software` — affordable monthly packages for pharmacies, wholesalers, shops, SACCOs, clinics and distributors.
4. `institutional-training` — institution-sponsored training cohorts.
5. `development-subcontract` — implementation components for international development organisations.
6. `digital-product` — licences for SpenFel-owned platforms.
7. `infrastructure` — hosting, domain registration and renewals.
8. `other` — ad-hoc services.

### Derived service catalogue
`deriveCatalogueFromServices()` groups recorded `clientServices` by normalised `serviceName`, keeps the most recently updated record's `serviceLine`, `category`, `billingType`, `billingCycle`, `amount`, `currency` and `notes` as defaults, and counts usage. It is read-only: adding or editing a service updates the catalogue automatically, and choosing an offering only pre-fills a new service form.

## Renewal rules

- Expiry urgency is computed from `expiryDate` and `status`, never stored as a badge: `Expired` when past, `Due soon` within 30 days, `Active` otherwise. One-off and non-dated services are excluded from expiry alerts.
- **Renew** extends `expiryDate` by one `billingCycle` from the later of the current expiry date or today, sets `status` to `Active`, and records `lastRenewedAt`.
- Calendar-month arithmetic clamps month-end dates (e.g. 31 Jan + Monthly → 28/29 Feb).
- Monthly recurring equivalent normalises Quarterly ÷ 3, Annual ÷ 12 and Every 2 years ÷ 24; mixed currencies are displayed without FX conversion.
- No passwords or access secrets are stored — only provider names, domain names and external references.

## CRM and finance links

- **CRM → Client Area:** On a Won lead (`/admin/crm/leads/{leadId}`), **Create client** converts the lead into a `clientAccounts` record with the lead's organisation and contact details, then opens the client record. The lead keeps `convertedClientAccountId` and a change activity entry; repeated clicks return the same account.
- **Client Area → Finance:** Client detail and the services table offer **Record payment** / **Payment**, which opens `/admin/finance` with prefilled type, amount, currency, description, `clientAccountId`, `clientServiceId` and optional `renewalId`. Finance transactions store these links alongside existing `projectId`/`leadId` links, are selectable in the transaction form, and display links back to the client account in transaction detail.
- **Client detail:** Shows the originating CRM lead and linked finance transactions for the client and its services.
- `crmLeads` allow optional `convertedProjectId` and `convertedClientAccountId`; `financeTransactions` allow optional `clientAccountId`, `clientServiceId` and `renewalId` (string or null, max 128 characters). Posted finance transactions remain immutable except the whitelist of reconciliation/status fields and statement backdating (`date`, `reconciledAt` in `YYYY-MM-DD`, `reconciledBy`, `notes`). On **Mark as reconciled**, admins can set a past reconciliation date and optionally backdate the transaction date, which appends an audit note; ledger entries remain immutable.

## Seeding demo data

`npm run seed:crm:samples` writes 5 deterministic, linked sample records to each of `crmLeads`, `clientAccounts`, `clientServices` and `financeTransactions` (plus balanced `financeEntries`) on the local emulator only. Re-running is a no-op; no `clientServiceCatalogue` records are created.

## Security and tests

`firestore.rules` grants admin-only `get/list/create/update` on both collections with schema validation, `createdAt == request.time` on create, `createdAt` immutability on update, and `allow delete: if false`. The catch-all match rule denies unmatched collections (including `clientServiceCatalogue`).

```bash
npm run test:crm                   # includes scripts/tests/clientAreaUtils.test.js
npm run test:client-area:rules     # rules suite against running emulators
npm run test:crm:emulator          # all rules + integration suites
```

## Later phases

Automatic lead conversion on status change, linking client services to delivery projects, renewal notification emails/SMS, contract/invoice attachments, and a client-facing login portal.
