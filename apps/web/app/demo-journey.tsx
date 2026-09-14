'use client';
import { useEffect, useState } from 'react';

export function DemoJourney({
  c,
  actor,
  refresh,
}: {
  c: any;
  actor: any;
  refresh: () => Promise<unknown>;
}) {
  const [state, setState] = useState<any>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function call(path: string, body?: any) {
    const r = await fetch(`/api/v1/icv-cases/${c.id}/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers:
        body instanceof FormData ? {} : { 'Content-Type': 'application/json' },
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || data.detail || 'Request failed');
    return data;
  }
  async function load() {
    setState(await call('demo'));
  }
  useEffect(() => {
    setState(null);
    setError('');
    void load().catch((e) => setError(e.message));
  }, [c.id, c.version, actor.id]);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="panel workflow-panel"
      aria-label="Demo ICV journey"
      aria-busy={busy}
    >
      <span className="status">WORKBOOK SIMULATION</span>
      <h2>Demo ICV estimate &amp; certificate</h2>
      <p>
        September 2025 MoIAT workbook translation. Uses approved evidence
        values. No government connection, official submission or valid
        certificate is created.
      </p>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      <div className="workflow-actions">
        {['OWNER', 'PREPARER', 'REVIEWER', 'CB_ADMIN', 'CB_REVIEWER'].includes(
          actor.role,
        ) && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => void run(() => call('demo-estimate', {}))}
          >
            Calculate demo estimate
          </button>
        )}
        {actor.kind === 'CB' && (
          <button
            className="btn secondary"
            disabled={busy}
            onClick={() => void run(() => call('demo-submit', {}))}
          >
            Submit simulated CB assessment
          </button>
        )}
        <a
          className="btn secondary"
          target="_blank"
          rel="noreferrer"
          href="https://moiat.gov.ae/-/media/site/moiat/programs/icv-formula/icv-template-sep-2025-v1.ashx"
        >
          Source workbook
        </a>
      </div>
      {state?.estimate && (
        <div className="workflow-result">
          <h3>{state.estimate.score}% · DEMO ESTIMATE</h3>
          {state.stale && (
            <p role="alert">
              Evidence changed. Recalculate before relying on this
              demonstration.
            </p>
          )}
          <p>
            Unreviewed formula translation — not an official certification
            score.
          </p>
          <table>
            <thead>
              <tr>
                <th>Component</th>
                <th>Points</th>
                <th>Workbook source</th>
              </tr>
            </thead>
            <tbody>
              {state.estimate.components.map((v: any) => (
                <tr key={v.id || v.name}>
                  <td>{v.name}</td>
                  <td>{v.value}</td>
                  <td>
                    <a href={v.source} target="_blank" rel="noreferrer">
                      {decodeURIComponent(v.source.split('#')[1] || 'Workbook')}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <details>
            <summary>Calculation inputs and provenance</summary>
            <p>
              Cost = 50 × min(1, (weighted cost + Emirati cost + 0.60 × expat
              cost) / (base cost + Emirati cost + expat cost)). Other components
              follow the linked workbook cells.
            </p>
            <pre className="data-preview">
              {JSON.stringify(state.estimate, null, 2)}
            </pre>
          </details>
        </div>
      )}
      {state?.submission && (
        <div className="workflow-result">
          <h3>Simulated CB result: {state.submission.score}%</h3>
          <p>{state.submission.reference} · No external request was sent.</p>
        </div>
      )}
      {actor.kind === 'CB' && state?.submission && (
        <label>
          Upload sample certificate (PDF)
          <input
            type="file"
            accept="application/pdf"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void run(async () => {
                const form = new FormData();
                form.set('requirementKey', 'sample_certificate');
                form.set('file', file);
                const d = await call('documents', form);
                for (let attempt = 0; attempt < 90; attempt++) {
                  const r = await fetch(`/api/v1/icv-cases/${c.id}`);
                  if (!r.ok)
                    throw new Error('Unable to check certificate scanning');
                  const current = await r.json();
                  const doc = current.documents.find((v: any) => v.id === d.id);
                  if (
                    ['QUARANTINED', 'PROCESSING_FAILED'].includes(doc?.status)
                  )
                    throw new Error('Certificate scan failed');
                  if (
                    ['UPLOADED', 'VALID', 'NEEDS_HUMAN_REVIEW'].includes(
                      doc?.status,
                    )
                  )
                    return call('demo-certificate', { documentId: d.id });
                  await new Promise((resolve) => setTimeout(resolve, 1000));
                }
                throw new Error(
                  'Scan still running. Check evidence status before retrying.',
                );
              });
            }}
          />
        </label>
      )}
      {state?.certificate && (
        <div className="workflow-result">
          <h3>Sample certificate uploaded</h3>
          <p>{state.certificate.label}</p>
          <p>
            {state.certificate.number} · {state.certificate.score}% ·{' '}
            {state.certificate.uploadedBy}
          </p>
          <a
            className="btn secondary"
            href={`/api/v1/documents/${state.certificate.documentId}/download`}
          >
            Download sample certificate
          </a>
        </div>
      )}
    </section>
  );
}
