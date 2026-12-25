import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Download, FileUp, Loader2, X } from 'lucide-react';
import { auth } from '../../firebase';
import { findDuplicateKeyMatches, importLeads } from './crmService';
import { IMPORT_TARGET_FIELDS } from './crmConstants';
import {
  applyMappingSelection,
  assessImportRows,
  guessMapping,
  parseWorkbook,
  summarizeImportResult,
} from './crmImportUtils';
import { useCrmDialog } from './CrmUi';

function downloadTemplate() {
  const headers = ['Lead Name', 'Product', 'Email', 'Whatsapp', 'Status', 'Next Steps', 'Next Follow-up Date'];
  const sample = ['Example Organisation', 'Website development', 'contact@example.com', '+265...', 'New', 'Call to introduce services', '2026-01-15'];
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

export default function LeadImport({ onClose, onImported }) {
  const fileInputRef = useRef(null);
  const [step, setStep] = useState('upload');
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState([]);
  const [rows, setRows] = useState([]);
  const [headerRowNumber, setHeaderRowNumber] = useState(1);
  const [sheetName, setSheetName] = useState('');
  const [mapping, setMapping] = useState({});
  const [records, setRecords] = useState([]);
  const [invalidEntries, setInvalidEntries] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [selected, setSelected] = useState({});
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const previewRecords = useMemo(() => {
    if (!headers.length) return [];
    const preview = assessImportRows({ rows: rows.slice(0, 25), headers, mapping, headerRowNumber });
    return preview.validEntries.concat(preview.invalidEntries).sort((a, b) => a.rowIndex - b.rowIndex).map((entry) => entry);
  }, [rows, headers, mapping, headerRowNumber]);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const name = file.name.toLowerCase();
    setError('');
    try {
      if (!name.endsWith('.xlsx') && !name.endsWith('.csv')) {
        setError('Please upload a .xlsx or .csv file.');
        return;
      }
      const buffer = await file.arrayBuffer();
      const parsed = parseWorkbook(buffer);
      if (parsed.headers.length === 0) {
        setError('The file appears to be empty.');
        return;
      }
      if (parsed.rows.length === 0) {
        setError(`Found the header row on row ${parsed.headerRowNumber || 1}, but no data rows underneath it.`);
        return;
      }
      setFileName(file.name);
      setSheetName(parsed.sheetName || '');
      setHeaderRowNumber(parsed.headerRowNumber || 1);
      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setMapping(guessMapping(parsed.headers));
      setStep('map');
    } catch (err) {
      console.error('Failed to parse file:', err);
      setError(`Could not read the file: ${err?.message || 'check that it is a valid .xlsx or .csv file.'}`);
    } finally {
      // Allow the same file to be selected again after a correction or retry.
      event.target.value = '';
    }
  };

  const prepareImport = async () => {
    const mappedTargets = Object.values(mapping).filter(Boolean);
    if (!mappedTargets.includes('organisationName')) {
      setError('Map a column to "Organisation name" before continuing. Organisation name is required.');
      return;
    }

    setChecking(true);
    setError('');
    try {
      const initial = assessImportRows({ rows, headers, mapping, headerRowNumber });
      const existingKeyMap = await findDuplicateKeyMatches(initial.validEntries.map((entry) => entry.record));
      const assessed = assessImportRows({ rows, headers, mapping, existingKeyMap, headerRowNumber });

      const selection = {};
      assessed.validEntries.forEach((entry) => { selection[entry.rowIndex] = !entry.isDuplicate; });

      setRecords(assessed.validEntries);
      setInvalidEntries(assessed.invalidEntries);
      setDuplicates(assessed.duplicateEntries);
      setSelected(selection);
      setResult(null);
      setStep('review');
    } catch (err) {
      console.error('Failed to prepare import:', err);
      setError('Could not check the file against existing leads. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const toggleSelected = (rowIndex) => {
    setSelected((current) => ({ ...current, [rowIndex]: !current[rowIndex] }));
  };

  const confirmImport = async () => {
    const toImport = records.filter((item) => selected[item.rowIndex]).map((item) => item.record);
    const duplicateSkipped = records.filter((item) => item.isDuplicate && !selected[item.rowIndex]).length;
    const manualSkipped = records.filter((item) => !item.isDuplicate && !selected[item.rowIndex]).length;
    const invalid = invalidEntries.length;
    const totalRows = rows.length;

    if (toImport.length === 0) {
      setError('No records selected for import.');
      return;
    }

    setImporting(true);
    setError('');
    try {
      const importResult = await importLeads(toImport, auth.currentUser?.uid || null);
      const summary = summarizeImportResult({
        totalRows,
        imported: importResult.imported,
        failed: importResult.failed,
        invalid,
        duplicateSkipped,
        manualSkipped,
      });
      const finalResult = {
        ...summary,
        duplicateSkipped,
        manualSkipped,
        invalid,
        preFailed: invalidEntries,
        errors: importResult.errors || [],
      };
      setResult(finalResult);
      setStep('done');
      onImported?.(`${finalResult.imported} lead(s) imported, ${finalResult.skipped} skipped, ${finalResult.failed} failed.`);
    } catch (err) {
      console.error('Import failed:', err);
      setError('Import failed before completion. No existing leads were overwritten. Please review the file and retry.');
    } finally {
      setImporting(false);
    }
  };

  const selectedCount = records.filter((item) => selected[item.rowIndex]).length;
  const dialogRef = useCrmDialog({ onClose, disabled: importing || checking });

  return (
    <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !importing && !checking) onClose(); }}>
      <section ref={dialogRef} className="admin-dialog admin-dialog--wide crm-dialog" role="dialog" aria-modal="true" aria-labelledby="crm-import-title">
        <div className="admin-dialog__heading">
          <div><p className="admin-kicker">LEAD IMPORT</p><h2 id="crm-import-title">Import leads</h2></div>
          <button type="button" className="admin-icon-button" aria-label="Close import" onClick={onClose} disabled={importing || checking}><X size={19} /></button>
        </div>

        {error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{error}</div>}

        {step === 'upload' && (
          <div className="crm-import-step">
            <p>Upload an <code>.xlsx</code> or <code>.csv</code> file. Excel date cells and serial dates are converted automatically.</p>
            <div className="crm-import-actions">
              <label
                className="admin-button admin-button--primary crm-file-input"
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
              >
                <FileUp size={16} /> Choose file
                <input ref={fileInputRef} type="file" accept=".xlsx,.csv" onChange={handleFile} />
              </label>
              <button type="button" className="admin-button admin-button--quiet" onClick={downloadTemplate}><Download size={16} /> Download template</button>
            </div>
          </div>
        )}

        {step === 'map' && (
          <div className="crm-import-step">
            <p>
              <strong>{fileName}</strong> — {rows.length} data row(s) found
              {sheetName ? ` on sheet “${sheetName}”` : ''}. Header detected on row {headerRowNumber}.
              Map spreadsheet columns to CRM fields.
            </p>
            <div className="crm-mapping-grid">
              {headers.map((header) => (
                <label key={header} className="admin-field">
                  <span>{header}</span>
                  <select value={mapping[header] || ''} onChange={(e) => setMapping((current) => applyMappingSelection(current, header, e.target.value))}>
                    <option value="">Do not import</option>
                    {IMPORT_TARGET_FIELDS.map((field) => <option key={field.key} value={field.key}>{field.label}{field.required ? ' *' : ''}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="admin-table-wrap crm-preview-wrap">
              <table className="admin-table"><thead><tr><th>#</th><th>Organisation</th><th>Product</th><th>Email</th><th>WhatsApp</th><th>Status</th><th>Follow-up</th></tr></thead>
                <tbody>{previewRecords.map(({ rowIndex, record }) => <tr key={rowIndex}><td>{rowIndex}</td><td>{record.organisationName || '—'}</td><td>{record.productService || '—'}</td><td>{record.email || '—'}</td><td>{record.whatsapp || '—'}</td><td>{record.status || '—'}</td><td>{record.nextFollowUpDate || '—'}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="admin-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={() => setStep('upload')} disabled={checking}>Back</button>
              <button type="button" className="admin-button admin-button--primary" onClick={prepareImport} disabled={checking}>
                {checking ? <Loader2 className="admin-spin" size={16} /> : null}
                {checking ? 'Checking duplicates…' : 'Review import'}
              </button>
            </div>
          </div>
        )}

        {step === 'review' && (
          <div className="crm-import-step">
            <p>Review records before importing. Duplicates are unselected by default; select them only if you intend to create another record. Existing leads are never overwritten.</p>
            <div className="crm-import-summary">
              <span className="crm-badge crm-badge--slate">Rows: {rows.length}</span>
              <span className="crm-badge crm-badge--green">Ready: {records.filter((r) => !r.isDuplicate).length}</span>
              <span className="crm-badge crm-badge--amber">Duplicates: {duplicates.length}</span>
              <span className="crm-badge crm-badge--red">Invalid: {invalidEntries.length}</span>
            </div>
            {duplicates.length > 0 && (
              <div className="crm-duplicate-warning">
                <strong>Potential duplicates</strong>
                <ul>{duplicates.map((item) => (
                  <li key={item.rowIndex}>
                    <label className="admin-checkbox-field">
                      <input type="checkbox" checked={Boolean(selected[item.rowIndex])} onChange={() => toggleSelected(item.rowIndex)} />
                      <span>
                        <strong>Row {item.rowIndex}: {item.record.organisationName}</strong>
                        <small>
                          {item.existingMatches.length > 0
                            ? `Matches existing: ${item.existingMatches.map((d) => d.organisationName).join(', ')}`
                            : 'Matches another row in this import'}
                          {item.batchMatches.length > 0 && item.existingMatches.length > 0 ? ` · Also row ${item.batchMatches.map((d) => d.rowIndex).join(', ')}` : ''}
                        </small>
                      </span>
                    </label>
                  </li>
                ))}</ul>
              </div>
            )}
            {invalidEntries.length > 0 && (
              <div className="crm-import-failures">
                <strong>Rows that will be skipped</strong>
                <ul>{invalidEntries.map((item) => <li key={item.rowIndex}>Row {item.rowIndex}: {item.record.organisationName || 'Missing organisation'} — {item.reason}</li>)}</ul>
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
              <button type="button" className="admin-button admin-button--primary" onClick={confirmImport} disabled={importing}>{importing ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}{importing ? 'Importing…' : `Import ${selectedCount} record(s)`}</button>
            </div>
          </div>
        )}

        {step === 'done' && result && (
          <div className="crm-import-step">
            <div className="crm-import-summary">
              <span className="crm-badge crm-badge--slate">Rows: {result.totalRows}</span>
              <span className="crm-badge crm-badge--green">Imported: {result.imported}</span>
              <span className="crm-badge crm-badge--amber">Skipped: {result.skipped}</span>
              <span className="crm-badge crm-badge--red">Failed: {result.failed}</span>
            </div>
            <p>
              Import complete. Existing leads were not overwritten.
              {!result.consistent && ' Some rows could not be accounted for; review the issues below.'}
            </p>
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
