import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  Banknote,
  Check,
  FileText,
  Filter,
  Landmark,
  Loader2,
  Paperclip,
  Plus,
  RefreshCw,
  ScanText,
  Search,
  Settings2,
  Trash2,
  Wallet,
  Wand2,
  Upload,
  FileSpreadsheet,
  Eye,
  Download,
  CalendarDays,
} from 'lucide-react';
import { auth } from '../../firebase';
import {
  computeFinanceSummary,
  createAllocationPolicy,
  createFinanceAccount,
  createFinanceTransaction,
  ensureFinanceDefaults,
  importFinanceTransactions,
  postFinanceDraft,
  reconcileFinanceTransaction,
  reverseAndReplaceFinanceTransaction,
  voidFinanceTransaction,
  subscribeFinanceAccounts,
  subscribeFinanceCategories,
  subscribeFinanceEntries,
  subscribeFinanceFunds,
  subscribeFinancePolicies,
  subscribeFinanceTransactions,
  uploadFinanceReceipt,
} from './financeService';
import { DEFAULT_BASE_CURRENCY, FINANCE_ACCOUNT_TYPES, FINANCE_TRANSACTION_TYPES } from './financeConstants';
import {
  allocationsToText,
  computeFundShares,
  defaultPolicyForm,
  formatDate,
  formatMoney,
  parseAllocationsText,
  roundMoney,
  toDateInputValue,
  validateAllocationRows,
  validateTransaction,
} from './financeUtils';
import { FINANCE_RECEIPT_ACCEPT, isSupportedReceipt, MAX_RECEIPT_BYTES } from './financeReceiptUtils';
import { analyzeWorkbookRows, buildImportTransactions, parseWorkbookFile } from './financeWorkbookImport';
import { buildMonthlySeries, isPostedFinanceStatus } from './financeCorrectionUtils';
import { getFinanceReadiness, OPEN_FINANCE_CONFIRMATIONS } from './financeSetupNotes';
import FinanceTransactionDetail from './FinanceTransactionDetail';
import { subscribeClientAccounts, subscribeClientServices } from '../clients/clientAreaService.js';
import { CrmSkeleton, useCrmToast } from '../crm/CrmUi';

const EMPTY_ACCOUNT = { name: '', type: 'Bank', currency: DEFAULT_BASE_CURRENCY, openingBalance: '', openingDate: toDateInputValue(new Date()), notes: '' };
const EMPTY_TX = {
  date: toDateInputValue(new Date()),
  reference: '',
  description: '',
  type: 'Income',
  status: 'Posted',
  currency: DEFAULT_BASE_CURRENCY,
  amount: '',
  feeAmount: '',
  feeFundId: '',
  accountId: '',
  categoryId: '',
  fundId: '',
  fromFundId: '',
  toFundId: '',
  allocationPolicyId: '',
  projectId: '',
  leadId: '',
  clientAccountId: '',
  clientServiceId: '',
  renewalId: '',
  receiptRefs: '',
  notes: '',
  source: 'manual',
};

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'record', label: 'Record transaction' },
  { id: 'import', label: 'Import workbook' },
  { id: 'setup', label: 'Setup' },
];

function typeTone(type) {
  switch (type) {
    case 'Income': return 'green';
    case 'Expense': return 'red';
    case 'Transfer': return 'blue';
    case 'Adjustment': return 'amber';
    case 'Opening balance': return 'slate';
    default: return 'slate';
  }
}

function statusTone(status) {
  switch (status) {
    case 'Posted': return 'green';
    case 'Reconciled': return 'blue';
    case 'Draft': return 'amber';
    case 'Void': return 'red';
    default: return 'slate';
  }
}

function amountPrefix(type) {
  if (type === 'Income' || type === 'Opening balance' || type === 'Adjustment') return '+';
  if (type === 'Expense') return '-';
  return '';
}

