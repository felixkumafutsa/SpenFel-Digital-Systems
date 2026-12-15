# Project and Finance Modules

## Purpose

Add delivery project management and central finance records to the admin workspace. Keep delivery projects separate from the existing public portfolio `projects` collection, and link won CRM leads to delivery records.

The finance module will replace the workbook as the structured record store while preserving its fund allocation and transaction concepts. Treat this plan as the proposed MVP; transaction migration and accounting policy details should be confirmed against the source records before production use.

## What the current workbook shows

The workbook has one `Fund Allocation & Transaction Ledger` sheet with a transaction ledger and a closing-balance summary. The ledger tracks date, reference, description, cash in, cash out, fee, per-fund movements, per-fund balances, and total cash. Its three funds are Savings, Sustainability, and Upkeep. Income examples allocate 10%, 20%, and 70%, respectively. Fees are recorded separately from cash out, and fund movements are used to assign spending to a fund.

The visible ledger totals show MWK 609,000 cash in, MWK 359,286.46 cash out, MWK 15,023.40 in fees, and MWK 234,695.57 closing cash. The closing fund balances are Savings MWK 0, Sustainability MWK 69,730.14, and Upkeep MWK 164,965.43. An adjustment moves MWK 4,335.06 from Sustainability to Savings after Savings becomes negative. The workbook also has an opening/unallocated balance, a USD card reference in a transaction description, and several references marked `TBC`.

These details imply requirements for opening balances, explicit inter-fund transfers, fee attribution, transaction references that can be incomplete until reconciled, and preservation of the historical split used for each income record. The USD mention should become structured currency/exchange-rate fields rather than remaining only in a description.

## Admin information architecture

Add two distinct admin sections:

- **Delivery Projects**: internal delivery work, separate from public portfolio content.
- **Finance**: accounts, funds, transactions, allocation policies, and reports.

Keep the existing CRM for prospects and opportunities. A Won lead exposes a `Create project` action. Project creation should be explicit and idempotent: one won lead should not accidentally create multiple delivery projects. Store its `originatingLeadId` and display the link back to the CRM record.

The first project to set up after the module is ready is **Tsogolo Lathu Foundation**. Capture its actual owner, dates, scope, milestones, and budget from the user; do not invent them from the name.

## Project management MVP

### Project record

Suggested `deliveryProjects/{projectId}` fields:

- `name`, `clientName`, `originatingLeadId`, `projectCode`
- `status`: Proposed, Active, On hold, Completed, Cancelled
- `ownerId`, `teamMemberIds`
- `startDate`, `targetEndDate`, `completedAt`
- `scope`, `deliverables`, `notes`
- `contractValue`, `currency`, `budgetAmount`
- `createdAt`, `createdBy`, `updatedAt`, `updatedBy`

Keep tasks and milestones in separate collections so they can be queried and edited independently:

- `projectTasks/{taskId}`: `projectId`, title, description, assignee, status, priority, start/due dates, completion timestamp, sort order, audit metadata.
- `projectMilestones/{milestoneId}`: `projectId`, title, due date, status, deliverable/acceptance notes, audit metadata.

MVP screens: project list with status/owner/date filters; project overview; task and milestone lists; timeline and activity history; linked CRM lead; and finance summary showing budget, actual costs, and remaining budget.

## Finance MVP

### Core records

- `financeAccounts`: cash/bank/card/payment-provider accounts, base currency, opening balance and opening date, active state, and reconciliation metadata.
- `financeFunds`: Savings, Sustainability, Upkeep, and future configurable funds.
- `financeCategories`: income and expense classifications (for example, client income, bank/payment fees, software, connectivity, and staff/upkeep).
- `financeAllocationPolicies`: named, versioned allocation percentages with effective dates and active state.
- `financeTransactions`: immutable transaction header with date, reference, description, transaction type, status, currency, exchange rate, base-currency amount, source, optional project/lead links, receipt references, author/reviewer, and audit metadata.
- `financeEntries`: balanced journal lines associated with a transaction: account, fund, category, debit/credit amount, and memo. A transaction can contain multiple entries for allocation, fees, and transfers.
- `financeReconciliations`: account, statement period, opening/closing statement balances, matched transactions, unresolved differences, and reviewer.

