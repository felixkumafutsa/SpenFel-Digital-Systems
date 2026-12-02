import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, Download, FileUp, Loader2, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { auth } from '../../firebase';
import { importLeads } from './crmService';
import { DEFAULT_CURRENCY, IMPORT_TARGET_FIELDS, LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES } from './crmConstants';
import { findPotentialDuplicates, normalizeEmail, normalizePhone, normalizeText, validateLead } from './crmUtils';

const HEADER_ALIASES = {
  organisationname: 'organisationName',
  leadname: 'organisationName',
  name: 'organisationName',
  organization: 'organisationName',
  company: 'organisationName',
  product: 'productService',
  productorservice: 'productService',
  service: 'productService',
  email: 'email',
  whatsapp: 'whatsapp',
  whatsappphone: 'whatsapp',
  status: 'status',
  nextsteps: 'nextAction',
  nextaction: 'nextAction',
  contactperson: 'contactPerson',
  contact: 'contactPerson',
  phone: 'phone',
  phonenumber: 'phone',
  contactposition: 'contactPosition',
  position: 'contactPosition',
  industry: 'industry',
  website: 'website',
  leadsource: 'leadSource',
  source: 'leadSource',
  priority: 'priority',
  nextfollowupdate: 'nextFollowUpDate',
  followupdate: 'nextFollowUpDate',
  generalnotes: 'generalNotes',
  notes: 'generalNotes',
  opportunitydescription: 'opportunityDescription',
  description: 'opportunityDescription',
  estimatedvalue: 'estimatedValue',
  value: 'estimatedValue',
  currency: 'currency',
  lossreason: 'lossReason',
};

