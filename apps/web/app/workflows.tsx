'use client';
import { PaginatedList, PaginatedTable } from './collections';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { DemoJourney } from './demo-journey';
import { PublishedDirectory } from './published-directory';
import { CbAiReview } from './cb-ai-review';
type Props = {
  view: string;
  actor: any;
  current: any;
  locale: 'en' | 'ar';
  refresh: () => Promise<unknown>;
};
async function api(path: string, data?: unknown, method = 'POST') {
  const r = await fetch('/api/v1/' + path, {
    method: data === undefined ? 'GET' : method,
    headers:
      data instanceof FormData ? {} : { 'Content-Type': 'application/json' },
    body:
      data === undefined
        ? undefined
        : data instanceof FormData
          ? data
          : JSON.stringify(data),
  });
  const v = await r.json();
  if (!r.ok) throw new Error(v.detail || v.message || 'Request failed');
  return v;
}
export function Workflows({ view, actor, current: c, locale, refresh }: Props) {
  const loadVersion = useRef(0);
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const [invitationLink, setInvitationLink] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [data, setData] = useState<any>({}),
    [documentId, setDocumentId] = useState(''),
    [page, setPage] = useState(1),
    [kind, setKind] = useState('LEDGER'),
    [sheet, setSheet] = useState(''),
    [mapping, setMapping] = useState<Record<string, number>>({}),
    [compare, setCompare] = useState<any>(null),
    [highlight, setHighlight] = useState('');
  const document =
    c?.documents.find((d: any) => d.id === documentId) ||
    c?.documents.find((d: any) => d.extraction);
  const tables = document?.extraction?.tables || [],
    table = tables.find((t: any) => t.sheet === sheet) || tables[0];
  const owner = ['OWNER', 'CB_ADMIN'].includes(actor.role),
    reviewer = ['OWNER', 'REVIEWER'].includes(actor.role),
    writer = ['OWNER', 'PREPARER'].includes(actor.role);
  async function load() {
    const version = ++loadVersion.current;
    const endpoints =
      view === 'team'
        ? [
            'memberships',
            'workspaces',
            'tenants/current',
            ...(owner ? ['invitations'] : []),
          ]
        : view === 'notifications'
          ? ['notifications', 'notification-preferences']
          : view === 'resources'
            ? ['resources', 'directory']
            : view === 'imports'
              ? ['import-columns', 'mapping-templates']
              : view === 'controls'
                ? [
                    'memberships',
                    ...(actor.role === 'OWNER' ? ['deletion-requests'] : []),
                    ...(actor.role === 'OWNER' ? ['support-grants'] : []),
                    ...(c ? [`icv-cases/${c.id}/jobs`] : []),
                  ]
                : [];
    const entries = await Promise.all(
      endpoints.map(async (p) => [p, await api(p)]),
    );
    const next = Object.fromEntries(entries);
    if (version !== loadVersion.current) return;
    if (Array.isArray(next.notifications))
      next.notificationCursor =
        next.notifications.length === 50 ? next.notifications.at(-1)?.id : null;
    setData(next);
  }
  async function loadMore(path: 'notifications' | 'support-grants') {
    const version = loadVersion.current;
    const cursor =
      path === 'notifications'
        ? data.notificationCursor
        : data[path]?.nextCursor;
    if (!cursor) return;
    const next = await api(`${path}?cursor=${encodeURIComponent(cursor)}`);
    if (version !== loadVersion.current) return;
    setData((old: any) => {
      if (path === 'notifications') {
        if (old.notificationCursor !== cursor) return old;
        return {
          ...old,
          notifications: [...old.notifications, ...next],
          notificationCursor: next.length === 50 ? next.at(-1)?.id : null,
        };
      }
      if (old[path]?.nextCursor !== cursor) return old;
      return {
        ...old,
        [path]: { ...next, items: [...old[path].items, ...next.items] },
      };
    });
  }
  useEffect(() => {
    setError('');
    setNotice('');
    void load().catch((e) => setError(e.message));
    return () => {
      loadVersion.current += 1;
    };
  }, [view, actor.id, c?.id]);
  useEffect(() => {
    setDocumentId('');
    setSheet('');
    setMapping({});
    setPage(1);
    setCompare(null);
  }, [c?.id]);
  async function run(fn: () => Promise<unknown>, message?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      await refresh();
      await load();
      setNotice(message || tr('Changes saved.', 'تم حفظ التغييرات.'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const submit =
    (fn: (f: FormData) => Promise<unknown>) =>
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      void run(() => fn(new FormData(form)));
    };
  const button = (text: string, fn: () => Promise<unknown>) => (
    <button
      className="btn secondary"
      disabled={busy}
      onClick={() => void run(fn)}
    >
      {text}
    </button>
  );
  const reportLinks = c && (
    <div className="workflow-actions">
      <a
        className="btn secondary"
        href={`/api/v1/icv-cases/${c.id}/report?language=${locale}`}
      >
        {tr('Download report PDF', 'تنزيل التقرير PDF')}
      </a>
      <a className="btn secondary" href={`/api/v1/icv-cases/${c.id}/workbook`}>
        {tr('Download working paper', 'تنزيل أوراق العمل')}
      </a>
      <a className="btn secondary" href={`/api/v1/icv-cases/${c.id}/exports`}>
        {tr('Download evidence pack', 'تنزيل حزمة الأدلة')}
      </a>
    </div>
  );
  return (
    <div className="workflow-stack" aria-busy={busy}>
      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="alert success" role="status">
          {notice}
        </div>
      )}
      {actor.demo && c && ['approvals', 'certificates'].includes(view) && (
        <DemoJourney
          key={`${c.id}-${actor.id}`}
          c={c}
          actor={actor}
          refresh={refresh}
        />
      )}
      {['resources', 'collaboration'].includes(view) && (
        <PublishedDirectory locale={locale} />
      )}
      {c && actor.kind === 'CB' && ['controls', 'approvals'].includes(view) && (
        <CbAiReview
          key={`${actor.id}-${c.id}`}
          c={c}
          locale={locale}
          refresh={refresh}
        />
      )}
      {view === 'certificates' &&
        c &&
        ['OWNER', 'SIGNATORY', 'CB_ADMIN', 'CB_REVIEWER'].includes(
          actor.role,
        ) && (
          <section className="panel workflow-panel">
            <h2>
              {tr('Certificate evidence and handover', 'أدلة الشهادة وتسليمها')}
            </h2>
            <p>
              {tr(
                'Upload the externally issued certificate and a separate issuance verification record. Verification is performed by your assigned CB from Case controls; no certificate is issued by this application.',
                'ارفع الشهادة الصادرة خارج المنصة وسجل تحقق منفصل. تتحقق جهة التصديق من خلال أدوات الملف؛ لا تصدر المنصة شهادات.',
              )}
            </p>
            <form
              onSubmit={submit((f) => api(`icv-cases/${c.id}/documents`, f))}
            >
              <label>
                {tr('Evidence type', 'نوع المستند')}
                <select name="requirementKey">
                  <option value="official_certificate">
                    {tr(
                      'Issued official certificate',
                      'الشهادة الرسمية الصادرة',
                    )}
                  </option>
                  <option value="certificate_verification">
                    {tr(
                      'Independent issuance verification evidence',
                      'دليل التحقق من الإصدار',
                    )}
                  </option>
                </select>
              </label>
              <label>
                {tr('File', 'الملف')}
                <input
                  type="file"
                  name="file"
                  required
                  accept=".pdf,.png,.jpg,.jpeg,.csv,.xlsx"
                />
              </label>
              <button className="btn primary" disabled={busy}>
                {tr('Upload for scanning', 'رفع للفحص')}
              </button>
            </form>
            <details>
              <summary>
                {tr(
                  'Register certificate / replacement',
                  'تسجيل شهادة / استبدال',
                )}
              </summary>
              <form
                onSubmit={submit((f) =>
                  api(`icv-cases/${c.id}/certificates`, {
                    ...Object.fromEntries(f),
                    ...(f.get('replacesId') ? {} : { replacesId: undefined }),
                  }),
                )}
              >
                <label>
                  {tr('Clean issued file', 'ملف الشهادة المفحوص')}
                  <select name="documentId" required>
                    <option value="">
                      {tr('Select file after scanning', 'اختر الملف بعد الفحص')}
                    </option>
                    {c.documents
                      .filter(
                        (d: any) =>
                          d.requirementKey === 'official_certificate' &&
                          ['UPLOADED', 'VALID', 'NEEDS_HUMAN_REVIEW'].includes(
                            d.status,
                          ),
                      )
                      .map((d: any) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {tr('Purpose', 'الغرض')}
                  <select name="origin">
                    <option value="EXISTING_EXTERNAL">
                      {tr(
                        'Existing external certificate — vault only',
                        'شهادة خارجية موجودة — الأرشيف فقط',
                      )}
                    </option>
                    <option value="WORKFLOW">
                      {tr(
                        'Completion of this reviewed workflow',
                        'إكمال مسار المراجعة الحالي',
                      )}
                    </option>
                  </select>
                </label>
                <label>
                  {tr(
                    'Replaces current certificate',
                    'استبدال الشهادة الحالية',
                  )}
                  <select name="replacesId">
                    <option value="">
                      {tr('First certificate', 'الشهادة الأولى')}
                    </option>
                    {c.certificates
                      .filter((cert: any) => cert.lifecycleStatus === 'CURRENT')
                      .map((cert: any) => (
                        <option key={cert.id} value={cert.id}>
                          {cert.number}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {tr('Certificate number', 'رقم الشهادة')}
                  <input name="number" minLength={2} maxLength={100} required />
                </label>
                <label>
                  {tr(
                    'Issuing CB (exact registered name)',
                    'اسم جهة التصديق المسجل',
                  )}
                  <input name="issuer" minLength={3} maxLength={150} required />
                </label>
                <label>
                  {tr('Printed score', 'الدرجة المطبوعة')}
                  <input
                    name="score"
                    type="number"
                    min="0"
                    max="111"
                    step="0.0001"
                    required
                  />
                </label>
                <label>
                  {tr('Issue date', 'تاريخ الإصدار')}
                  <input name="issueDate" type="date" required />
                </label>
                <label>
                  {tr('Expiry date', 'تاريخ الانتهاء')}
                  <input name="expiryDate" type="date" required />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Register pending verification', 'تسجيل بانتظار التحقق')}
                </button>
              </form>
            </details>
          </section>
        )}
      {view === 'imports' && c && (
        <>
          <section className="panel workflow-panel">
            <h2>
              {tr('Inspect and map source data', 'فحص بيانات المصدر وربطها')}
            </h2>
            <label>
              {tr('Source document', 'مستند المصدر')}
              <select
                value={document?.id || ''}
                onChange={(e) => {
                  setDocumentId(e.target.value);
                  setSheet('');
                  setPage(1);
                  setMapping({});
                }}
              >
                <option value="">
                  {tr('Select evidence', 'اختر مستنداً')}
                </option>
                {c.documents
                  .filter((d: any) => d.extraction)
                  .map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · v{d.version}
                    </option>
                  ))}
              </select>
            </label>
            {document && (
              <>
                <p className="muted">
                  {document.name} · {tr('Version', 'الإصدار')}{' '}
                  {document.version} · {document.sha256.slice(0, 16)}…
                </p>
                {['application/pdf', 'image/png', 'image/jpeg'].includes(
                  document.mime,
                ) && (
                  <>
                    <label>
                      {tr('Page', 'الصفحة')}
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={page}
                        onChange={(e) =>
                          setPage(Math.max(1, Number(e.target.value)))
                        }
                      />
                    </label>
                    <label>
                      {tr(
                        'Highlight extracted value',
                        'تمييز القيمة المستخرجة',
                      )}
                      <select
                        value={highlight}
                        onChange={(e) => {
                          setHighlight(e.target.value);
                          const field = c.fields.find(
                            (f: any) => f.id === e.target.value,
                          );
                          if (field?.coordinates?.page)
                            setPage(field.coordinates.page);
                        }}
                      >
                        <option value="">
                          {tr('Choose a value', 'اختر قيمة')}
                        </option>
                        {c.fields
                          .filter((f: any) => f.documentId === document.id)
                          .map((f: any) => (
                            <option key={f.id} value={f.id}>
                              {f.key}: {f.value}
                            </option>
                          ))}
                      </select>
                    </label>
                    <div className="evidence-canvas">
                      <img
                        className="evidence-preview"
                        src={`/api/v1/documents/${document.id}/preview?page=${page}`}
                        alt={tr(
                          `Source preview, page ${page}`,
                          `معاينة المصدر، الصفحة ${page}`,
                        )}
                      />
                      {c.fields
                        .filter(
                          (f: any) =>
                            f.id === highlight &&
                            f.coordinates?.page === page &&
                            f.coordinates?.boundingBox,
                        )
                        .map((f: any) => {
                          const [x, y, r, b] = f.coordinates.boundingBox;
                          return (
                            <span
                              key={f.id}
                              className="evidence-highlight"
                              aria-label={f.key}
                              style={{
                                left: `${x * 100}%`,
                                top: `${y * 100}%`,
                                width: `${(r - x) * 100}%`,
                                height: `${(b - y) * 100}%`,
                              }}
                            />
                          );
                        })}
                    </div>
                  </>
                )}
                {tables.length > 0 && (
                  <>
                    <label>
                      {tr('Worksheet', 'ورقة العمل')}
                      <select
                        value={table?.sheet || ''}
                        onChange={(e) => {
                          setSheet(e.target.value);
                          setMapping({});
                        }}
                      >
                        {tables.map((t: any) => (
                          <option key={t.sheet}>{t.sheet}</option>
                        ))}
                      </select>
                    </label>
                    <p>
                      {table.rows.length}{' '}
                      {tr(
                        'rows. Search or paginate to inspect every row.',
                        'صفوف. ابحث أو تنقل بين الصفحات لفحص جميع الصفوف.',
                      )}
                    </p>
                    <div
                      className="table-scroll"
                      tabIndex={0}
                      role="region"
                      aria-label={tr('Source table', 'جدول المصدر')}
                    >
                      <PaginatedTable
                        label="Spreadsheet rows"
                        locale={locale}
                        resetKey={`${actor.id}-${c?.id || ''}-${document?.id}-${table?.sheet}`}
                      >
                        <thead>
                          <tr>
                            {table.headers.map((h: string, i: number) => (
                              <th key={i}>
                                {h || `${tr('Column', 'عمود')} ${i + 1}`}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((r: any[], i: number) => (
                            <tr key={i}>
                              {r.map((v: any, j: number) => (
                                <td key={j}>{String(v ?? '')}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </PaginatedTable>
                    </div>
                    {writer && !c.lockedSnapshotId && (
                      <form
                        onSubmit={submit((f) =>
                          api(`icv-cases/${c.id}/imports`, {
                            documentId: document.id,
                            sheet: table.sheet,
                            kind,
                            mapping,
                            ...(f.get('template')
                              ? { templateName: String(f.get('template')) }
                              : {}),
                          }),
                        )}
                      >
                        <h3>{tr('Column mapping', 'ربط الأعمدة')}</h3>
                        <label>
                          {tr('Import category', 'فئة الاستيراد')}
                          <select
                            value={kind}
                            onChange={(e) => {
                              setKind(e.target.value);
                              setMapping({});
                            }}
                          >
                            {Object.keys(data['import-columns'] || {}).map(
                              (k) => (
                                <option key={k}>{k}</option>
                              ),
                            )}
                          </select>
                        </label>
                        <label>
                          {tr('Saved mapping', 'ربط محفوظ')}
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const t = data['mapping-templates'].find(
                                (t: any) => t.id === e.target.value,
                              );
                              if (t) {
                                setKind(t.kind);
                                setMapping(t.mapping);
                              }
                            }}
                          >
                            <option value="">
                              {tr(
                                'Choose a saved mapping',
                                'اختر ربطاً محفوظاً',
                              )}
                            </option>
                            {(data['mapping-templates'] || []).map((t: any) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="workflow-grid">
                          {(data['import-columns']?.[kind] || []).map(
                            (key: string) => (
                              <label key={key}>
                                {key}
                                <select
                                  required={key === 'amount'}
                                  value={mapping[key] ?? ''}
                                  onChange={(e) => {
                                    const next = { ...mapping };
                                    if (e.target.value === '') delete next[key];
                                    else next[key] = Number(e.target.value);
                                    setMapping(next);
                                  }}
                                >
                                  <option value="">
                                    {tr('Not mapped', 'غير مربوط')}
                                  </option>
                                  {table.headers.map((h: string, i: number) => (
                                    <option key={i} value={i}>
                                      {h || i + 1}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ),
                          )}
                        </div>
                        <label>
                          {tr(
                            'Save mapping as (optional)',
                            'حفظ الربط باسم (اختياري)',
                          )}
                          <input
                            name="template"
                            minLength={2}
                            maxLength={100}
                          />
                        </label>
                        <button className="btn primary" disabled={busy}>
                          {tr('Validate import', 'التحقق من الاستيراد')}
                        </button>
                      </form>
                    )}
                  </>
                )}
                <label>
                  {tr('Compare with another version', 'مقارنة بإصدار آخر')}
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value)
                        void run(async () =>
                          setCompare(
                            await api(
                              `documents/${document.id}/compare/${e.target.value}`,
                            ),
                          ),
                        );
                    }}
                  >
                    <option value="">
                      {tr('Choose version', 'اختر الإصدار')}
                    </option>
                    {c.documents
                      .filter(
                        (d: any) =>
                          d.id !== document.id &&
                          d.requirementKey === document.requirementKey,
                      )
                      .map((d: any) => (
                        <option key={d.id} value={d.id}>
                          {d.name} · v{d.version}
                        </option>
                      ))}
                  </select>
                </label>
                {compare && (
                  <pre className="data-preview">
                    {JSON.stringify(compare.changes, null, 2)}
                  </pre>
                )}
              </>
            )}
            {!document && (
              <p>
                {tr(
                  'Upload evidence to view pages and map spreadsheet data.',
                  'ارفع مستندات لعرض الصفحات وربط بيانات الجداول.',
                )}
              </p>
            )}
          </section>
          {
            <PaginatedList
              label="Imports"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {(c.imports || []).map((i: any) => (
                <section className="panel workflow-panel" key={i.id}>
                  <h3>
                    {i.kind} · {i.status}
                  </h3>
                  <p>
                    {i.rows.length} {tr('accepted rows', 'صفوف مقبولة')} ·{' '}
                    {tr('Total', 'المجموع')}: {i.totals.total}
                  </p>
                  {i.errors.length > 0 && (
                    <div className="alert error">
                      <ul>
                        {
                          <PaginatedList
                            label="Import errors"
                            locale={locale}
                            resetKey={`${actor.id}-${c?.id || ''}`}
                            list
                          >
                            {i.errors.map((e: any, j: number) => (
                              <li key={j}>{JSON.stringify(e)}</li>
                            ))}
                          </PaginatedList>
                        }
                      </ul>
                    </div>
                  )}
                  {reviewer &&
                    !c.lockedSnapshotId &&
                    i.status === 'PROPOSED' && (
                      <div className="workflow-actions">
                        {button(tr('Approve import', 'اعتماد الاستيراد'), () =>
                          api(
                            `imports/${i.id}`,
                            { decision: 'APPROVED' },
                            'PATCH',
                          ),
                        )}
                        {button(tr('Reject import', 'رفض الاستيراد'), () =>
                          api(
                            `imports/${i.id}`,
                            { decision: 'REJECTED' },
                            'PATCH',
                          ),
                        )}
                      </div>
                    )}
                </section>
              ))}
            </PaginatedList>
          }
        </>
      )}
      {view === 'approvals' && c && (
        <>
          <section className="panel workflow-panel">
            <h2>
              {tr('Evidence review and handoff', 'مراجعة المستندات وتسليمها')}
            </h2>
            <p>
              {tr(
                'Lock a preparation package, obtain independent review and company sign-off, then share it with your certifying body. Unverified rules keep the package labelled preparation only.',
                'ثبّت حزمة الإعداد واحصل على مراجعة مستقلة وتوقيع الشركة ثم شاركها مع جهة التصديق. تظل الحزمة للإعداد فقط حتى اعتماد القواعد.',
              )}
            </p>
            {reportLinks}
            {writer &&
              !c.lockedSnapshotId &&
              button(
                tr(
                  'Lock package for company review',
                  'تثبيت الحزمة لمراجعة الشركة',
                ),
                () => api(`icv-cases/${c.id}/submit-review`, {}),
              )}
          </section>
          {reviewer && !c.lockedSnapshotId && (
            <section className="panel workflow-panel">
              <h2>
                {tr(
                  'Review an evidence requirement',
                  'مراجعة متطلبات المستندات',
                )}
              </h2>
              <form
                onSubmit={submit((f) =>
                  api(
                    `icv-cases/${c.id}/requirements/${f.get('key')}`,
                    {
                      status: f.get('status'),
                      reason: f.get('reason'),
                      ...(f.get('documentId')
                        ? { documentId: f.get('documentId') }
                        : {}),
                      ...(f.get('expiresAt')
                        ? { expiresAt: f.get('expiresAt') }
                        : {}),
                    },
                    'PATCH',
                  ),
                )}
              >
                <div className="workflow-grid">
                  <label>
                    {tr('Requirement', 'المتطلب')}
                    <select name="key">
                      {c.requirements.map((r: any) => (
                        <option key={r.key} value={r.key}>
                          {locale === 'ar' ? r.ar : r.en}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr('Review outcome', 'نتيجة المراجعة')}
                    <select name="status">
                      {[
                        'VALID',
                        'EXPIRED',
                        'INCONSISTENT',
                        'NEEDS_HUMAN_REVIEW',
                        'NOT_APPLICABLE',
                        ...(actor.role === 'OWNER' ? ['WAIVED'] : []),
                      ].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr('Supporting document', 'المستند الداعم')}
                    <select name="documentId">
                      <option value="">
                        {tr('Select if applicable', 'اختر إن انطبق')}
                      </option>
                      {c.documents.map((d: any) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr(
                      'Evidence expiry (optional)',
                      'انتهاء المستند (اختياري)',
                    )}
                    <input name="expiresAt" type="date" />
                  </label>
                </div>
                <label>
                  {tr('Review rationale', 'سبب القرار')}
                  <textarea
                    name="reason"
                    required
                    minLength={10}
                    maxLength={1000}
                  />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Record review', 'تسجيل المراجعة')}
                </button>
              </form>
            </section>
          )}
          {
            <PaginatedList
              label="Review snapshots"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {(c.snapshots || []).map((s: any) => (
                <section className="panel workflow-panel" key={s.id}>
                  <h3>
                    {s.stage} · {s.payload.classification}
                  </h3>
                  <p>
                    {new Date(s.createdAt).toLocaleString(locale)} ·{' '}
                    {tr('Case version', 'إصدار الملف')} {s.caseVersion}
                  </p>
                  <code className="wrap-anywhere">{s.hash}</code>
                  <ul>
                    {s.approvals.map((a: any) => (
                      <li key={a.id}>
                        {a.role}: {a.decision} — {a.declaration}
                      </li>
                    ))}
                  </ul>
                  {c.lockedSnapshotId === s.id && (
                    <form
                      onSubmit={submit((f) =>
                        api(`snapshots/${s.id}/decision`, {
                          decision: f.get('decision'),
                          declaration: f.get('declaration'),
                        }),
                      )}
                    >
                      <label>
                        {tr('Decision', 'القرار')}
                        <select name="decision">
                          {(actor.kind === 'CB'
                            ? ['CB_COMPLETE', 'RETURN']
                            : s.stage === 'AWAITING_SIGNATURE'
                              ? ['SIGN', 'RETURN']
                              : ['APPROVE', 'RETURN']
                          ).map((d) => (
                            <option key={d}>{d}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {tr(
                          'Declaration and review note',
                          'الإقرار وملاحظة المراجعة',
                        )}
                        <textarea
                          name="declaration"
                          required
                          minLength={20}
                          maxLength={2000}
                        />
                      </label>
                      <button className="btn primary" disabled={busy}>
                        {tr('Record decision', 'تسجيل القرار')}
                      </button>
                    </form>
                  )}
                </section>
              ))}
            </PaginatedList>
          }
          <section className="panel workflow-panel">
            <h2>
              {tr('Reproducible calculations', 'حسابات قابلة لإعادة التحقق')}
            </h2>
            <p>
              {tr(
                'Estimated ICV score — not an official certificate score. Calculation requires active practitioner-reviewed rules and approved evidence.',
                'درجة قيمة وطنية تقديرية — ليست درجة شهادة رسمية. يتطلب الحساب قواعد معتمدة من مختص ومستندات معتمدة.',
              )}
            </p>
            {writer &&
              !c.lockedSnapshotId &&
              button(
                tr('Calculate reviewed estimate', 'حساب التقدير المراجع'),
                () => api(`icv-cases/${c.id}/calculate`, {}),
              )}
            {
              <PaginatedList
                label="Calculations"
                locale={locale}
                resetKey={`${actor.id}-${c?.id || ''}`}
              >
                {c.calculations?.map((r: any) => (
                  <div className="workflow-result" key={r.id}>
                    <strong>{r.result.score}%</strong>
                    <p>
                      {new Date(r.createdAt).toLocaleString(locale)} · v
                      {r.caseVersion}
                    </p>
                    <code className="wrap-anywhere">{r.inputHash}</code>
                    <pre className="data-preview">
                      {JSON.stringify(r.result.components, null, 2)}
                    </pre>
                  </div>
                ))}
              </PaginatedList>
            }
          </section>
        </>
      )}
      {view === 'team' && (
        <>
          <section className="panel workflow-panel">
            <h2>{tr('Workspace and access', 'مساحة العمل والوصول')}</h2>
            <a href="/api/v1/auth/login">
              {tr('Manage verified sign-in', 'إدارة تسجيل الدخول الموثق')}
            </a>
            {owner && data['tenants/current'] && (
              <form
                onSubmit={submit((f) =>
                  api(
                    'tenants/current',
                    {
                      name: f.get('name'),
                      retentionDays: Number(f.get('retentionDays')),
                    },
                    'PATCH',
                  ),
                )}
              >
                <label>
                  {tr('Workspace name', 'اسم مساحة العمل')}
                  <input
                    name="name"
                    defaultValue={data['tenants/current'].name}
                    required
                    minLength={2}
                  />
                </label>
                <label>
                  {tr('Retention days', 'أيام الاحتفاظ')}
                  <input
                    name="retentionDays"
                    type="number"
                    min="1"
                    max="3650"
                    defaultValue={data['tenants/current'].retentionDays}
                  />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Save workspace', 'حفظ مساحة العمل')}
                </button>
              </form>
            )}
            {
              <PaginatedList
                label="Workspaces"
                locale={locale}
                resetKey={`${actor.id}-${c?.id || ''}`}
              >
                {(data.workspaces || []).map((w: any) => (
                  <p key={w.id}>
                    {w.tenant.name} · {w.role}{' '}
                    {w.id !== actor.id &&
                      button(
                        tr('Switch workspace', 'تبديل مساحة العمل'),
                        async () => {
                          await api('workspaces/switch', {
                            membershipId: w.id,
                          });
                          window.location.reload();
                        },
                      )}
                  </p>
                ))}
              </PaginatedList>
            }
          </section>
          <section className="panel workflow-panel">
            <h2>{tr('Members', 'الأعضاء')}</h2>
            {
              <PaginatedList
                label="Members"
                locale={locale}
                resetKey={`${actor.id}-${c?.id || ''}`}
              >
                {(data.memberships || []).map((m: any) => (
                  <form
                    className="member-row"
                    key={m.id}
                    onSubmit={submit((f) =>
                      api(
                        `memberships/${m.id}`,
                        {
                          role: f.get('role'),
                          active: f.get('active') === 'on',
                        },
                        'PATCH',
                      ),
                    )}
                  >
                    <strong>{m.name}</strong>
                    <span>
                      {m.email || tr('Synthetic demo identity', 'هوية تجريبية')}
                    </span>
                    <label>
                      {tr('Role', 'الدور')}
                      <select
                        name="role"
                        defaultValue={m.role}
                        disabled={!owner}
                      >
                        {(actor.kind === 'CB'
                          ? ['CB_ADMIN', 'CB_REVIEWER']
                          : [
                              'OWNER',
                              'PREPARER',
                              'REVIEWER',
                              'SIGNATORY',
                              'AUDITOR',
                            ]
                        ).map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                    <label className="check-label">
                      <input
                        name="active"
                        type="checkbox"
                        defaultChecked={m.active}
                        disabled={!owner}
                      />
                      {tr('Active', 'نشط')}
                    </label>
                    {owner && (
                      <button className="btn secondary" disabled={busy}>
                        {tr('Update', 'تحديث')}
                      </button>
                    )}
                  </form>
                ))}
              </PaginatedList>
            }
          </section>
          {owner && (
            <section className="panel workflow-panel">
              <h2>{tr('Invite a colleague', 'دعوة زميل')}</h2>
              {invitationLink && (
                <label>
                  {tr(
                    'Private invitation link — copy and share',
                    'رابط الدعوة الخاص — انسخه وشاركه',
                  )}
                  <input
                    readOnly
                    value={invitationLink}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
              )}
              <form
                onSubmit={submit(async (f) => {
                  const result = await api('invitations', {
                    email: f.get('email'),
                    role: f.get('role'),
                  });
                  setInvitationLink(result.acceptUrl);
                })}
              >
                <label>
                  {tr('Email', 'البريد الإلكتروني')}
                  <input name="email" type="email" required />
                </label>
                <label>
                  {tr('Role', 'الدور')}
                  <select name="role">
                    {(actor.kind === 'CB'
                      ? ['CB_REVIEWER', 'CB_ADMIN']
                      : ['PREPARER', 'REVIEWER', 'SIGNATORY', 'AUDITOR']
                    ).map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Create invitation link', 'إنشاء رابط دعوة')}
                </button>
              </form>
              <p>
                {tr(
                  'Send this private link to the intended colleague. They must verify the invited email.',
                  'أرسل الرابط الخاص إلى الزميل المعني. يجب توثيق البريد الإلكتروني المدعو.',
                )}
              </p>
              {
                <PaginatedList
                  label="Invitations"
                  locale={locale}
                  resetKey={`${actor.id}-${c?.id || ''}`}
                >
                  {(data.invitations || []).map((i: any) => (
                    <div className="member-row" key={i.id}>
                      <span>
                        {i.email} · {i.role} · {i.status}
                      </span>
                      {i.status === 'PENDING' &&
                        button(tr('Revoke invitation', 'إلغاء الدعوة'), () =>
                          api(`invitations/${i.id}`, {}, 'PATCH'),
                        )}
                    </div>
                  ))}
                </PaginatedList>
              }
            </section>
          )}
        </>
      )}
      {view === 'notifications' && (
        <section className="panel workflow-panel">
          <h2>{tr('Updates', 'التحديثات')}</h2>
          {data['notification-preferences'] && (
            <form
              onSubmit={submit((f) =>
                api(
                  'notification-preferences',
                  {
                    emailEnabled: f.get('emailEnabled') === 'on',
                    locale: f.get('locale'),
                  },
                  'PATCH',
                ),
              )}
            >
              <label className="check-label">
                <input
                  type="checkbox"
                  name="emailEnabled"
                  defaultChecked={data['notification-preferences'].emailEnabled}
                />
                {tr('Email updates', 'تحديثات البريد الإلكتروني')}
              </label>
              <label>
                {tr('Preferred language', 'اللغة المفضلة')}
                <select
                  name="locale"
                  defaultValue={data['notification-preferences'].locale}
                >
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </label>
              <button className="btn secondary" disabled={busy}>
                {tr('Save preferences', 'حفظ التفضيلات')}
              </button>
            </form>
          )}
          {button(
            tr(
              'Send activity digest to my verified email',
              'إرسال ملخص النشاط إلى بريدي الموثق',
            ),
            () => api('notifications/email-digest', {}),
          )}
          {
            <PaginatedList
              label="Notifications"
              locale={locale}
              resetKey={actor.id}
              hasMore={!!data.notificationCursor}
              onLoadMore={() => loadMore('notifications')}
            >
              {(data.notifications?.items || data.notifications || []).map(
                (n: any) => (
                  <article className="member-row" key={n.id}>
                    <div>
                      <strong>{locale === 'ar' ? n.ar : n.en}</strong>
                      <p>{new Date(n.createdAt).toLocaleString(locale)}</p>
                    </div>
                    {!n.readAt &&
                      button(tr('Mark read', 'تحديد كمقروء'), () =>
                        api(`notifications/${n.id}/read`, {}, 'PATCH'),
                      )}
                  </article>
                ),
              )}
            </PaginatedList>
          }
          {!(data.notifications?.items || data.notifications || []).length && (
            <p>{tr('No notifications yet.', 'لا توجد إشعارات حتى الآن.')}</p>
          )}
        </section>
      )}
      {view === 'controls' && c && (
        <>
          <section className="panel workflow-panel">
            <h2>{tr('Processing jobs', 'مهام المعالجة')}</h2>
            {
              <PaginatedList
                label="Processing jobs"
                locale={locale}
                resetKey={`${actor.id}-${c?.id || ''}`}
              >
                {(data[`icv-cases/${c.id}/jobs`] || []).map((j: any) => (
                  <div className="member-row" key={j.documentId}>
                    <span>
                      {j.name} · {j.job?.status || j.status}
                    </span>
                    {writer &&
                      j.job?.status === 'QUEUED' &&
                      button(
                        tr(
                          'Cancel queued processing',
                          'إلغاء المعالجة المنتظرة',
                        ),
                        () => api(`jobs/${j.job.id}/cancel`, {}),
                      )}
                  </div>
                ))}
              </PaginatedList>
            }
          </section>
          {actor.role === 'CB_ADMIN' && (
            <PaginatedList
              label="Case engagements"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {c.engagements
                .filter(
                  (e: any) =>
                    e.cbTenantId === actor.tenantId && e.status === 'ACTIVE',
                )
                .map((e: any) => (
                  <section className="panel workflow-panel" key={e.id}>
                    <h2>
                      {tr('Assign engagement reviewer', 'تعيين مراجع الارتباط')}
                    </h2>
                    <form
                      onSubmit={submit((f) =>
                        api(
                          `engagements/${e.id}/assignment`,
                          { reviewerId: f.get('reviewerId') },
                          'PATCH',
                        ),
                      )}
                    >
                      <label>
                        {tr('Reviewer', 'المراجع')}
                        <select
                          name="reviewerId"
                          defaultValue={e.reviewerId || ''}
                        >
                          {(data.memberships || [])
                            .filter((m: any) => m.active)
                            .map((m: any) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button className="btn primary" disabled={busy}>
                        {tr('Assign reviewer', 'تعيين المراجع')}
                      </button>
                    </form>
                  </section>
                ))}
            </PaginatedList>
          )}
          {
            <PaginatedList
              label="Deletion requests"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {(data['deletion-requests'] || [])
                .filter((d: any) => d.caseId === c.id)
                .map((d: any) => (
                  <section className="panel workflow-panel" key={d.id}>
                    <h3>
                      {tr('Deletion request', 'طلب حذف')} · {d.status}
                    </h3>
                    <p>
                      {tr('Earliest execution', 'أقرب موعد للتنفيذ')}:{' '}
                      {new Date(d.executeAfter).toLocaleDateString(locale)}
                    </p>
                    {d.status === 'PENDING' &&
                      button(
                        tr('Cancel deletion request', 'إلغاء طلب الحذف'),
                        () =>
                          api(`deletion-requests/${d.id}/cancel`, {}, 'PATCH'),
                      )}
                  </section>
                ))}
            </PaginatedList>
          }
          <section className="panel workflow-panel">
            <h2>{tr('Case circumstances', 'ظروف الملف')}</h2>
            {writer && !c.lockedSnapshotId && (
              <form
                onSubmit={submit((f) =>
                  api(
                    `icv-cases/${c.id}/profile`,
                    {
                      ...Object.fromEntries(
                        [
                          'hasEmployees',
                          'hasSuppliers',
                          'hasExports',
                          'privateCompany',
                        ].map((k) => [k, f.get(k) === 'on']),
                      ),
                      certificationYear: Number(f.get('certificationYear')),
                      ...(f.get('establishedAt')
                        ? { establishedAt: f.get('establishedAt') }
                        : {}),
                    },
                    'PATCH',
                  ),
                )}
              >
                {[
                  ['hasEmployees', 'Has employees', 'لديها موظفون'],
                  ['hasSuppliers', 'Has suppliers', 'لديها موردون'],
                  ['hasExports', 'Claims exports', 'تطالب بالصادرات'],
                  ['privateCompany', 'Private company', 'شركة خاصة'],
                ].map(([k, en, ar]) => (
                  <label className="check-label" key={k}>
                    <input
                      name={k}
                      type="checkbox"
                      defaultChecked={c.profile[k] ?? k === 'privateCompany'}
                    />
                    {tr(en, ar)}
                  </label>
                ))}
                <label>
                  {tr('Certification year', 'سنة التصديق')}
                  <input
                    name="certificationYear"
                    type="number"
                    min="2020"
                    max="2100"
                    defaultValue={
                      c.profile.certificationYear || new Date().getFullYear()
                    }
                  />
                </label>
                <label>
                  {tr('Establishment date', 'تاريخ التأسيس')}
                  <input
                    name="establishedAt"
                    type="date"
                    defaultValue={c.entity.establishedAt || ''}
                  />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Save circumstances', 'حفظ الظروف')}
                </button>
              </form>
            )}
          </section>
          <section className="panel workflow-panel">
            <h2>{tr('Official process tracking', 'تتبع العملية الرسمية')}</h2>
            <p>
              {tr(
                'Record progress completed outside QeemahFlow. These records do not issue a certificate.',
                'سجّل التقدم المنجز خارج المنصة. لا تصدر هذه السجلات شهادة.',
              )}
            </p>
            <a href="https://icv.moiat.gov.ae" target="_blank" rel="noreferrer">
              {tr(
                'Continue on MoIAT ICV Platform',
                'المتابعة على منصة الوزارة',
              )}
            </a>
            <form
              onSubmit={submit((f) =>
                api(
                  `icv-cases/${c.id}/official-status`,
                  { stage: f.get('stage'), reference: f.get('reference') },
                  'PATCH',
                ),
              )}
            >
              <label>
                {tr('Stage', 'المرحلة')}
                <select name="stage">
                  {[
                    'BIDDING',
                    'QUOTATIONS_RECEIVED',
                    'ENGAGED',
                    'SUBMITTED',
                    'UNDER_REVIEW',
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                {tr('External reference', 'المرجع الخارجي')}
                <input
                  name="reference"
                  required
                  minLength={3}
                  maxLength={500}
                />
              </label>
              <button className="btn primary" disabled={busy}>
                {tr('Record external progress', 'تسجيل التقدم الخارجي')}
              </button>
            </form>
            {c.profile.officialProcess && (
              <p>
                {c.profile.officialProcess.stage} ·{' '}
                {c.profile.officialProcess.reference}
              </p>
            )}
          </section>
          {actor.kind === 'CB' && (
            <section className="panel workflow-panel">
              <h3>
                {tr(
                  'Practitioner eligibility review',
                  'مراجعة الأهلية المهنية',
                )}
              </h3>
              <p>
                {tr(
                  'Review the company-uploaded eligibility matrix covering procurement/manufacturing, payroll, assets, exports, ITTI, sustainability, exclusions, reconciliation and exceptions. Any subsequent case change invalidates this attestation. Return a locked package before correcting eligibility.',
                  'راجع مصفوفة الأهلية المرفوعة من الشركة للمشتريات والتصنيع والرواتب والأصول والتصدير والتكنولوجيا والاستدامة والاستثناءات والمطابقة. يبطل أي تغيير لاحق هذا الإقرار.',
                )}
              </p>
              <form
                onSubmit={submit((f) =>
                  api(`icv-cases/${c.id}/eligibility-review`, {
                    evidenceId: f.get('evidenceId'),
                    reference: f.get('reference'),
                    confirmed: f.get('confirmed') === 'on',
                    waiverKeys: f.getAll('waiverKeys'),
                  }),
                )}
              >
                <label>
                  {tr('Scanned eligibility matrix', 'مصفوفة الأهلية المفحوصة')}
                  <select name="evidenceId" required>
                    <option value="">
                      {tr('Select evidence', 'اختر المستند')}
                    </option>
                    {c.documents
                      .filter(
                        (d: any) =>
                          d.requirementKey === 'eligibility_review' &&
                          ['UPLOADED', 'VALID', 'NEEDS_HUMAN_REVIEW'].includes(
                            d.status,
                          ),
                      )
                      .map((d: any) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  {tr(
                    'Practitioner review reference and rationale',
                    'مرجع المراجعة المهنية ومبرراتها',
                  )}
                  <textarea
                    name="reference"
                    minLength={20}
                    maxLength={2000}
                    required
                  />
                </label>
                {c.requirementReviews
                  ?.filter((r: any) => r.status === 'WAIVED')
                  .map((r: any) => (
                    <label key={r.key}>
                      <input type="checkbox" name="waiverKeys" value={r.key} />
                      {r.key}: {r.reason}
                    </label>
                  ))}
                <label>
                  <input type="checkbox" name="confirmed" required />
                  {tr(
                    'I reviewed all eligibility areas and the financial reconciliation in the attached matrix.',
                    'راجعت جميع مجالات الأهلية والمطابقة المالية في المصفوفة المرفقة.',
                  )}
                </label>
                <button
                  className="btn primary"
                  disabled={busy || !!c.lockedSnapshotId}
                >
                  {tr('Attest current case version', 'اعتماد الإصدار الحالي')}
                </button>
              </form>
            </section>
          )}
          {actor.kind === 'CB' && (
            <PaginatedList
              label="Certificate verification"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {c.certificates.map((cert: any) => (
                <section className="panel workflow-panel" key={cert.id}>
                  <h3>
                    {cert.number} · {cert.lifecycleStatus} · {cert.verification}
                  </h3>
                  <form
                    onSubmit={submit((f) =>
                      api(`certificates/${cert.id}/verify`, {
                        reference: f.get('reference'),
                        evidenceId: f.get('evidenceId'),
                        verificationUrl: f.get('verificationUrl'),
                        confirmed: f.get('confirmed') === 'on',
                      }),
                    )}
                  >
                    <label>
                      {tr(
                        'Official issuance verification reference',
                        'مرجع التحقق من الإصدار الرسمي',
                      )}
                      <input name="reference" required minLength={10} />
                    </label>
                    <label>
                      {tr(
                        'Independent verification evidence',
                        'دليل التحقق المستقل',
                      )}
                      <select name="evidenceId" required>
                        <option value="">
                          {tr('Choose scanned proof', 'اختر دليلاً مفحوصاً')}
                        </option>
                        {c.documents
                          .filter(
                            (d: any) =>
                              d.requirementKey === 'certificate_verification' &&
                              [
                                'UPLOADED',
                                'VALID',
                                'NEEDS_HUMAN_REVIEW',
                              ].includes(d.status),
                          )
                          .map((d: any) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      {tr(
                        'Official / issuing CB verification URL',
                        'رابط التحقق الرسمي / جهة الإصدار',
                      )}
                      <input
                        type="url"
                        name="verificationUrl"
                        required
                        pattern="https://.*"
                      />
                    </label>
                    <label>
                      <input type="checkbox" name="confirmed" required />
                      {tr(
                        'I checked the company, issuer, number, score and dates against the attached external issuance record.',
                        'تحققت من الشركة والجهة ورقم الشهادة والدرجة والتواريخ مقابل سجل الإصدار الخارجي.',
                      )}
                    </label>
                    <button
                      className="btn secondary"
                      disabled={busy || cert.lifecycleStatus !== 'PENDING'}
                    >
                      {tr('Confirm external issuance', 'تأكيد الإصدار الخارجي')}
                    </button>
                  </form>
                  {cert.lifecycleStatus !== 'REVOKED' && (
                    <details>
                      <summary>
                        {tr('Revoke certificate record', 'إلغاء سجل الشهادة')}
                      </summary>
                      <form
                        onSubmit={submit((f) =>
                          api(`certificates/${cert.id}/revoke`, {
                            reason: f.get('reason'),
                          }),
                        )}
                      >
                        <label>
                          {tr(
                            'Reason and external revocation reference',
                            'السبب ومرجع الإلغاء الخارجي',
                          )}
                          <textarea
                            name="reason"
                            required
                            minLength={20}
                            maxLength={2000}
                          />
                        </label>
                        <button className="btn secondary" disabled={busy}>
                          {tr('Revoke record', 'إلغاء السجل')}
                        </button>
                      </form>
                    </details>
                  )}
                </section>
              ))}
            </PaginatedList>
          )}
          {actor.role === 'OWNER' && (
            <section className="panel workflow-panel">
              <h2>
                {tr('Retention and legal hold', 'الاحتفاظ والحجز القانوني')}
              </h2>
              <p>
                {tr(
                  'A legal hold blocks scheduled deletion. Withdrawal revokes certifying-body access. Deletion waits for the workspace retention period.',
                  'يمنع الحجز القانوني الحذف المجدول. يلغي السحب وصول جهة التصديق. ينتظر الحذف انتهاء فترة الاحتفاظ.',
                )}
              </p>
              <form
                onSubmit={submit((f) =>
                  api(
                    `icv-cases/${c.id}/legal-hold`,
                    { hold: f.get('hold') === 'on', reason: f.get('reason') },
                    'PATCH',
                  ),
                )}
              >
                <label className="check-label">
                  <input
                    name="hold"
                    type="checkbox"
                    defaultChecked={c.legalHold}
                  />
                  {tr('Legal hold', 'حجز قانوني')}
                </label>
                <label>
                  {tr('Reason', 'السبب')}
                  <textarea name="reason" required minLength={10} />
                </label>
                <button className="btn secondary" disabled={busy}>
                  {tr('Save hold decision', 'حفظ قرار الحجز')}
                </button>
              </form>
              <form
                onSubmit={submit((f) =>
                  api(`icv-cases/${c.id}/${f.get('action')}`, {
                    reason: f.get('reason'),
                  }),
                )}
              >
                <label>
                  {tr('Lifecycle action', 'إجراء دورة الحياة')}
                  <select name="action">
                    <option value="withdraw">
                      {tr('Withdraw case', 'سحب الملف')}
                    </option>
                    <option value="deletion-requests">
                      {tr('Request scheduled deletion', 'طلب حذف مجدول')}
                    </option>
                  </select>
                </label>
                <label>
                  {tr('Reason', 'السبب')}
                  <textarea name="reason" required minLength={10} />
                </label>
                <button className="btn secondary" disabled={busy}>
                  {tr('Record lifecycle request', 'تسجيل طلب دورة الحياة')}
                </button>
              </form>
            </section>
          )}
        </>
      )}
      {view === 'controls' && actor.role === 'OWNER' && (
        <section className="panel workflow-panel">
          <h2>{tr('Platform support requests', 'طلبات دعم المنصة')}</h2>
          <p>
            {tr(
              'A platform administrator cannot view evidence until a different company owner approves a specific, time-limited request. Approval grants read-only access and records every view and download.',
              'لا يمكن لمسؤول المنصة عرض المستندات حتى يوافق مالك شركة مختلف على طلب محدد ومحدود المدة. تمنح الموافقة وصولاً للقراءة فقط وتسجل كل عرض وتنزيل.',
            )}
          </p>
          {
            <PaginatedList
              label="Support grants"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
              hasMore={!!data['support-grants']?.nextCursor}
              onLoadMore={() => loadMore('support-grants')}
            >
              {(data['support-grants']?.items || []).map((grant: any) => (
                <article className="member-row" key={grant.id}>
                  <div>
                    <strong>{grant.status}</strong>
                    <p>
                      {grant.reason} ·{' '}
                      {new Date(grant.expiresAt).toLocaleString(locale)}
                    </p>
                  </div>
                  {grant.status === 'PENDING' &&
                    button(tr('Approve', 'موافقة'), () =>
                      api(`support-grants/${grant.id}/decision`, {
                        decision: 'APPROVE',
                      }),
                    )}
                  {grant.status === 'PENDING' &&
                    button(tr('Decline', 'رفض'), () =>
                      api(`support-grants/${grant.id}/decision`, {
                        decision: 'DECLINE',
                      }),
                    )}
                  {grant.status === 'ACTIVE' &&
                    button(tr('Revoke access', 'إلغاء الوصول'), () =>
                      api(`support-grants/${grant.id}/decision`, {
                        decision: 'REVOKE',
                      }),
                    )}
                </article>
              ))}
            </PaginatedList>
          }
          {!(data['support-grants']?.items || []).length && (
            <p>
              {tr('No platform support requests.', 'لا توجد طلبات دعم للمنصة.')}
            </p>
          )}
        </section>
      )}
      {view === 'scenarios' && c && (
        <section className="panel workflow-panel">
          <h2>{tr('Calculate a future scenario', 'حساب سيناريو مستقبلي')}</h2>
          <p>
            {tr(
              'Planning changes apply only to the selected future scenario. The evidence-backed current case remains separate.',
              'تنطبق تغييرات التخطيط على السيناريو المستقبلي المحدد فقط. يبقى الملف الحالي المدعوم بالمستندات منفصلاً.',
            )}
          </p>
          {!c.calculations?.length ? (
            <p>
              {tr(
                'A reviewed baseline calculation is needed before numerical simulation. Practitioner approval of the rule set is pending.',
                'يلزم حساب أساسي مراجع قبل المحاكاة الرقمية. اعتماد المختص للقواعد قيد الانتظار.',
              )}
            </p>
          ) : (
            <form
              onSubmit={submit((f) =>
                api(`scenarios/${f.get('scenario')}/calculate`, {
                  changes: Object.fromEntries(
                    [...f.entries()].filter(
                      ([key, value]) => key !== 'scenario' && value !== '',
                    ),
                  ),
                }),
              )}
            >
              <label>
                {tr('Future scenario', 'السيناريو المستقبلي')}
                <select name="scenario" required>
                  {c.scenarios.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.targetYear}
                    </option>
                  ))}
                </select>
              </label>
              <div className="workflow-grid">
                {Object.entries(c.calculations[0].inputs)
                  .filter(([, v]) => /^\d+(\.\d+)?$/.test(String(v)))
                  .map(([key, value]) => (
                    <label key={key}>
                      {key}
                      <input
                        name={key}
                        inputMode="decimal"
                        placeholder={String(value)}
                        pattern="[0-9]+(\.[0-9]{1,4})?"
                      />
                    </label>
                  ))}
              </div>
              <button
                className="btn primary"
                disabled={busy || !c.scenarios.length}
              >
                {tr('Calculate future difference', 'حساب الفرق المستقبلي')}
              </button>
            </form>
          )}
          {
            <PaginatedList
              label="Scenario results"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {c.scenarios
                .filter((s: any) => s.assumptions.result)
                .map((s: any) => (
                  <article key={s.id}>
                    <h3>{s.name}</h3>
                    <p>
                      {tr('Simulated estimate', 'التقدير المحاكى')}:{' '}
                      {s.assumptions.result.score}% · Δ {s.assumptions.delta}
                    </p>
                    <p>
                      {tr('Assumed budget', 'الميزانية المفترضة')}: AED{' '}
                      {s.assumptions.budget} · {s.assumptions.months}{' '}
                      {tr('months', 'شهراً')}
                    </p>
                    <a
                      href={s.assumptions.source}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tr('Rule source', 'مصدر القاعدة')}
                    </a>
                    <pre className="data-preview">
                      {JSON.stringify(s.assumptions.result.components, null, 2)}
                    </pre>
                  </article>
                ))}
            </PaginatedList>
          }
        </section>
      )}
      {view === 'resources' && (
        <section className="panel workflow-panel">
          <h2>
            {tr('Controlled source register', 'سجل المراجع الخاضع للمراجعة')}
          </h2>
          <p>
            {tr(
              'Resources require two independent approvals. Formula activation also requires passing reference fixtures and documented practitioner review.',
              'تتطلب المراجع اعتمادين مستقلين. يتطلب تفعيل المعادلة أيضاً اجتياز الاختبارات المرجعية وتوثيق مراجعة المختص.',
            )}
          </p>
          {
            <PaginatedList
              label="Regulatory resources"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {(data.resources || []).map((r: any) => (
                <article className="resource-record" key={r.id}>
                  <h3>
                    {r.name} · {r.version}
                  </h3>
                  <p>
                    {r.kind} · {r.status} · {r.approvals.length}/2{' '}
                    {tr('approvals', 'اعتمادات')}
                  </p>
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {tr('Official source', 'المصدر الرسمي')}
                  </a>
                  <code className="wrap-anywhere">{r.checksum}</code>
                  {actor.role === 'PLATFORM_ADMIN' && (
                    <>
                      <form
                        onSubmit={submit((f) =>
                          api(`admin/resources/${r.id}/approve`, {
                            note: f.get('note'),
                          }),
                        )}
                      >
                        <label>
                          {tr(
                            'Independent review note',
                            'ملاحظة المراجعة المستقلة',
                          )}
                          <textarea name="note" required minLength={20} />
                        </label>
                        <button
                          className="btn secondary"
                          disabled={busy || r.status !== 'DRAFT'}
                        >
                          {tr('Approve resource', 'اعتماد المرجع')}
                        </button>
                      </form>
                      <div className="workflow-actions">
                        {r.kind === 'FORMULA' &&
                          button(
                            tr(
                              'Run reference fixtures',
                              'تشغيل الاختبارات المرجعية',
                            ),
                            async () => {
                              const result = await api(
                                `admin/resources/${r.id}/test`,
                                {},
                              );
                              setCompare(result);
                            },
                          )}
                        {button(
                          tr(
                            'Activate reviewed version',
                            'تفعيل الإصدار المراجع',
                          ),
                          () => api(`admin/resources/${r.id}/activate`, {}),
                        )}
                        {button(
                          tr('Check source for changes', 'فحص تغير المصدر'),
                          async () => {
                            setCompare(
                              await api(
                                `admin/resources/${r.id}/check-source`,
                                {},
                              ),
                            );
                          },
                        )}
                      </div>
                    </>
                  )}
                </article>
              ))}
            </PaginatedList>
          }
          {compare && (
            <pre className="data-preview">
              {JSON.stringify(compare, null, 2)}
            </pre>
          )}
          {actor.role === 'PLATFORM_ADMIN' && (
            <>
              <form
                onSubmit={submit((f) =>
                  api('admin/resources', JSON.parse(String(f.get('resource')))),
                )}
              >
                <h3>{tr('Register a draft resource', 'تسجيل مرجع مسودة')}</h3>
                <label>
                  {tr('Resource contract (JSON)', 'عقد المرجع (JSON)')}
                  <textarea
                    name="resource"
                    dir="ltr"
                    required
                    rows={10}
                    placeholder={
                      '{"kind":"GUIDELINE","name":"…","url":"https://moiat.gov.ae/…","checksum":"…","version":"…","effectiveFrom":"2025-01-01","metadata":{}}'
                    }
                  />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Save draft resource', 'حفظ المرجع المسودة')}
                </button>
              </form>
              <form
                onSubmit={submit((f) => api('admin/resources/workbook', f))}
              >
                <h3>
                  {tr('Import the official workbook', 'استيراد المصنف الرسمي')}
                </h3>
                <div className="workflow-grid">
                  {[
                    ['name', 'Workbook name', 'اسم المصنف'],
                    ['url', 'Official source URL', 'رابط المصدر الرسمي'],
                    ['version', 'Version', 'الإصدار'],
                    ['effectiveFrom', 'Effective from', 'ساري من'],
                    [
                      'permissionReference',
                      'Storage permission reference',
                      'مرجع إذن التخزين',
                    ],
                  ].map(([k, en, ar]) => (
                    <label key={k}>
                      {tr(en, ar)}
                      <input
                        name={k}
                        type={
                          k === 'effectiveFrom'
                            ? 'date'
                            : k === 'url'
                              ? 'url'
                              : 'text'
                        }
                        required
                      />
                    </label>
                  ))}
                </div>
                <label>
                  {tr('Official XLSX file', 'ملف XLSX الرسمي')}
                  <input name="file" type="file" accept=".xlsx" required />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Scan and register workbook', 'فحص المصنف وتسجيله')}
                </button>
              </form>
            </>
          )}
          <h3>
            {tr('Authorised-body directory', 'دليل جهات التصديق المعتمدة')}
          </h3>
          <p>
            {data.directory?.status}{' '}
            {data.directory?.stale &&
              tr(
                '— a current reviewed snapshot is needed',
                '— يلزم إصدار حديث مراجع',
              )}
          </p>
          {
            <PaginatedList
              label="Reviewed directory"
              locale={locale}
              resetKey={`${actor.id}-${c?.id || ''}`}
            >
              {data.directory?.bodies?.map((b: any) => (
                <p key={b.name}>
                  {b.name}{' '}
                  {b.website && (
                    <a href={b.website} target="_blank" rel="noreferrer">
                      {tr('Website', 'الموقع')}
                    </a>
                  )}
                </p>
              ))}
            </PaginatedList>
          }
        </section>
      )}
    </div>
  );
}