Use MWK as the initial reporting/base currency, matching the workbook's amounts and MWK default in the CRM. Capture the original currency and exchange rate for non-MWK activity. Do not infer an exchange rate from a description.

### Income allocation

Initialize the editable policy to:

| Fund | Initial allocation |
| --- | ---: |
| Savings | 10% |
| Sustainability | 20% |
| Upkeep | 70% |

Validate that active percentages total 100%. Every allocated income transaction stores the policy version and its calculated fund shares, so changing the policy only affects later transactions. Initially, allocate the gross income and record processing fees separately, matching the workbook's visible pattern; make fee attribution explicit per transaction. Confirm whether this is the intended accounting treatment before importing or posting historical entries.

Transfers between funds must have equal and opposite entries and must not be counted as income or expense. Opening balances must be recorded as dated opening entries, including the workbook's unallocated amount. For a fund shortfall, show the negative balance and flag it for review; require an explicit transfer or authorized adjustment rather than silently borrowing from another fund.

### Posting, correction, and audit rules

- Draft transactions can be edited; posted transactions cannot be silently changed or deleted.
- Correct a posted transaction with a reversing entry and a replacement, linked to the original.
- Write a transaction, its journal entries, and balance updates atomically. Use server-side validation/security rules and an audit trail for posting and review.
- Prevent duplicate imports with a stable source/reference key where available; allow missing references with an `unreconciled` status rather than fabricating one.
- Preserve source description, date, reference, currency, and entered values during migration; keep any normalized category or project mapping as separate fields.

## Reporting

The first finance dashboard should show:

- Cash by account and total cash in the base currency.
- Current balance by fund, with negative/low-balance warnings.
- Income allocation by policy/fund and period.
- Cash in, cash out, fees, and net movement by month.
- Project budget, posted actual cost, and remaining amount.
- Unreconciled or incomplete references and statements.

Reports should be calculated from posted records. Cached balances may improve responsiveness but need a reconciliation action that recomputes them from the ledger.

## Migration and rollout

1. Confirm the account list and opening balances, including which real-world account the workbook's “Total Cash” represents.
2. Confirm whether income percentages apply to gross receipts or receipts net of fees, how foreign-currency rates are chosen, and whether any fund is permitted to go negative.
3. Map each workbook row into a dated transaction plus balanced entries. Preserve `TBC` references as incomplete/unreconciled; represent the adjustment as a transfer, not income. Reconcile the final account and fund balances to the workbook before import.
4. Build project records and the Won-lead conversion flow, then establish Tsogolo Lathu Foundation from confirmed project details.
5. Build finance setup, draft/post transaction flow, configurable allocation policy, and ledger-backed balances.
6. Add receipts, reconciliations, project expense links, and monthly reporting.
7. Test rules and transaction invariants on Firebase emulators before using production records.

## Acceptance checks

- Converting a Won lead creates one linked delivery project and retains the CRM record.
- Project tasks and milestones can be assigned, updated, completed, and reviewed from project detail.
- An income entry allocates exactly to the selected policy; a later policy change does not alter prior entries.
- A fee, an expense, and an inter-fund transfer produce the expected account and fund balances without double-counting income.
- A posted entry cannot be edited/deleted; reversal and replacement retain the audit trail.
- Account and fund balances reconcile to posted ledger entries and statement closing balances.
- The workbook's closing total and three fund balances can be matched from migrated records, with unresolved references clearly reported.

## Inputs needed before posting/import

- Current transaction statements/exports and the intended opening date.
- Names and currencies of the actual bank, cash, card, and provider accounts represented by the workbook.
- Confirmation of the gross-versus-net allocation rule and fee ownership.
- FX-rate source/convention for USD transactions.
- Actual Tsogolo Lathu Foundation project owner, scope, dates, milestones, and approved budget.