export default function FinancePage() {
  const notify = useCrmToast();
  const location = useLocation();
  const [accounts, setAccounts] = useState([]);
  const [clientAccounts, setClientAccounts] = useState([]);
  const [clientServices, setClientServices] = useState([]);
  const [funds, setFunds] = useState([]);
  const [categories, setCategories] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState('overview');
  const [ledgerQuery, setLedgerQuery] = useState('');
  const [ledgerType, setLedgerType] = useState('');
  const [ledgerStatus, setLedgerStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedTx, setSelectedTx] = useState(null);

  const [accountForm, setAccountForm] = useState(EMPTY_ACCOUNT);
  const [policyForm, setPolicyForm] = useState(defaultPolicyForm());
  const [policyText, setPolicyText] = useState(allocationsToText(defaultPolicyForm().allocations));
  const [txForm, setTxForm] = useState(EMPTY_TX);
  const [savingAccount, setSavingAccount] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savingTx, setSavingTx] = useState(false);
  const [txErrors, setTxErrors] = useState({});

  const receiptInputRef = useRef(null);
  const workbookInputRef = useRef(null);
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState('');
  const [extractingReceipt, setExtractingReceipt] = useState(false);
  const [extractProgress, setExtractProgress] = useState('');
  const [extraction, setExtraction] = useState(null);
  const [extractionError, setExtractionError] = useState('');

  const [workbookFile, setWorkbookFile] = useState(null);
  const [workbookAccountId, setWorkbookAccountId] = useState('');
  const [workbookPolicyId, setWorkbookPolicyId] = useState('');
  const [workbookFeeFundId, setWorkbookFeeFundId] = useState('');
  const [workbookData, setWorkbookData] = useState(null);
  const [workbookAnalysis, setWorkbookAnalysis] = useState(null);
  const [workbookError, setWorkbookError] = useState('');
  const [workbusy, setWorkbusy] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    const unsubs = [];
    const safe = (fn) => (data) => { if (mounted) fn(data); };
    const onErr = (label) => (err) => { console.error(label, err); if (mounted) setError('Could not load finance data. Check your connection and permissions.'); };
    unsubs.push(subscribeFinanceAccounts(safe(setAccounts), onErr('accounts')));
    unsubs.push(subscribeFinanceFunds(safe(setFunds), onErr('funds')));
    unsubs.push(subscribeFinanceCategories(safe(setCategories), onErr('categories')));
    unsubs.push(subscribeFinancePolicies(safe(setPolicies), onErr('policies')));
    unsubs.push(subscribeFinanceTransactions(safe((rows) => { setTransactions(rows); setLoading(false); }), onErr('transactions')));
    unsubs.push(subscribeFinanceEntries(safe(setEntries), onErr('entries')));
    unsubs.push(subscribeClientAccounts(safe(setClientAccounts), (err) => console.error('client accounts', err)));
    unsubs.push(subscribeClientServices(safe(setClientServices), (err) => console.error('client services', err)));
    return () => { mounted = false; unsubs.forEach((u) => u && u()); };
  }, []);

  useEffect(() => {
    if (!txForm.accountId && accounts[0]?.id) setTxForm((c) => ({ ...c, accountId: accounts[0].id }));
  }, [accounts, txForm.accountId]);
  useEffect(() => {
    if (!txForm.allocationPolicyId && policies[0]?.id) setTxForm((c) => ({ ...c, allocationPolicyId: policies[0].id }));
  }, [policies, txForm.allocationPolicyId]);
  useEffect(() => {
    if (!workbookAccountId && accounts[0]?.id) setWorkbookAccountId(accounts[0].id);
  }, [accounts, workbookAccountId]);
  useEffect(() => {
    if (!workbookPolicyId && policies[0]?.id) setWorkbookPolicyId(policies[0].id);
  }, [policies, workbookPolicyId]);
  useEffect(() => {
    if (!workbookData) return;
    const policy = policies.find((p) => p.id === workbookPolicyId) || null;
    const analysis = analyzeWorkbookRows(workbookData.rows, { existingTransactions: transactions, accountId: workbookAccountId, selectedPolicy: policy, funds, feeFundId: workbookFeeFundId });
    setWorkbookAnalysis(analysis);
  }, [workbookData, workbookAccountId, workbookPolicyId, workbookFeeFundId, policies, transactions, funds]);

  useEffect(() => {
    if (!txForm.fundId && funds[0]?.name) {
      setTxForm((c) => ({ ...c, fundId: c.fundId || funds[0].name, fromFundId: c.fromFundId || funds[0].name, toFundId: c.toFundId || (funds[1]?.name || funds[0].name) }));
    }
  }, [funds, txForm.fundId]);

  useEffect(() => {
    if (!receiptFile) {
      setReceiptPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(receiptFile);
    setReceiptPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [receiptFile]);

  const summary = useMemo(() => computeFinanceSummary({ accounts, funds, transactions, entries }), [accounts, funds, transactions, entries]);
  const setupReadiness = useMemo(() => getFinanceReadiness({ accounts, funds, policies }), [accounts, funds, policies]);
  const netMovement = roundMoney((summary.cashIn || 0) - (summary.cashOut || 0) - (summary.fees || 0));
  const monthlySeries = useMemo(() => buildMonthlySeries(transactions, { months: 6 }), [transactions]);
  const maxMonthValue = Math.max(1, ...monthlySeries.flatMap((m) => [m.in, m.out + m.fees]));
  const unreconciledCount = transactions.filter((tx) => tx.status === 'Posted').length;
  const draftCount = transactions.filter((tx) => tx.status === 'Draft').length;

  const selectedPolicy = policies.find((p) => p.id === txForm.allocationPolicyId) || null;
  const allocationPreview = useMemo(() => {
    if (txForm.type !== 'Income') return [];
    const amount = Number(txForm.amount);
    if (!selectedPolicy || !Number.isFinite(amount) || amount <= 0) return [];
    return computeFundShares(amount, selectedPolicy.allocations || []);
  }, [txForm.type, txForm.amount, selectedPolicy]);

  const accountName = (id) => accounts.find((a) => a.id === id)?.name || '—';
  const categoryName = (id) => categories.find((c) => c.id === id)?.name || '';

  const filteredTransactions = useMemo(() => {
    const q = ledgerQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (ledgerType && tx.type !== ledgerType) return false;
      if (ledgerStatus && tx.status !== ledgerStatus) return false;
      if (dateFrom && String(tx.date || '') < dateFrom) return false;
      if (dateTo && String(tx.date || '') > dateTo) return false;
      if (!q) return true;
      const hay = [tx.reference, tx.description, tx.type, tx.status, accountName(tx.accountId), categoryName(tx.categoryId), tx.fundId, tx.fromFundId, tx.toFundId, tx.allocationPolicyName, tx.notes]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [transactions, ledgerQuery, ledgerType, ledgerStatus, dateFrom, dateTo, accounts, categories]);

  const filteredTotals = useMemo(() => {
    const posted = filteredTransactions.filter((tx) => isPostedFinanceStatus(tx.status));
    return {
      in: roundMoney(posted.filter((tx) => tx.type === 'Income').reduce((s, tx) => s + (Number(tx.baseAmount) || 0), 0)),
      out: roundMoney(posted.filter((tx) => tx.type === 'Expense').reduce((s, tx) => s + (Number(tx.baseAmount) || 0), 0)),
      fees: roundMoney(posted.reduce((s, tx) => s + (Number(tx.feeAmount) || 0), 0)),
      count: filteredTransactions.length,
    };
  }, [filteredTransactions]);

  const setupReady = accounts.length > 0 && funds.length > 0;
  const incomeReady = setupReady && policies.length > 0;

  const handleEnsureDefaults = async () => {
    try {
      await ensureFinanceDefaults(auth.currentUser?.uid || null);
      notify('Default funds and categories created (where missing).', 'success');
    } catch (err) {
      console.error(err);
      notify('Could not create defaults. Check permissions.', 'error');
    }
  };

  const submitAccount = async (event) => {
    event.preventDefault();
    if (!accountForm.name.trim()) return notify('Account name is required.', 'error');
    setSavingAccount(true);
    try {
      await createFinanceAccount(accountForm, auth.currentUser?.uid || null);
      setAccountForm({ ...EMPTY_ACCOUNT, currency: accountForm.currency || DEFAULT_BASE_CURRENCY });
      notify('Account saved.', 'success');
    } catch (err) {
      console.error(err);
      notify('Could not save account.', 'error');
    } finally {
      setSavingAccount(false);
    }
  };

  const submitPolicy = async (event) => {
    event.preventDefault();
    const allocations = parseAllocationsText(policyText);
    const validation = validateAllocationRows(allocations);
    if (validation) return notify(validation, 'error');
    setSavingPolicy(true);
    try {
      await createAllocationPolicy({ ...policyForm, allocations, active: true }, auth.currentUser?.uid || null);
      notify('Allocation policy saved.', 'success');
    } catch (err) {
      console.error(err);
      notify('Could not save allocation policy.', 'error');
    } finally {
      setSavingPolicy(false);
    }
  };

  const setTxField = (name, value) => {
    setTxForm((current) => {
      const next = { ...current, [name]: value };
      if (name === 'type') {
        const keepFund = ['Expense', 'Adjustment', 'Opening balance'].includes(value);
        next.fundId = keepFund ? current.fundId : '';
        next.fromFundId = value === 'Transfer' ? current.fromFundId : '';
        next.toFundId = value === 'Transfer' ? current.toFundId : '';
      }
      if (name === 'clientAccountId' && value && current.clientServiceId) {
        const service = clientServices.find((item) => item.id === current.clientServiceId);
        if (service && service.clientId !== value) next.clientServiceId = '';
      }
      return next;
    });
    setTxErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  };

  const clearReceipt = () => {
    setReceiptFile(null);
    setExtraction(null);
    setExtractionError('');
    setExtractProgress('');
    if (receiptInputRef.current) receiptInputRef.current.value = '';
  };

  const handleReceiptSelect = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isSupportedReceipt(file)) {
      notify('Unsupported file. Use a PDF or image screenshot (PNG/JPG/WebP).', 'error');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      notify('Receipt is too large. Maximum size is 10 MB.', 'error');
      event.target.value = '';
      return;
    }
    setReceiptFile(file);
    setExtraction(null);
    setExtractionError('');
    setExtractProgress('');
  };

  const handleExtractReceipt = async () => {
    if (!receiptFile) {
      notify('Select a receipt or invoice first.', 'error');
      return;
    }
    setExtractingReceipt(true);
    setExtractionError('');
    setExtractProgress('Reading file…');
    try {
      const { extractReceipt } = await import('./financeReceiptImport');
      const result = await extractReceipt({
        file: receiptFile,
        onProgress: (p) => {
          if (p.stage === 'pdf') setExtractProgress(`Reading PDF page ${p.page}/${p.total}…`);
          else if (p.stage === 'pdf-render') setExtractProgress(`Preparing scanned page ${p.page}/${p.total}…`);
          else if (p.stage === 'ocr') setExtractProgress(`Reading text${p.page ? ` (page ${p.page}/${p.total})` : ''}${p.progress ? ` ${p.progress}%` : ''}…`);
          else if (p.stage === 'ocr-fallback') setExtractProgress('No selectable text found. Running OCR…');
        },
      });
      setExtraction(result);
      setExtractProgress('');
      if (!result.text) {
        setExtractionError('No readable text was found. You can still save the attachment and enter details manually.');
      } else {
        notify('Text extracted. Review the suggested fields before applying.', 'success');
      }
    } catch (err) {
      console.error('Receipt extraction failed:', err);
      setExtractionError(err?.message || 'Could not extract text from this file.');
      setExtractProgress('');
    } finally {
      setExtractingReceipt(false);
    }
  };

  const applyExtraction = () => {
    const suggestion = extraction?.suggestion;
    if (!suggestion) return;
    setTxForm((current) => {
      const next = { ...current };
      if (suggestion.date) next.date = suggestion.date;
      if (suggestion.amount) next.amount = suggestion.amount;
      if (suggestion.currency) next.currency = suggestion.currency;
      if (suggestion.reference) next.reference = suggestion.reference;
      if (suggestion.description) next.description = suggestion.description;
      if (suggestion.feeAmount) next.feeAmount = suggestion.feeAmount;
      if (suggestion.reference && !current.receiptRefs) next.receiptRefs = suggestion.reference;
      if (!current.notes && suggestion.vendor) next.notes = `Imported from receipt: ${suggestion.vendor}`;
      return next;
    });
    notify('Suggested fields applied. Please review before saving.', 'success');
  };

  // Pre-fill from client-area handoff links (?prefill=...&clientAccountId=...&clientServiceId=...&renewalId=...).
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('prefill') !== '1') return;
    setTxForm((current) => ({
      ...current,
      type: params.get('type') || current.type,
      amount: params.get('amount') || current.amount,
      currency: params.get('currency') || current.currency,
      description: params.get('description') || current.description,
      reference: params.get('reference') || current.reference,
      clientAccountId: params.get('clientAccountId') || current.clientAccountId,
      clientServiceId: params.get('clientServiceId') || current.clientServiceId,
      renewalId: params.get('renewalId') || current.renewalId,
      date: params.get('date') || current.date,
    }));
    setActiveTab('record');
  }, [location.search]);

  const submitTx = async (event) => {
    event.preventDefault();
    const nextErrors = validateTransaction(txForm);
    setTxErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      notify('Please fix the highlighted transaction fields.', 'error');
      return;
    }
    setSavingTx(true);
    try {
      let attachment = null;
      if (receiptFile) {
        attachment = await uploadFinanceReceipt(receiptFile, { userId: auth.currentUser?.uid || null });
      }
      const payload = {
        ...txForm,
        source: receiptFile ? 'receipt-import' : (txForm.source || 'manual'),
        attachment,
        extraction: extraction ? {
          method: extraction.method || '',
          fileName: extraction.fileName || receiptFile?.name || '',
          fileType: extraction.fileType || receiptFile?.type || '',
          extractedAt: new Date().toISOString(),
          textPreview: String(extraction.text || '').slice(0, 4000),
          suggestion: extraction.suggestion || null,
        } : null,
        // preserve cross-module links when form was opened from client/lead context
        clientAccountId: txForm.clientAccountId || null,
        clientServiceId: txForm.clientServiceId || null,
        renewalId: txForm.renewalId || null,
      };
      await createFinanceTransaction(payload, auth.currentUser?.uid || null, { policies, funds });
      setTxForm((current) => ({
        ...EMPTY_TX,
        accountId: current.accountId,
        allocationPolicyId: current.allocationPolicyId,
        currency: current.currency,
        type: current.type,
        date: toDateInputValue(new Date()),
      }));
      clearReceipt();
      setTxErrors({});
      notify(attachment ? 'Transaction recorded with receipt attached.' : 'Transaction recorded.', 'success');
      setActiveTab('ledger');
    } catch (err) {
      console.error(err);
      notify(err?.code === 'permission-denied' ? 'You do not have permission to save finance records.' : (err?.message || 'Could not save transaction.'), 'error');
    } finally {
      setSavingTx(false);
    }
  };

  const handleWorkbookFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      notify('Choose an .xlsx or .csv workbook.', 'error');
      event.target.value = '';
      return;
    }
    setWorkbusy(true);
    setWorkbookError('');
    setWorkbookFile(file);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseWorkbookFile(buffer, file.name);
      setWorkbookData(parsed);
      if (parsed.issues.some((i) => i.level === 'error')) setWorkbookError(parsed.issues.find((i) => i.level === 'error').message);
      notify(`Parsed ${parsed.rows.length} row(s) from ${parsed.sheetName || file.name} (header row ${parsed.headerRowNumber || 1}).`, 'success');
    } catch (err) {
      console.error('Workbook parse failed:', err);
      setWorkbookError(err?.message || 'Could not parse the workbook.');
      setWorkbookData(null);
    } finally {
      setWorkbusy(false);
      // Allow the same workbook to be selected again after a correction or retry.
      if (workbookInputRef.current) workbookInputRef.current.value = '';
    }
  };

  const toggleWorkbookRow = (rowId, value) => {
    setWorkbookAnalysis((current) => {
      if (!current) return current;
      return {
        ...current,
        rows: current.rows.map((row) => row.rowId === rowId ? { ...row, action: value } : row),
      };
    });
  };

  const commitWorkbookImport = async () => {
    if (!workbookAnalysis) return;
    const selected = buildImportTransactions(workbookAnalysis.rows, {
      accountId: workbookAccountId,
      currency: DEFAULT_BASE_CURRENCY,
      allocationPolicyId: workbookPolicyId,
      allocationPolicyName: policies.find((p) => p.id === workbookPolicyId)?.name || '',
      feeFundId: workbookFeeFundId,
    });
    if (!selected.length) return notify('No rows are selected for import.', 'error');
    if (!workbookAccountId) return notify('Select the account to post these rows to.', 'error');
    if (selected.some((tx) => tx.type === 'Income' && !tx.allocationPolicyId)) {
      return notify('Select an income policy before importing income rows.', 'error');
    }
    if (selected.some((tx) => tx.type === 'Income' && (tx.feeAmount || 0) > 0 && !tx.feeFundId)) {
      return notify('Select the fund to deduct imported income fees from.', 'error');
    }
    setImporting(true);
    try {
      const { importedIds, skippedIds } = await importFinanceTransactions(selected, {
        userId: auth.currentUser?.uid || null,
        accountId: workbookAccountId,
        currency: DEFAULT_BASE_CURRENCY,
        policies,
        funds,
      });
      notify(`Imported ${importedIds.length} transaction(s).${skippedIds.length ? ` ${skippedIds.length} already-imported row(s) skipped.` : ''}`, 'success');
      setWorkbookFile(null);
      setWorkbookData(null);
      setWorkbookAnalysis(null);
      setWorkbookError('');
      setActiveTab('ledger');
    } catch (err) {
      console.error('Workbook import failed:', err);
      notify(err?.code === 'permission-denied' ? 'You do not have permission to save finance records.' : (err?.message || 'Could not import workbook.'), 'error');
    } finally {
      setImporting(false);
    }
  };

  const selectedTxEntries = useMemo(() => selectedTx ? entries.filter((entry) => entry.transactionId === selectedTx.id) : [], [entries, selectedTx]);

  const exportLedgerCsv = () => {
    const rows = filteredTransactions.map((tx) => ({
      date: tx.date || '',
      reference: tx.reference || '',
      description: tx.description || '',
      type: tx.type || '',
      status: tx.status || '',
      account: accountName(tx.accountId),
      fund: tx.type === 'Transfer' ? `${tx.fromFundId || ''} -> ${tx.toFundId || ''}` : (tx.fundId || tx.allocationPolicyName || ''),
      amount: tx.baseAmount ?? '',
      fee: tx.feeAmount ?? '',
      currency: tx.currency || DEFAULT_BASE_CURRENCY,
      notes: tx.notes || '',
    }));
    const header = Object.keys(rows[0] || { date: '', reference: '', description: '', type: '', status: '', account: '', fund: '', amount: '', fee: '', currency: '', notes: '' });
    const escape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const csv = [header.join(','), ...rows.map((row) => header.map((key) => escape(row[key])).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `spenfel-ledger-${toDateInputValue(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify(`Exported ${rows.length} ledger row(s).`, 'success');
  };

  const handlePostDraft = async (tx) => {
    await postFinanceDraft(tx.id, auth.currentUser?.uid || null);
    notify('Draft posted.', 'success');
  };
  const handleReconcile = async (tx, options) => {
    await reconcileFinanceTransaction(tx.id, options, auth.currentUser?.uid || null);
    notify(options?.date && options.date !== tx.date
      ? 'Transaction backdated and marked as reconciled.'
      : 'Transaction marked as reconciled.', 'success');
  };
  const handleVoid = async (tx, reason) => {
    await voidFinanceTransaction(tx.id, { reason }, auth.currentUser?.uid || null);
    notify('Transaction voided. It remains in the audit trail.', 'success');
  };
  const handleCorrect = async (tx, values, reason) => {
    await reverseAndReplaceFinanceTransaction(tx, values, { userId: auth.currentUser?.uid || null, policies, funds, reason });
    notify('Reversal and replacement posted.', 'success');
  };

  const maxFundAbs = Math.max(1, ...summary.fundBalances.map((f) => Math.abs(Number(f.balance) || 0)));

  return (
    <div className="finance-page">
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">FINANCE</p>
          <h1>Finance and fund tracking</h1>
          <p>Track accounts, fund balances, and allocation-backed transactions in one ledger.</p>
        </div>
        <div className="crm-heading-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={handleEnsureDefaults}><RefreshCw size={16} /> Seed defaults</button>
          <button type="button" className="admin-button admin-button--primary" onClick={() => setActiveTab('record')}><Plus size={16} /> Record transaction</button>
        </div>
      </div>

      {error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{error}</div>}

      {loading ? <CrmSkeleton variant="stat" count={4} /> : (
        <div className="finance-stat-grid">
          <article className="crm-stat-card finance-stat-card"><div className="crm-stat-card__icon finance-stat-card__icon--cash"><Wallet size={18} /></div><div><p>Total cash</p><strong>{formatMoney(summary.totalCash)}</strong><span className="finance-stat-card__meta">Across {accounts.length} account{accounts.length === 1 ? '' : 's'}</span></div></article>
          <article className="crm-stat-card finance-stat-card"><div className="crm-stat-card__icon finance-stat-card__icon--in"><ArrowDownLeft size={18} /></div><div><p>Cash in (posted)</p><strong>{formatMoney(summary.cashIn)}</strong><span className="finance-stat-card__meta">Income received</span></div></article>
          <article className="crm-stat-card finance-stat-card"><div className="crm-stat-card__icon finance-stat-card__icon--out"><ArrowUpRight size={18} /></div><div><p>Cash out (posted)</p><strong>{formatMoney(summary.cashOut)}</strong><span className="finance-stat-card__meta">Expenses recorded</span></div></article>
          <article className="crm-stat-card finance-stat-card"><div className="crm-stat-card__icon finance-stat-card__icon--fee"><Banknote size={18} /></div><div><p>Fees / net movement</p><strong>{formatMoney(netMovement)}</strong><span className="finance-stat-card__meta">Fees: {formatMoney(summary.fees)} · {unreconciledCount} unreconciled · {draftCount} draft</span></div></article>
        </div>
      )}

      <div className="finance-tabs" role="tablist" aria-label="Finance sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`finance-tab${activeTab === tab.id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            {tab.id === 'ledger' ? <span className="finance-tab__count">{transactions.length}</span> : null}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="crm-dashboard-grid">
          <section className="admin-card crm-detail-full">
            <div className="admin-card__heading">
              <div><p className="admin-kicker">FILTER</p><h2>Reporting period</h2></div>
              {(dateFrom || dateTo) && <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => { setDateFrom(''); setDateTo(''); }}>Clear dates</button>}
            </div>
            <div className="finance-ledger-toolbar" style={{ marginBottom: 0 }}>
              <label className="finance-filter finance-filter--date"><CalendarDays size={14} /><input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" /></label>
              <label className="finance-filter finance-filter--date"><span>to</span><input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" /></label>
              <span className="crm-muted">Date range also filters the ledger.</span>
            </div>
          </section>

          <section className="admin-card crm-detail-full">
            <div className="admin-card__heading">
              <div><p className="admin-kicker">SETUP NOTES</p><h2>Before posting or importing</h2></div>
              <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => setActiveTab('setup')}><Settings2 size={14} /> Open setup</button>
            </div>
            <div className="finance-readiness">
              {setupReadiness.map((item) => (
                <div key={item.id} className={`finance-readiness__row${item.done ? ' is-done' : ''}`}>
                  <span className="finance-readiness__icon">{item.done ? <Check size={14} /> : <AlertCircle size={14} />}</span>
                  <div className="finance-readiness__meta"><strong>{item.label}</strong><span className="crm-muted">{item.hint}</span></div>
                  <span className="finance-readiness__state">{item.done ? 'Ready' : 'Pending'}</span>
                </div>
              ))}
              <div className="finance-readiness__notes">
                <strong>Still need confirmation</strong>
                <ul>
                  {OPEN_FINANCE_CONFIRMATIONS.map((item) => (
                    <li key={item.id}><b>{item.title}:</b> {item.detail}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section className="admin-card">
            <div className="admin-card__heading">
              <div><p className="admin-kicker">FUNDS</p><h2>Fund balances</h2></div>
              <span className="admin-count">{summary.fundBalances.length} funds</span>
            </div>
            {summary.fundBalances.length === 0 ? (
              <div className="admin-empty admin-empty--compact"><Wallet size={24} /><strong>No fund balances yet</strong><span>Seed defaults and record a posted transaction to see fund movement.</span></div>
            ) : (
              <div className="finance-fund-list">
                {summary.fundBalances.map((fund) => {
                  const pct = Math.max(6, (Math.abs(Number(fund.balance) || 0) / maxFundAbs) * 100);
                  const negative = Number(fund.balance) < 0;
                  return (
                    <div key={fund.name} className="finance-fund-row">
                      <div className="finance-fund-row__top">
                        <div>
                          <strong>{fund.name}</strong>
                          <span className="crm-muted">Available balance</span>
                        </div>
                        <span className={`finance-amount ${negative ? 'is-negative' : 'is-positive'}`}>{formatMoney(fund.balance)}</span>
                      </div>
                      <div className="finance-fund-row__track" aria-hidden="true">
                        <div className={`finance-fund-row__fill ${negative ? 'is-negative' : ''}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="admin-card">
            <div className="admin-card__heading">
              <div><p className="admin-kicker">ACCOUNTS</p><h2>Cash accounts</h2></div>
              <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => setActiveTab('setup')}><Settings2 size={14} /> Manage</button>
            </div>
            {accounts.length === 0 ? (
              <div className="admin-empty admin-empty--compact"><Landmark size={24} /><strong>No accounts yet</strong><span>Add a real bank, cash, or mobile money account in Setup.</span><button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => setActiveTab('setup')}>Go to setup</button></div>
            ) : (
              <div className="finance-account-list">
                {summary.accountBalances.map((account) => (
                  <div key={account.id} className="finance-account-row">
                    <div className="finance-account-row__main">
                      <div className="finance-account-row__icon"><Landmark size={16} /></div>
                      <div>
                        <strong>{account.name}</strong>
                        <div className="crm-muted">{account.type} · {account.currency || DEFAULT_BASE_CURRENCY}</div>
                      </div>
                    </div>
                    <div className="finance-account-row__balance">
                      <strong>{formatMoney(account.balance, account.currency)}</strong>
                      <span className="crm-muted">Opening {formatMoney(account.openingBalance || 0, account.currency)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="admin-card">
            <div className="admin-card__heading">
              <div><p className="admin-kicker">CASH FLOW</p><h2>Last 6 months</h2></div>
              <span className="crm-muted">Posted only</span>
            </div>
            <div className="finance-month-chart" aria-label="Monthly cash flow chart">
              {monthlySeries.map((month) => (
                <div key={month.key} className="finance-month-row">
                  <div className="finance-month-row__label"><strong>{month.label}</strong><span className={month.net < 0 ? 'finance-amount is-negative' : 'finance-amount is-positive'}>{formatMoney(month.net)}</span></div>
                  <div className="finance-month-row__bars">
                    <div className="finance-month-row__track" title={`In ${formatMoney(month.in)}`}><div className="finance-month-row__fill is-in" style={{ width: `${(month.in / maxMonthValue) * 100}%` }} /></div>
                    <div className="finance-month-row__track" title={`Out ${formatMoney(month.out + month.fees)}`}><div className="finance-month-row__fill is-out" style={{ width: `${((month.out + month.fees) / maxMonthValue) * 100}%` }} /></div>
                  </div>
                  <div className="finance-month-row__meta"><span>In {formatMoney(month.in)}</span><span>Out {formatMoney(month.out + month.fees)}</span></div>
                </div>
              ))}
            </div>
            <div className="finance-chart-legend"><span><i className="is-in" /> Cash in</span><span><i className="is-out" /> Cash out + fees</span></div>
          </section>

          <section className="admin-card crm-detail-full">
            <div className="admin-card__heading">
              <div><p className="admin-kicker">RECENT ACTIVITY</p><h2>Needs attention & latest transactions</h2></div>
              <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => setActiveTab('ledger')}>View all</button>
            </div>
            {transactions.length === 0 ? (
              <div className="admin-empty admin-empty--compact"><ArrowRightLeft size={24} /><strong>No transactions yet</strong><span>Record your first transaction to populate balances and reports.</span><button type="button" className="admin-button admin-button--primary admin-button--small" onClick={() => setActiveTab('record')}><Plus size={14} /> Record transaction</button></div>
            ) : (
              <div className="admin-table-scroll">
                <table className="admin-table finance-table">
                  <thead><tr><th>Date</th><th>Details</th><th>Account</th><th>Type</th><th>Amount</th><th>Status</th><th></th></tr></thead>
                  <tbody>
                    {transactions.slice(0, 8).map((tx) => (
                      <tr key={tx.id} className="finance-row--clickable" onClick={() => setSelectedTx(tx)}>
                        <td>{formatDate(tx.date)}</td>
                        <td>
                          <div className="finance-ledger-details">
                            <strong>{tx.description || tx.reference || 'Transaction'}</strong>
                            <span className="crm-muted">{[tx.reference, tx.reversalOf ? 'Reversal' : tx.replacesTransactionId ? 'Replacement' : '', tx.allocationPolicyName ? `Policy: ${tx.allocationPolicyName}` : ''].filter(Boolean).join(' · ') || 'No reference'}</span>
                          </div>
                        </td>
                        <td>{accountName(tx.accountId)}</td>
                        <td><span className={`crm-badge crm-badge--${typeTone(tx.type)}`}>{tx.type}</span></td>
                        <td className={tx.type === 'Expense' ? 'finance-amount is-negative' : tx.type === 'Income' ? 'finance-amount is-positive' : ''}>{amountPrefix(tx.type)}{formatMoney(tx.baseAmount, tx.currency || DEFAULT_BASE_CURRENCY)}</td>
                        <td><span className={`crm-badge crm-badge--${statusTone(tx.status)}`}>{tx.status}</span></td>
                        <td><button type="button" className="admin-icon-button finance-row-action" aria-label="View transaction" onClick={(e) => { e.stopPropagation(); setSelectedTx(tx); }}><Eye size={15} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'ledger' && (
        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading">
            <div><p className="admin-kicker">LEDGER</p><h2>Transactions</h2></div>
            <span className="admin-count">{filteredTransactions.length} shown</span>
          </div>

          <div className="finance-ledger-toolbar">
            <label className="crm-search finance-ledger-search">
              <Search size={16} />
              <input value={ledgerQuery} onChange={(e) => setLedgerQuery(e.target.value)} placeholder="Search reference, description, account..." />
            </label>
            <label className="finance-filter">
              <Filter size={14} />
              <select value={ledgerType} onChange={(e) => setLedgerType(e.target.value)}>
                <option value="">All types</option>
                {FINANCE_TRANSACTION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label className="finance-filter">
              <span>Status</span>
              <select value={ledgerStatus} onChange={(e) => setLedgerStatus(e.target.value)}>
                <option value="">All statuses</option>
                <option value="Posted">Posted</option>
                <option value="Reconciled">Reconciled</option>
                <option value="Draft">Draft</option>
                <option value="Void">Void</option>
              </select>
            </label>
            <label className="finance-filter finance-filter--date"><CalendarDays size={14} /><input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" /></label>
            <label className="finance-filter finance-filter--date"><span>to</span><input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" /></label>
            {(ledgerQuery || ledgerType || ledgerStatus || dateFrom || dateTo) && (
              <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => { setLedgerQuery(''); setLedgerType(''); setLedgerStatus(''); setDateFrom(''); setDateTo(''); }}>Clear</button>
            )}
            <button type="button" className="admin-button admin-button--quiet admin-button--small finance-ledger-export" onClick={exportLedgerCsv}><Download size={14} /> Export CSV</button>
          </div>

          <div className="finance-ledger-summary">
            <span>Showing: <strong>{filteredTotals.count}</strong></span>
            <span>Cash in: <strong className="finance-amount is-positive">{formatMoney(filteredTotals.in)}</strong></span>
            <span>Cash out: <strong className="finance-amount is-negative">{formatMoney(filteredTotals.out)}</strong></span>
            <span>Fees: <strong>{formatMoney(filteredTotals.fees)}</strong></span>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="admin-empty admin-empty--compact"><ArrowRightLeft size={24} /><strong>{transactions.length === 0 ? 'No transactions yet' : 'No matching transactions'}</strong><span>{transactions.length === 0 ? 'Record a transaction to start building the ledger.' : 'Try a different search or filter.'}</span></div>
          ) : (
            <div className="admin-table-scroll">
              <table className="admin-table finance-table">
                <thead><tr><th>Date</th><th>Reference</th><th>Description</th><th>Account</th><th>Fund / Allocation</th><th>Type</th><th>Amount</th><th>Fee</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="finance-row--clickable" onClick={() => setSelectedTx(tx)}>
                      <td className="finance-date-cell">{formatDate(tx.date)}</td>
                      <td>{tx.reference || <span className="crm-muted">—</span>}</td>
                      <td>
                        <div className="finance-ledger-details">
                          <strong>{tx.description || '—'}</strong>
                          <span className="crm-muted">{[tx.notes, tx.reversalOf ? 'Reversal' : tx.replacesTransactionId ? 'Replacement' : ''].filter(Boolean).join(' · ') || ' '}</span>
                        </div>
                      </td>
                      <td>{accountName(tx.accountId)}</td>
                      <td>
                        {tx.type === 'Income' && tx.allocationPolicyName
                          ? <span className="crm-muted">Policy: {tx.allocationPolicyName}</span>
                          : tx.type === 'Transfer'
                            ? <span className="crm-muted">{tx.fromFundId || '—'} → {tx.toFundId || '—'}</span>
                            : <span className="crm-muted">{tx.fundId || '—'}</span>}
                      </td>
                      <td><span className={`crm-badge crm-badge--${typeTone(tx.type)}`}>{tx.type}</span></td>
                      <td className={tx.type === 'Expense' ? 'finance-amount is-negative' : tx.type === 'Income' ? 'finance-amount is-positive' : ''}>
                        {amountPrefix(tx.type)}{formatMoney(tx.baseAmount, tx.currency || DEFAULT_BASE_CURRENCY)}
                      </td>
                      <td>{tx.feeAmount != null ? formatMoney(tx.feeAmount, tx.currency || DEFAULT_BASE_CURRENCY) : <span className="crm-muted">—</span>}</td>
                      <td><span className={`crm-badge crm-badge--${statusTone(tx.status)}`}>{tx.status}</span></td>
                      <td><button type="button" className="admin-icon-button finance-row-action" aria-label="View transaction" onClick={(e) => { e.stopPropagation(); setSelectedTx(tx); }}><Eye size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'record' && (
        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading">
            <div><p className="admin-kicker">NEW TRANSACTION</p><h2>Record transaction</h2></div>
            <span className="crm-muted">Posted transactions are saved as immutable ledger records.</span>
          </div>

          {!setupReady && (
            <div className="admin-alert" role="status">
              <AlertCircle size={17} />
              <span>Before recording transactions, add at least one account and seed default funds/categories. { !incomeReady ? 'Income also needs an allocation policy.' : ''}</span>
              <button type="button" className="admin-text-button" onClick={() => setActiveTab('setup')}>Open setup</button>
            </div>
          )}

          <form className="finance-record-form" onSubmit={submitTx}>
            <div className="finance-record-grid">
              <div className="finance-record-main">
                <div className="crm-form__section finance-import-card">
                  <div className="finance-import-card__heading">
                    <div>
                      <h3><ScanText size={16} /> Import from receipt / invoice</h3>
                      <p className="crm-muted">Upload a screenshot or PDF. We’ll extract text and suggest fields — you review before saving.</p>
                    </div>
                    {receiptFile ? <span className="crm-badge crm-badge--blue">{receiptFile.type === 'application/pdf' ? 'PDF' : 'Image'}</span> : null}
                  </div>

                  <div className="finance-import-controls">
                    <input ref={receiptInputRef} id="finance-receipt-input" className="finance-file-input" type="file" accept={FINANCE_RECEIPT_ACCEPT} onChange={handleReceiptSelect} />
                    <label htmlFor="finance-receipt-input" className="admin-button admin-button--quiet finance-file-label">
                      <Paperclip size={16} /> {receiptFile ? 'Change file' : 'Choose file'}
                    </label>
                    <button type="button" className="admin-button admin-button--primary" onClick={handleExtractReceipt} disabled={!receiptFile || extractingReceipt}>
                      {extractingReceipt ? <Loader2 className="admin-spin" size={16} /> : <Wand2 size={16} />}
                      {extractingReceipt ? 'Extracting…' : 'Extract & prefill'}
                    </button>
                    {receiptFile && <button type="button" className="admin-button admin-button--quiet" onClick={clearReceipt} disabled={extractingReceipt || savingTx}><Trash2 size={15} /> Remove</button>}
                  </div>

                  {receiptFile && (
                    <div className="finance-import-file">
                      <div className="finance-import-file__meta">
                        <FileText size={16} />
                        <div>
                          <strong>{receiptFile.name}</strong>
                          <span className="crm-muted">{(receiptFile.size / 1024).toFixed(0)} KB · {receiptFile.type || 'file'}{extractProgress ? ` · ${extractProgress}` : ''}</span>
                        </div>
                      </div>
                      {receiptPreviewUrl && receiptFile.type?.startsWith('image/') && (
                        <img className="finance-import-preview" src={receiptPreviewUrl} alt="Receipt preview" />
                      )}
                    </div>
                  )}

                  {extractionError && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={16} />{extractionError}</div>}

                  {extraction?.suggestion && (
                    <div className="finance-extraction-result">
                      <div className="finance-extraction-result__heading">
                        <div>
                          <strong>Suggested fields</strong>
                          <span className="crm-muted">Extracted via {extraction.method === 'ocr' ? 'OCR' : extraction.method === 'pdf-ocr' ? 'PDF scan OCR' : 'PDF text'}. Review before applying.</span>
                        </div>
                        <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={applyExtraction}><Wand2 size={14} /> Apply to form</button>
                      </div>
                      <div className="finance-suggestion-grid">
                        <div><span>Date</span><strong>{extraction.suggestion.date || '—'}</strong></div>
                        <div><span>Amount</span><strong>{extraction.suggestion.amount || '—'}</strong></div>
                        <div><span>Currency</span><strong>{extraction.suggestion.currency || '—'}</strong></div>
                        <div><span>Reference</span><strong>{extraction.suggestion.reference || '—'}</strong></div>
                        <div className="finance-suggestion-grid__wide"><span>Description</span><strong>{extraction.suggestion.description || '—'}</strong></div>
                        <div><span>Fee</span><strong>{extraction.suggestion.feeAmount || '—'}</strong></div>
                      </div>
                      <details className="finance-extracted-text">
                        <summary>Show extracted text</summary>
                        <pre>{extraction.text || 'No text extracted.'}</pre>
                      </details>
                    </div>
                  )}
                </div>

                <div className="crm-form__section">
                  <h3>Transaction details</h3>
                  <div className="admin-field-row">
                    <label className="admin-field"><span>Date <i>*</i></span><input type="date" value={txForm.date} onChange={(e) => setTxField('date', e.target.value)} />{txErrors.date && <small className="crm-field-error">{txErrors.date}</small>}</label>
                    <label className="admin-field"><span>Type <i>*</i></span>
                      <select value={txForm.type} onChange={(e) => setTxField('type', e.target.value)}>
                        {FINANCE_TRANSACTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </label>
                    <label className="admin-field"><span>Amount ({txForm.currency || DEFAULT_BASE_CURRENCY}) <i>*</i></span><input type="number" min="0" step="0.01" value={txForm.amount} onChange={(e) => setTxField('amount', e.target.value)} placeholder="0.00" />{txErrors.amount && <small className="crm-field-error">{txErrors.amount}</small>}</label>
                  </div>
                  <div className="admin-field-row">
                    <label className="admin-field"><span>Account <i>*</i></span>
                      <select value={txForm.accountId} onChange={(e) => setTxField('accountId', e.target.value)}>
                        <option value="">Select account</option>
                        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency || DEFAULT_BASE_CURRENCY})</option>)}
                      </select>
                      {txErrors.accountId && <small className="crm-field-error">{txErrors.accountId}</small>}
                    </label>
                    <label className="admin-field"><span>Category</span>
                      <select value={txForm.categoryId} onChange={(e) => setTxField('categoryId', e.target.value)}>
                        <option value="">Select category</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.type})</option>)}
                      </select>
                    </label>
                    <label className="admin-field"><span>Reference</span><input value={txForm.reference} onChange={(e) => setTxField('reference', e.target.value)} placeholder="Receipt / ref / TBC" /></label>
                  </div>
                  <label className="admin-field"><span>Description</span><input value={txForm.description} onChange={(e) => setTxField('description', e.target.value)} placeholder="What was this transaction for?" /></label>
                </div>

                <div className="crm-form__section">
                  <h3>{txForm.type === 'Income' ? 'Income allocation' : txForm.type === 'Transfer' ? 'Transfer details' : 'Fund details'}</h3>

                  {txForm.type === 'Income' && (
                    <div className="admin-field-row">
                      <label className="admin-field"><span>Allocation policy <i>*</i></span>
                        <select value={txForm.allocationPolicyId} onChange={(e) => setTxField('allocationPolicyId', e.target.value)}>
                          <option value="">Select policy</option>
                          {policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        {txErrors.allocationPolicyId && <small className="crm-field-error">{txErrors.allocationPolicyId}</small>}
                      </label>
                      <label className="admin-field"><span>Fee amount (optional)</span><input type="number" min="0" step="0.01" value={txForm.feeAmount} onChange={(e) => setTxField('feeAmount', e.target.value)} placeholder="0.00" /></label>
                    </div>
                  )}

                  {txForm.type === 'Expense' && (
                    <label className="admin-field"><span>Fund <i>*</i></span>
                      <select value={txForm.fundId} onChange={(e) => setTxField('fundId', e.target.value)}>
                        <option value="">Select fund</option>
                        {funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                      </select>
                      {txErrors.fundId && <small className="crm-field-error">{txErrors.fundId}</small>}
                    </label>
                  )}

                  {txForm.type === 'Transfer' && (
                    <div className="admin-field-row">
                      <label className="admin-field"><span>From fund <i>*</i></span>
                        <select value={txForm.fromFundId} onChange={(e) => setTxField('fromFundId', e.target.value)}>
                          <option value="">Select source fund</option>
                          {funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                        </select>
                        {txErrors.fromFundId && <small className="crm-field-error">{txErrors.fromFundId}</small>}
                      </label>
                      <label className="admin-field"><span>To fund <i>*</i></span>
                        <select value={txForm.toFundId} onChange={(e) => setTxField('toFundId', e.target.value)}>
                          <option value="">Select destination fund</option>
                          {funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                        </select>
                        {txErrors.toFundId && <small className="crm-field-error">{txErrors.toFundId}</small>}
                      </label>
                    </div>
                  )}

                  {(txForm.type === 'Adjustment' || txForm.type === 'Opening balance') && (
                    <label className="admin-field"><span>Fund</span>
                      <select value={txForm.fundId} onChange={(e) => setTxField('fundId', e.target.value)}>
                        <option value="">Unallocated / select fund</option>
                        {funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                      </select>
                    </label>
                  )}

                  {Number(txForm.feeAmount) > 0 && (
                    <label className="admin-field"><span>Fee deducted from {txForm.type === 'Income' && <i>*</i>}</span>
                      <select value={txForm.feeFundId} onChange={(e) => setTxField('feeFundId', e.target.value)}>
                        <option value="">{txForm.type === 'Income' ? 'Select fund' : (txForm.fundId || 'Use primary fund')}</option>
                        {funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                      </select>
                      {txErrors.feeFundId && <small className="crm-field-error">{txErrors.feeFundId}</small>}
                    </label>
                  )}

                  <label className="admin-field"><span>Notes <small>(optional)</small></span><textarea rows={3} value={txForm.notes} onChange={(e) => setTxField('notes', e.target.value)} placeholder="Internal note, receipt context, reconciliation note..." /></label>
                  <div className="admin-field-row">
                    <label className="admin-field"><span>Client account <small>(optional)</small></span>
                      <select value={txForm.clientAccountId || ''} onChange={(e) => setTxField('clientAccountId', e.target.value)}>
                        <option value="">Not linked</option>
                        {clientAccounts.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
                      </select>
                    </label>
                    <label className="admin-field"><span>Client service <small>(optional)</small></span>
                      <select value={txForm.clientServiceId || ''} onChange={(e) => setTxField('clientServiceId', e.target.value)}>
                        <option value="">Not linked</option>
                        {clientServices
                          .filter((service) => !txForm.clientAccountId || service.clientId === txForm.clientAccountId)
                          .map((service) => <option key={service.id} value={service.id}>{service.serviceName}</option>)}
                      </select>
                    </label>
                  </div>
                  {txForm.renewalId && <p className="crm-muted">Linked renewal: {txForm.renewalId}</p>}
                </div>
              </div>

              <aside className="finance-record-aside">
                <div className="finance-preview-card">
                  <p className="admin-kicker">PREVIEW</p>
                  <h3>Posting summary</h3>
                  <dl className="finance-preview-list">
                    <div><dt>Type</dt><dd>{txForm.type || '—'}</dd></div>
                    <div><dt>Amount</dt><dd className={txForm.type === 'Expense' ? 'finance-amount is-negative' : 'finance-amount is-positive'}>{txForm.amount ? `${amountPrefix(txForm.type)}${formatMoney(txForm.amount, txForm.currency)}` : '—'}</dd></div>
                    <div><dt>Account</dt><dd>{accountName(txForm.accountId)}</dd></div>
                    <div><dt>Status</dt><dd><span className={`crm-badge crm-badge--${statusTone(txForm.status)}`}>{txForm.status}</span></dd></div>
                  </dl>

                  {txForm.type === 'Income' && (
                    <div className="finance-preview-allocation">
                      <div className="finance-preview-allocation__heading">
                        <span>Fund allocation</span>
                        {selectedPolicy ? <small>{selectedPolicy.name}</small> : null}
                      </div>
                      {allocationPreview.length > 0 ? (
                        <div className="finance-preview-allocation__list">
                          {allocationPreview.map((share) => (
                            <div key={share.fundName} className="finance-preview-allocation__row">
                              <span>{share.fundName}</span>
                              <span className="crm-muted">{share.percent}%</span>
                              <strong>{formatMoney(share.amount, txForm.currency)}</strong>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="crm-muted" style={{ margin: 0 }}>{selectedPolicy ? 'Enter an amount to preview the fund split.' : 'Select an allocation policy before saving income.'}</p>
                      )}
                    </div>
                  )}

                  {txForm.type === 'Transfer' && txForm.fromFundId && txForm.toFundId && (
                    <p className="finance-preview-note"><ArrowRightLeft size={14} /> Moves {formatMoney(txForm.amount || 0, txForm.currency)} from <strong>{txForm.fromFundId}</strong> to <strong>{txForm.toFundId}</strong>. No income/expense is created.</p>
                  )}
                  {txForm.type === 'Expense' && txForm.fundId && (
                    <p className="finance-preview-note">This expense will reduce <strong>{txForm.fundId}</strong> and the selected account balance.</p>
                  )}
                  {(txForm.type === 'Adjustment' || txForm.type === 'Opening balance') && (
                    <p className="finance-preview-note">Use this for opening balances or explicit adjustments. Include a clear reference/note for audit.</p>
                  )}
                </div>
              </aside>
            </div>

            <div className="admin-dialog__actions finance-record-actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={() => setTxForm((c) => ({ ...EMPTY_TX, accountId: c.accountId, allocationPolicyId: c.allocationPolicyId, currency: c.currency, date: toDateInputValue(new Date()) }))}>Reset</button>
              <button type="submit" className="admin-button admin-button--primary" disabled={savingTx}>{savingTx ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />} {savingTx ? 'Saving…' : 'Record transaction'}</button>
            </div>
          </form>
        </section>
      )}

      {activeTab === 'import' && (
        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading">
            <div><p className="admin-kicker">WORKBOOK IMPORT</p><h2>Import cashbook (.xlsx / .csv)</h2></div>
            <span className="crm-muted">Preview and smart checks run before anything is saved. Duplicates are unchecked by default; select one only to force an import.</span>
          </div>

          <div className="finance-import-controls finance-workbook-controls">
            <input ref={workbookInputRef} id="finance-workbook-input" className="finance-file-input" type="file" accept=".xlsx,.xls,.csv" onChange={handleWorkbookFile} />
            <label htmlFor="finance-workbook-input" className="admin-button admin-button--quiet finance-file-label"><FileSpreadsheet size={16} /> Choose workbook</label>
            <label className="finance-filter"><span>Account</span><select value={workbookAccountId} onChange={(e) => setWorkbookAccountId(e.target.value)}><option value="">Select account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label className="finance-filter"><span>Income policy</span><select value={workbookPolicyId} onChange={(e) => setWorkbookPolicyId(e.target.value)}><option value="">Select policy</option>{policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="finance-filter"><span>Income fee fund</span><select value={workbookFeeFundId} onChange={(e) => setWorkbookFeeFundId(e.target.value)}><option value="">Not needed / select fund</option>{funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}</select></label>
            {workbookFile && <span className="crm-badge crm-badge--blue">{workbookFile.name}</span>}
            {workbusy && <span className="crm-muted"><Loader2 className="admin-spin" size={14} /> Parsing…</span>}
          </div>
          {workbookError && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={16} />{workbookError}</div>}

          {workbookAnalysis ? (
            <>
              <div className="finance-ledger-summary">
                <span>Rows: <strong>{workbookAnalysis.summary.total}</strong></span>
                <span>Ready: <strong className="finance-amount is-positive">{workbookAnalysis.summary.ready}</strong></span>
                <span>Warning: <strong>{workbookAnalysis.summary.warnings}</strong></span>
                <span>Duplicates: <strong>{workbookAnalysis.summary.duplicates}</strong></span>
                <span>Errors: <strong className="finance-amount is-negative">{workbookAnalysis.summary.errors}</strong></span>
                <span>Cash in: <strong>{formatMoney(workbookAnalysis.summary.cashIn)}</strong></span>
                <span>Cash out: <strong>{formatMoney(workbookAnalysis.summary.cashOut)}</strong></span>
                <span>Fees: <strong>{formatMoney(workbookAnalysis.summary.fees)}</strong></span>
              </div>

              <div className="admin-table-scroll">
                <table className="admin-table finance-table finance-import-table">
                  <thead><tr><th>Import</th><th>Row</th><th>Date</th><th>Ref</th><th>Description</th><th>Type</th><th>Amount</th><th>Fee</th><th>Fund / Transfer</th><th>Checks</th></tr></thead>
                  <tbody>
                    {workbookAnalysis.rows.map((row) => (
                      <tr key={row.rowId} className={row.action === 'import' ? '' : 'finance-row--skipped'}>
                        <td><input type="checkbox" checked={row.action === 'import'} disabled={row.status === 'error'} aria-label={`Import row ${row.sourceRowNumber}${row.duplicate ? ' (duplicate override)' : ''}`} onChange={(e) => toggleWorkbookRow(row.rowId, e.target.checked ? 'import' : 'skip')} /></td>
                        <td>{row.sourceRowNumber}</td>
                        <td>{row.date || <span className="crm-muted">{row.dateRaw || '—'}</span>}</td>
                        <td>{row.reference || <span className="crm-muted">TBC</span>}</td>
                        <td><div className="finance-ledger-details"><strong>{row.description || '—'}</strong><span className="crm-muted">Row {row.sourceRowNumber}</span></div></td>
                        <td><span className={`crm-badge crm-badge--${typeTone(row.type)}`}>{row.type}</span></td>
                        <td>{formatMoney(row.amount)}</td>
                        <td>{row.fee ? formatMoney(row.fee) : '—'}</td>
                        <td><span className="crm-muted">{row.type === 'Transfer' ? `${row.fromFundId || '—'} → ${row.toFundId || '—'}` : row.fundId || '—'}</span></td>
                        <td>
                          <div className="finance-check-list">
                            {row.issues.map((issue) => <span key={issue} className="finance-check finance-check--error"><AlertCircle size={12} />{issue}</span>)}
                            {row.warnings.map((warning) => <span key={warning} className="finance-check finance-check--warn"><AlertCircle size={12} />{warning}</span>)}
                            {row.duplicate && <span className="finance-check finance-check--warn"><AlertCircle size={12} />{row.duplicate.reason}</span>}
                            {row.issues.length === 0 && row.warnings.length === 0 && !row.duplicate && <span className="finance-check finance-check--ok"><Check size={12} />Checks passed</span>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="admin-dialog__actions finance-record-actions">
                <button type="button" className="admin-button admin-button--quiet" onClick={() => {
                  setWorkbookFile(null);
                  setWorkbookData(null);
                  setWorkbookAnalysis(null);
                  setWorkbookError('');
                  if (workbookInputRef.current) workbookInputRef.current.value = '';
                }}>Clear</button>
                <button type="button" className="admin-button admin-button--primary" onClick={commitWorkbookImport} disabled={importing || !workbookAccountId || !workbookAnalysis.rows.some((r) => r.action === 'import') || workbookAnalysis.rows.some((r) => r.action === 'import' && r.type === 'Income' && (!workbookPolicyId || ((r.fee || 0) > 0 && !workbookFeeFundId)))}>
                  {importing ? <Loader2 className="admin-spin" size={16} /> : <Upload size={16} />} {importing ? 'Importing…' : `Import ${workbookAnalysis.rows.filter((r) => r.action === 'import').length} row(s)`}
                </button>
              </div>
            </>
          ) : (
            <div className="admin-empty admin-empty--compact"><FileSpreadsheet size={24} /><strong>Choose a workbook to preview</strong><span>Supports the cashbook layout with Date, Ref, Description, Cash In/Out, Fee, fund deltas, and balances. .xlsx is recommended; .csv also works.</span></div>
          )}
        </section>
      )}

      {activeTab === 'setup' && (
        <div className="crm-detail-grid">
          <section className="admin-card">
            <div className="admin-card__heading"><div><p className="admin-kicker">ACCOUNTS</p><h2>Add account</h2></div></div>
            <form className="admin-editor-form crm-form" onSubmit={submitAccount}>
              <label className="admin-field"><span>Account name <i>*</i></span><input value={accountForm.name} onChange={(e) => setAccountForm((c) => ({ ...c, name: e.target.value }))} placeholder="e.g. National Bank MWK" /></label>
              <div className="admin-field-row">
                <label className="admin-field"><span>Type</span><select value={accountForm.type} onChange={(e) => setAccountForm((c) => ({ ...c, type: e.target.value }))}>{FINANCE_ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
                <label className="admin-field"><span>Currency</span><input value={accountForm.currency} onChange={(e) => setAccountForm((c) => ({ ...c, currency: e.target.value }))} /></label>
              </div>
              <div className="admin-field-row">
                <label className="admin-field"><span>Opening balance</span><input type="number" step="0.01" value={accountForm.openingBalance} onChange={(e) => setAccountForm((c) => ({ ...c, openingBalance: e.target.value }))} placeholder="0.00" /></label>
                <label className="admin-field"><span>Opening date</span><input type="date" value={accountForm.openingDate} onChange={(e) => setAccountForm((c) => ({ ...c, openingDate: e.target.value }))} /></label>
              </div>
              <label className="admin-field"><span>Notes <small>(optional)</small></span><input value={accountForm.notes} onChange={(e) => setAccountForm((c) => ({ ...c, notes: e.target.value }))} placeholder="Bank/card/mobile money details" /></label>
              <div className="admin-dialog__actions"><button type="submit" className="admin-button admin-button--primary" disabled={savingAccount}>{savingAccount ? <Loader2 className="admin-spin" size={16} /> : <Plus size={16} />} {savingAccount ? 'Saving…' : 'Save account'}</button></div>
            </form>

            <div className="finance-setup-list">
              <div className="finance-setup-list__heading"><span>Saved accounts</span><span className="admin-count">{accounts.length}</span></div>
              {accounts.length === 0 ? <p className="crm-muted" style={{ margin: 0 }}>No accounts saved yet.</p> : accounts.map((account) => (
                <div key={account.id} className="finance-setup-list__item">
                  <div><strong>{account.name}</strong><div className="crm-muted">{account.type} · {account.currency || DEFAULT_BASE_CURRENCY}</div></div>
                  <span className="crm-muted">Opening {formatMoney(account.openingBalance || 0, account.currency)}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="admin-card">
            <div className="admin-card__heading"><div><p className="admin-kicker">ALLOCATIONS</p><h2>Allocation policy</h2></div></div>
            <form className="admin-editor-form crm-form" onSubmit={submitPolicy}>
              <label className="admin-field"><span>Policy name</span><input value={policyForm.name} onChange={(e) => setPolicyForm((c) => ({ ...c, name: e.target.value }))} /></label>
              <div className="admin-field-row">
                <label className="admin-field"><span>Effective date</span><input type="date" value={policyForm.effectiveDate} onChange={(e) => setPolicyForm((c) => ({ ...c, effectiveDate: e.target.value }))} /></label>
                <label className="admin-field"><span>Base currency</span><input value={policyForm.baseCurrency} onChange={(e) => setPolicyForm((c) => ({ ...c, baseCurrency: e.target.value }))} /></label>
              </div>
              <label className="admin-field"><span>Allocations <small>(Name:percent, comma separated)</small></span><input value={policyText} onChange={(e) => setPolicyText(e.target.value)} placeholder="Savings:10, Sustainability:20, Upkeep:70" /></label>
              <div className="finance-policy-preview">
                {parseAllocationsText(policyText).map((row) => (
                  <span key={`${row.name}-${row.percent}`} className="finance-policy-chip">{row.name} <strong>{row.percent}%</strong></span>
                ))}
              </div>
              <p className="crm-muted" style={{ margin: 0 }}>Allocations must total 100%. New policy versions apply to future transactions only.</p>
              <div className="admin-dialog__actions"><button type="submit" className="admin-button admin-button--primary" disabled={savingPolicy}>{savingPolicy ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />} {savingPolicy ? 'Saving…' : 'Save policy'}</button></div>
            </form>

            <div className="finance-setup-list">
              <div className="finance-setup-list__heading"><span>Saved policies</span><span className="admin-count">{policies.length}</span></div>
              {policies.length === 0 ? <p className="crm-muted" style={{ margin: 0 }}>No allocation policies saved yet.</p> : policies.slice(0, 5).map((policy, index) => (
                <div key={policy.id} className="finance-setup-list__item finance-setup-list__item--stack">
                  <div className="finance-setup-list__item-top">
                    <div><strong>{policy.name}</strong><div className="crm-muted">{formatDate(policy.effectiveDate) || 'No effective date'} · {policy.baseCurrency || DEFAULT_BASE_CURRENCY}</div></div>
                    {index === 0 ? <span className="crm-badge crm-badge--green">Latest</span> : null}
                  </div>
                  <div className="finance-policy-preview">{(policy.allocations || []).map((row) => <span key={`${policy.id}-${row.name}`} className="finance-policy-chip">{row.name} <strong>{row.percent}%</strong></span>)}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="admin-card crm-detail-full">
            <div className="admin-card__heading"><div><p className="admin-kicker">REFERENCE DATA</p><h2>Funds and categories</h2></div><button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={handleEnsureDefaults}><RefreshCw size={14} /> Seed defaults</button></div>
            <div className="finance-reference-grid">
              <div>
                <div className="finance-setup-list__heading"><span>Funds</span><span className="admin-count">{funds.length}</span></div>
                <div className="finance-reference-list">
                  {funds.length === 0 ? <p className="crm-muted" style={{ margin: 0 }}>No funds yet. Seed defaults to create Savings, Sustainability, and Upkeep.</p> : funds.map((fund) => (
                    <div key={fund.id} className="finance-reference-item"><strong>{fund.name}</strong><span className="crm-muted">{fund.allocationPercent != null ? `${fund.allocationPercent}% default` : 'Fund'}</span></div>
                  ))}
                </div>
              </div>
              <div>
                <div className="finance-setup-list__heading"><span>Categories</span><span className="admin-count">{categories.length}</span></div>
                <div className="finance-reference-list finance-reference-list--columns">
                  {categories.length === 0 ? <p className="crm-muted" style={{ margin: 0 }}>No categories yet. Seed defaults to create common income/expense categories.</p> : categories.map((category) => (
                    <div key={category.id} className="finance-reference-item"><strong>{category.name}</strong><span className={`crm-badge crm-badge--${category.type === 'Income' ? 'green' : 'slate'}`}>{category.type}</span></div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {selectedTx && (
        <FinanceTransactionDetail
          key={selectedTx.id}
          transaction={selectedTx}
          entries={selectedTxEntries}
          accounts={accounts}
          categories={categories}
          funds={funds}
          policies={policies}
          onClose={() => setSelectedTx(null)}
          onPost={handlePostDraft}
          onReconcile={handleReconcile}
          onVoid={handleVoid}
          onCorrect={handleCorrect}
        />
      )}
    </div>
  );
}