function normalizeHeader(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function guessMapping(headers) {
  const mapping = {};
  headers.forEach((header) => {
    const key = HEADER_ALIASES[normalizeHeader(header)];
    if (key && !Object.values(mapping).includes(key)) mapping[header] = key;
  });
  return mapping;
}

function parseWorkbook(fileBuffer) {
  const workbook = XLSX.read(fileBuffer, { type: 'array', cellDates: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
  if (rows.length === 0) return { headers: [], rows: [] };
  const headers = rows[0].map((h) => normalizeText(h)).filter((h, idx, arr) => h !== '' || arr.some((x, i) => i > idx && x !== ''));
  const dataRows = rows.slice(1).filter((row) => row.some((cell) => normalizeText(cell) !== ''));
  return { headers: rows[0].map((h, i) => normalizeText(h) || `Column ${i + 1}`), rows: dataRows };
}

function buildRecord(row, headers, mapping) {
  const record = {
    organisationName: '', industry: '', website: '', contactPerson: '', contactPosition: '', email: '', phone: '', whatsapp: '',
    productService: '', opportunityDescription: '', estimatedValue: '', currency: DEFAULT_CURRENCY, leadSource: '', status: 'New',
    priority: 'Medium', nextAction: '', nextFollowUpDate: '', generalNotes: '', lossReason: '',
  };
  headers.forEach((header, index) => {
    const target = mapping[header];
    if (!target) return;
    const value = normalizeText(row[index]);
    if (value !== '') record[target] = value;
  });
  record.email = normalizeEmail(record.email);
  record.phone = normalizePhone(record.phone);
  record.whatsapp = normalizePhone(record.whatsapp);
  if (!LEAD_STATUSES.includes(record.status)) {
    // try case-insensitive match
    const matched = LEAD_STATUSES.find((s) => s.toLowerCase() === normalizeText(record.status).toLowerCase());
    record.status = matched || 'New';
  }
  if (!LEAD_PRIORITIES.includes(record.priority)) record.priority = 'Medium';
  if (record.leadSource && !LEAD_SOURCES.includes(record.leadSource)) {
    const matched = LEAD_SOURCES.find((s) => s.toLowerCase() === normalizeText(record.leadSource).toLowerCase());
    record.leadSource = matched || 'Other';
  }
  if (record.nextFollowUpDate && /^\d+(\.\d+)?$/.test(record.nextFollowUpDate)) {
    // Excel serial? unlikely with raw:false but handle
  }
  return record;
}

function downloadTemplate() {
  const headers = ['Lead Name', 'Product', 'Email', 'Whatsapp', 'Status', 'Next Steps'];
  const sample = ['Example Organisation', 'Website development', 'contact@example.com', '+265...', 'New', 'Call to introduce services'];
  const csv = [headers, sample].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'spenfel-crm-import-template.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function LeadImport({ existingLeads = [], onClose, onImported }) {
  const [step, setStep] = useState('upload');
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [mapping, setMapping] = useState({});
  const [records, setRecords] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [selected, setSelected] = useState({});
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const previewRecords = useMemo(() => {
    if (!headers.length) return [];
    return rows.slice(0, 25).map((row, index) => ({ index, record: buildRecord(row, headers, mapping), row }));
  }, [rows, headers, mapping]);

  const handleFile = async (file) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.csv')) {
      setError('Please upload a .xlsx or .csv file.');
      return;
    }
    setError('');
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseWorkbook(buffer);
      if (parsed.headers.length === 0) {
        setError('The file appears to be empty.');
        return;
      }
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setMapping(guessMapping(parsed.headers));
      setStep('map');
    } catch (err) {
      console.error('Failed to parse file:', err);
      setError('Could not read the file. Please check that it is a valid .xlsx or .csv file.');
    }
  };

  const prepareImport = () => {
    const mappedTargets = Object.values(mapping).filter(Boolean);
    if (!mappedTargets.includes('organisationName')) {
      setError('Map a column to "Organisation name" before continuing. Organisation name is required.');
      return;
    }
    const built = rows.map((row, rowIndex) => {
      const record = buildRecord(row, headers, mapping);
      const errors = validateLead(record);
      return { rowIndex: rowIndex + 2, record, errors };
    });

    const valid = [];
    const failed = [];
    const duplicateFlags = [];
    built.forEach((item) => {
      if (!normalizeText(item.record.organisationName)) {
        failed.push({ ...item, reason: 'Missing organisation name.' });
        return;
      }
      if (Object.keys(item.errors).length > 0) {
        failed.push({ ...item, reason: Object.values(item.errors)[0] });
        return;
      }
      const existingDupes = findPotentialDuplicates(item.record, existingLeads);
      const batchDupes = valid.filter((v) => findPotentialDuplicates(item.record, [v.record]).length > 0);
      const isDuplicate = existingDupes.length > 0 || batchDupes.length > 0;
      const entry = { ...item, isDuplicate, existingDupes, batchDupes };
      valid.push(entry);
      if (isDuplicate) duplicateFlags.push(entry);
    });

    const selection = {};
    valid.forEach((item) => { selection[item.rowIndex] = !item.isDuplicate; });
    // If no duplicates, still let all valid be selected
    valid.forEach((item) => { if (!item.isDuplicate) selection[item.rowIndex] = true; });

    setRecords(valid);
    setDuplicates(duplicateFlags);
    setSelected(selection);
    setResult({ preFailed: failed });
    setError('');
    setStep('review');
  };

  const toggleSelected = (rowIndex) => {
    setSelected((current) => ({ ...current, [rowIndex]: !current[rowIndex] }));
  };

  const confirmImport = async () => {
    const toImport = records.filter((item) => selected[item.rowIndex]).map((item) => item.record);
    const skippedDuplicates = records.filter((item) => item.isDuplicate && !selected[item.rowIndex]).length;
    const skippedManual = records.filter((item) => !item.isDuplicate && !selected[item.rowIndex]).length;
    if (toImport.length === 0) {
      setError('No records selected for import.');
      return;
    }
    setImporting(true);
    setError('');
    try {
      const importResult = await importLeads(toImport, auth.currentUser?.uid || null);
      const finalResult = {
        imported: importResult.imported,
        skipped: skippedDuplicates + skippedManual + (result?.preFailed?.length || 0),
        failed: importResult.failed + (result?.preFailed?.length || 0),
        duplicateSkipped: skippedDuplicates,
        manualSkipped: skippedManual,
        preFailed: result?.preFailed || [],
        errors: importResult.errors || [],
      };
      setResult(finalResult);
      setStep('done');
      onImported?.(`${finalResult.imported} lead(s) imported, ${finalResult.skipped} skipped, ${finalResult.failed} failed.`);
    } catch (err) {
      console.error('Import failed:', err);
      setError('Import failed before completion. No silent overwrites were performed. Please review the results and retry.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !importing) onClose(); }}>
      <section className="admin-dialog admin-dialog--wide crm-dialog" role="dialog" aria-modal="true" aria-labelledby="crm-import-title">
        <div className="admin-dialog__heading">
          <div><p className="admin-kicker">LEAD IMPORT</p><h2 id="crm-import-title">Import leads</h2></div>
          <button type="button" className="admin-icon-button" aria-label="Close import" onClick={onClose} disabled={importing}><X size={19} /></button>
        </div>

        {error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{error}</div>}

        {step === 'upload' && (
          <div className="crm-import-step">
            <p>Upload an <code>.xlsx</code> or <code>.csv</code> file. The current register columns are supported: Lead Name, Product, Email, Whatsapp, Status, Next Steps.</p>
            <div className="crm-import-actions">
              <label className="admin-button admin-button--primary crm-file-input">
                <FileUp size={16} /> Choose file
                <input type="file" accept=".xlsx,.csv" onChange={(e) => handleFile(e.target.files?.[0])} />
              </label>
              <button type="button" className="admin-button admin-button--quiet" onClick={downloadTemplate}><Download size={16} /> Download template</button>
            </div>
          </div>
        )}

        {step === 'map' && (
          <div className="crm-import-step">
            <p><strong>{fileName}</strong> — {rows.length} data row(s) found. Map spreadsheet columns to CRM fields.</p>
            <div className="crm-mapping-grid">
              {headers.map((header) => (
                <label key={header} className="admin-field">
                  <span>{header}</span>
                  <select value={mapping[header] || ''} onChange={(e) => setMapping((current) => ({ ...current, [header]: e.target.value }))}>
                    <option value="">Do not import</option>
                    {IMPORT_TARGET_FIELDS.map((field) => <option key={field.key} value={field.key}>{field.label}{field.required ? ' *' : ''}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="admin-table-wrap crm-preview-wrap">
              <table className="admin-table"><thead><tr><th>#</th><th>Organisation</th><th>Product</th><th>Email</th><th>WhatsApp</th><th>Status</th><th>Next steps</th></tr></thead>
                <tbody>{previewRecords.map(({ index, record }) => <tr key={index}><td>{index + 2}</td><td>{record.organisationName || '—'}</td><td>{record.productService || '—'}</td><td>{record.email || '—'}</td><td>{record.whatsapp || '—'}</td><td>{record.status || '—'}</td><td>{record.nextAction || '—'}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="admin-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={() => setStep('upload')}>Back</button>
              <button type="button" className="admin-button admin-button--primary" onClick={prepareImport}>Review import</button>
            </div>
          </div>
        )}

        {step === 'review' && (
          <div className="crm-import-step">
            <p>Review records before importing. Duplicates are unselected by default; you can select them if you want to import anyway.</p>
            <div className="crm-import-summary">
              <span className="crm-badge crm-badge--green">Ready: {records.filter((r) => !r.isDuplicate).length}</span>
              <span className="crm-badge crm-badge--amber">Duplicates: {duplicates.length}</span>
              <span className="crm-badge crm-badge--red">Invalid: {result?.preFailed?.length || 0}</span>
            </div>
            {duplicates.length > 0 && (
              <div className="crm-duplicate-warning">
                <strong>Potential duplicates</strong>
                <ul>{duplicates.map((item) => (
                  <li key={item.rowIndex}>
                    <label className="admin-checkbox-field">
                      <input type="checkbox" checked={Boolean(selected[item.rowIndex])} onChange={() => toggleSelected(item.rowIndex)} />
                      <span><strong>Row {item.rowIndex}: {item.record.organisationName}</strong><small>{item.existingDupes.length > 0 ? `Matches existing: ${item.existingDupes.map((d) => d.organisationName).join(', ')}` : 'Matches another row in this import'}</small></span>
                    </label>
                  </li>
                ))}</ul>
              </div>
            )}
            {result?.preFailed?.length > 0 && (
              <div className="crm-import-failures">
                <strong>Rows that will be skipped</strong>
                <ul>{result.preFailed.map((item) => <li key={item.rowIndex}>Row {item.rowIndex}: {item.record.organisationName || 'Missing organisation'} — {item.reason}</li>)}</ul>
              </div>
            )}
            <div className="admin-table-wrap crm-preview-wrap">
              <table className="admin-table"><thead><tr><th>Import</th><th>Row</th><th>Organisation</th><th>Status</th><th>Duplicate</th></tr></thead>
                <tbody>{records.map((item) => (
                  <tr key={item.rowIndex}>
                    <td><input type="checkbox" checked={Boolean(selected[item.rowIndex])} onChange={() => toggleSelected(item.rowIndex)} aria-label={`Import row ${item.rowIndex}`} /></td>
                    <td>{item.rowIndex}</td><td>{item.record.organisationName}</td><td>{item.record.status}</td><td>{item.isDuplicate ? 'Yes' : 'No'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="admin-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={() => setStep('map')} disabled={importing}>Back</button>
              <button type="button" className="admin-button admin-button--primary" onClick={confirmImport} disabled={importing}>{importing ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}{importing ? 'Importing…' : `Import ${records.filter((r) => selected[r.rowIndex]).length} record(s)`}</button>
            </div>
          </div>
        )}

        {step === 'done' && result && (
          <div className="crm-import-step">
            <div className="crm-import-summary">
              <span className="crm-badge crm-badge--green">Imported: {result.imported}</span>
              <span className="crm-badge crm-badge--amber">Skipped: {result.skipped}</span>
              <span className="crm-badge crm-badge--red">Failed: {result.failed}</span>
            </div>
            <p>Import complete. Existing leads were not overwritten.</p>
            {(result.errors?.length > 0 || result.preFailed?.length > 0) && (
              <div className="crm-import-failures">
                <strong>Issues</strong>
                <ul>
                  {result.preFailed?.map((item) => <li key={`pre-${item.rowIndex}`}>Row {item.rowIndex}: {item.record.organisationName || 'Missing organisation'} — {item.reason}</li>)}
                  {result.errors?.map((item, idx) => <li key={`err-${idx}`}>{item.organisationName}: {item.message}</li>)}
                </ul>
              </div>
            )}
            <div className="admin-dialog__actions"><button type="button" className="admin-button admin-button--primary" onClick={onClose}>Done</button></div>
          </div>
        )}
      </section>
    </div>
  );
}
