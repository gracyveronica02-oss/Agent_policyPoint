import React, { useState } from 'react';
import { aiTrustAdapter } from '../services/aiTrustServiceAdapter.js';

const EMPTY_FIELDS = {
  insuredName: '',
  dob: '',
  nomineeName: '',
  nomineeRelationship: '',
  policyNumber: '',
  sumAssured: '',
  premium: '',
  paymentFrequency: '',
  policyStartDate: '',
};

const FIELD_LABELS = [
  ['insuredName', 'Insured name'],
  ['dob', 'Date of birth'],
  ['nomineeName', 'Nominee name'],
  ['nomineeRelationship', 'Nominee relationship'],
  ['policyNumber', 'Fictional policy number'],
  ['sumAssured', 'Sum assured'],
  ['premium', 'Premium'],
  ['paymentFrequency', 'Payment frequency'],
  ['policyStartDate', 'Policy start date'],
];

export default function ClaimsTrustChecker({ service = aiTrustAdapter }) {
  const [fields, setFields] = useState(EMPTY_FIELDS);
  const [file, setFile] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);

  async function verify(event) {
    event.preventDefault();
    setError('');
    setReport(null);
    if (!file) {
      setError('Choose a fictional sample policy document to check.');
      return;
    }
    setBusy(true);
    try {
      const result = await service.runClaimsTrustCheck({
        fields,
        file,
        onProgress: (status) => setProgress(status),
      });
      setReport(result);
    } catch (requestError) {
      setError(requestError.message || 'The local document check could not complete.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  return (
    <section className="pp-claims" aria-label="Claims Trust Test">
      <header className="pp-panel-header">
        <div>
          <span className="pp-eyebrow">LOCAL DOCUMENT CHECK · NO CLAIM DECISION</span>
          <h2>Claims Trust Test</h2>
          <p>Compare sample policy details with text found in a fictional document.</p>
        </div>
      </header>
      <div className="pp-warning" role="note">
        Use fictional sample documents only. Never select a real policy, Aadhaar, PAN, or other personal document.
        OCR runs in this browser; selected files and transcripts are not uploaded or saved.
      </div>

      <form onSubmit={verify} className="pp-claims-form">
        <div className="pp-field-grid">
          {FIELD_LABELS.map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="text"
                value={fields[key]}
                onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))}
              />
            </label>
          ))}
        </div>
        <label className="pp-file-input">
          Fictional sample document (PDF, PNG, or JPEG)
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
        {file && <p className="pp-status">Selected locally: {file.name}</p>}
        <button type="submit" disabled={busy || !file}>
          {busy ? 'Checking locally…' : 'Run consistency check'}
        </button>
      </form>

      {progress && <p className="pp-status" role="status">{progress}</p>}
      {error && <p className="pp-error" role="alert">{error}</p>}
      {report && (
        <div className="pp-report">
          <h3>Consistency report</h3>
          <p className="pp-warning">{report.disclaimer}</p>
          {report.ocrWarning && <p className="pp-notice" role="status">{report.ocrWarning}</p>}
          <div className="pp-report-summary">
            <span>MATCH: {report.matchingFields?.length ?? report.fields.filter((row) => row.status === 'MATCH').length}</span>
            <span>MISMATCH: {report.mismatchingFields?.length ?? report.fields.filter((row) => row.status === 'MISMATCH').length}</span>
            <span>NOT FOUND: {report.missingFields?.length ?? report.fields.filter((row) => row.status === 'NOT FOUND').length}</span>
            <span>NEEDS MANUAL REVIEW: {report.manualReviewFields?.length ?? report.fields.filter((row) => row.status === 'NEEDS MANUAL REVIEW').length}</span>
          </div>
          <div className="pp-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Field</th><th>Entered</th><th>Document text</th><th>Status</th><th>Page</th><th>Next action</th>
                </tr>
              </thead>
              <tbody>
                {report.fields.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.field}</th>
                    <td>{row.enteredValue || '—'}</td>
                    <td>{row.extractedValue || 'Not found'}</td>
                    <td>
                      <span className={`pp-result pp-result-${String(row.status).toLowerCase().replace(/\s+/g, '-')}`}>
                        {row.status}
                      </span>
                    </td>
                    <td>{row.page ?? '—'}</td>
                    <td>{row.nextAction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
