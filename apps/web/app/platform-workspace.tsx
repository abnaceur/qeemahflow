'use client';
import { PaginatedList } from './collections';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  CircleAlert,
  Database,
  FileSearch,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';

type Props = {
  actor: any;
  locale: 'en' | 'ar';
  setLocale: (locale: 'en' | 'ar') => void;
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  onLogout: () => Promise<void>;
};

type Tab =
  | 'overview'
  | 'organisations'
  | 'resources'
  | 'audit'
  | 'operations'
  | 'support'
  | 'team';
const tabs: { id: Tab; icon: typeof Activity; label: string }[] = [
  { id: 'overview', icon: Activity, label: 'Overview' },
  { id: 'organisations', icon: Building2, label: 'Certifying bodies' },
  { id: 'resources', icon: ClipboardCheck, label: 'Regulatory resources' },
  { id: 'audit', icon: FileSearch, label: 'Audit search' },
  { id: 'operations', icon: Settings, label: 'Operations' },
  { id: 'support', icon: ShieldCheck, label: 'Support access' },
  { id: 'team', icon: Users, label: 'Administrators' },
];

async function api(path: string, data?: unknown, method = 'POST') {
  const response = await fetch('/api/v1/' + path, {
    method: data === undefined ? 'GET' : method,
    headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.detail || 'Request failed');
  return result;
}

function fmt(value: unknown) {
  return typeof value === 'number'
    ? value.toLocaleString()
    : String(value ?? '—');
}

export function PlatformWorkspace({
  actor,
  locale,
  setLocale,
  theme,
  setTheme,
  onLogout,
}: Props) {
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<any>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [invitationUrl, setInvitationUrl] = useState('');
  const [auditFilter, setAuditFilter] = useState('');
  const loadVersion = useRef(0);
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const sources: Record<Tab, string[]> = {
      overview: ['admin/overview'],
      organisations: ['admin/organisations', 'resources'],
      resources: ['resources'],
      audit: ['admin/audit-events'],
      operations: ['admin/overview', 'admin/job-runs'],
      support: ['admin/support'],
      team: ['memberships', 'invitations'],
    };
    const entries = await Promise.all(
      sources[tab].map(async (path) => [
        path,
        await api(
          path === 'admin/audit-events' && auditFilter
            ? `${path}?${auditFilter}`
            : path,
        ),
      ]),
    );
    if (version === loadVersion.current) setData(Object.fromEntries(entries));
  }, [tab, auditFilter]);
  useEffect(() => {
    setError('');
    setNotice('');
    void load().catch((e) => setError(e.message));
    return () => {
      loadVersion.current += 1;
    };
  }, [load]);
  async function run(
    action: () => Promise<unknown>,
    success = 'Saved.',
    reload = true,
  ) {
    setBusy(true);
    setError('');
    try {
      await action();
      if (reload) await load();
      setNotice(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  const submit =
    (
      action: (form: FormData) => Promise<unknown>,
      success?: string,
      reload = true,
    ) =>
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void run(() => action(form), success, reload);
    };
  async function loadMore(path: string) {
    const version = loadVersion.current;
    const cursor = data[path]?.nextCursor;
    if (!cursor) return;
    const query = new URLSearchParams(
      path === 'admin/audit-events' ? auditFilter : '',
    );
    query.set('cursor', cursor);
    const next = await api(`${path}?${query}`);
    if (version !== loadVersion.current) return;
    setData((old: any) =>
      old[path]?.nextCursor !== cursor
        ? old
        : {
            ...old,
            [path]: {
              ...next,
              items: [
                ...new Map(
                  [...old[path].items, ...next.items].map((item: any) => [
                    item.id,
                    item,
                  ]),
                ).values(),
              ],
            },
          },
    );
  }
  const overview = data['admin/overview'];
  const resources = data.resources || [];
  const activeDirectories = resources.filter(
    (r: any) => r.kind === 'DIRECTORY' && r.status === 'ACTIVE',
  );
  const releaseChecks = [
    ...(overview?.configuration || []),
    ...(overview?.releaseGates || []),
  ];
  const readyChecks = releaseChecks.filter((check: any) => check.pass).length;
  const releaseReadiness = releaseChecks.length
    ? Math.round((readyChecks / releaseChecks.length) * 100)
    : 0;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <img src="/mark.svg" alt="" />
          <span>
            Qeemah<span className="brand-light">Flow</span>
          </span>
        </a>
        <div className="workspace-switch">
          <span className="workspace-icon">
            <ShieldCheck size={20} />
          </span>
          <div>
            <strong>
              {tr('Administration workspace', 'مساحة عمل الإدارة')}
            </strong>
            <small>{actor.tenantName}</small>
          </div>
        </div>
        <div className="nav-label">{tr('PLATFORM', 'المنصة')}</div>
        <nav aria-label={tr('Administration navigation', 'تنقل الإدارة')}>
          {tabs.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              className={'nav-item ' + (tab === id ? 'active' : '')}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {tab === id && <span className="active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="profile" onClick={() => void onLogout()}>
            <span className="avatar">{actor.name[0]}</span>
            <span>
              <strong>{actor.name}</strong>
              <small>PLATFORM ADMIN</small>
            </span>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <span>{tr('Platform', 'المنصة')}</span>
            <strong>{tabs.find((item) => item.id === tab)?.label}</strong>
          </div>
          <div className="header-actions">
            <span className="demo-label">
              <span />
              {overview?.production
                ? tr('Production', 'الإنتاج')
                : tr('Local environment', 'بيئة محلية')}
            </span>
            <button
              className="icon-button theme-button"
              aria-label={
                theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              aria-pressed={theme === 'dark'}
              title={
                theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="language-button"
              onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
            >
              {locale === 'en' ? 'العربية' : 'English'}
            </button>
            <button
              className="icon-button"
              aria-label="Refresh"
              onClick={() => void load()}
            >
              <RefreshCw size={18} />
            </button>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="admin-main">
          <div className="page-heading admin-heading">
            <div>
              <div className="eyebrow">
                {tr(
                  'CONTROLLED PLATFORM OPERATIONS',
                  'عمليات المنصة الخاضعة للرقابة',
                )}
              </div>
              <h1>{tabs.find((item) => item.id === tab)?.label}</h1>
              <p>
                {tr(
                  'Administrative actions are recorded in the immutable audit trail.',
                  'تُسجل الإجراءات الإدارية في سجل التدقيق غير القابل للتغيير.',
                )}
              </p>
            </div>
            <div className="admin-heading-meta">
              <span className="admin-live-indicator">
                <span />
                {tr('Live control plane', 'لوحة تحكم مباشرة')}
              </span>
            </div>
          </div>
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
          {tab === 'overview' && overview && (
            <>
              <section className="admin-command-center">
                <div>
                  <span className="admin-overline">
                    {tr('PLATFORM POSTURE', 'حالة المنصة')}
                  </span>
                  <h2>
                    {releaseReadiness === 100
                      ? tr(
                          'Release controls are ready for review.',
                          'ضوابط الإصدار جاهزة للمراجعة.',
                        )
                      : tr(
                          'Keep release controls visible and actionable.',
                          'حافظ على وضوح ضوابط الإصدار وقابليتها للتنفيذ.',
                        )}
                  </h2>
                  <p>
                    {tr(
                      'Monitor operational readiness, reviewed resources and access requests from one auditable workspace.',
                      'راقب جاهزية العمليات والموارد المُراجعة وطلبات الوصول من مساحة عمل واحدة قابلة للتدقيق.',
                    )}
                  </p>
                </div>
                <div
                  className="admin-readiness-ring"
                  aria-label={`${releaseReadiness}% release readiness`}
                >
                  <strong>{releaseReadiness}%</strong>
                  <span>{tr('release readiness', 'جاهزية الإصدار')}</span>
                </div>
                <div className="admin-command-actions">
                  <button
                    className="button white"
                    onClick={() => setTab('resources')}
                  >
                    {tr('Review resources', 'مراجعة الموارد')}
                    <ArrowUpRight size={15} />
                  </button>
                  <button
                    className="text-button admin-quiet-action"
                    onClick={() => setTab('audit')}
                  >
                    {tr('Open audit search', 'فتح بحث التدقيق')}
                  </button>
                </div>
              </section>
              <section
                className="admin-metric-grid"
                aria-label={tr('Platform summary', 'ملخص المنصة')}
              >
                {overview.organisations.map((row: any) => (
                  <article className="admin-metric-card" key={row.kind}>
                    <span className="admin-metric-icon">
                      <Building2 size={18} />
                    </span>
                    <p>{row.kind.toLowerCase()}</p>
                    <strong>{fmt(row._count.id)}</strong>
                    <small>
                      {tr('registered workspaces', 'مساحات عمل مسجلة')}
                    </small>
                  </article>
                ))}
                <article className="admin-metric-card">
                  <span className="admin-metric-icon">
                    <Users size={18} />
                  </span>
                  <p>{tr('Active memberships', 'العضويات النشطة')}</p>
                  <strong>{fmt(overview.memberships)}</strong>
                  <small>
                    {tr('role-scoped identities', 'هويات حسب الدور')}
                  </small>
                </article>
                <article className="admin-metric-card attention">
                  <span className="admin-metric-icon">
                    <ShieldCheck size={18} />
                  </span>
                  <p>{tr('Support requests', 'طلبات الدعم')}</p>
                  <strong>{fmt(overview.pendingSupport)}</strong>
                  <small>
                    {tr('awaiting company approval', 'بانتظار موافقة الشركة')}
                  </small>
                </article>
              </section>
              <section className="admin-release-grid">
                <article className="panel workflow-panel admin-release-panel">
                  <div className="admin-section-header">
                    <div>
                      <span className="admin-overline">
                        {tr('RELEASE GATE', 'بوابة الإصدار')}
                      </span>
                      <h2>{tr('Configuration checks', 'فحوصات الإعداد')}</h2>
                    </div>
                    <span className="admin-check-total">
                      {readyChecks}/{releaseChecks.length}
                    </span>
                  </div>
                  <div className="admin-check-list">
                    {releaseChecks.map((check: any) => (
                      <div className="admin-check-row" key={check.id}>
                        {check.pass ? (
                          <CheckCircle2 size={18} />
                        ) : (
                          <CircleAlert size={18} />
                        )}
                        <div>
                          <strong>{check.id}</strong>
                          <small>
                            {check.pass
                              ? tr(
                                  'Ready for the configured environment',
                                  'جاهز للبيئة المُعدة',
                                )
                              : check.description}
                          </small>
                        </div>
                        <span
                          className={
                            check.pass
                              ? 'admin-status pass'
                              : 'admin-status pending'
                          }
                        >
                          {check.pass
                            ? tr('Ready', 'جاهز')
                            : tr('Action needed', 'يتطلب إجراء')}
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
                <aside className="admin-audit-card">
                  <Database size={20} />
                  <span className="admin-overline">
                    {tr('AUDIT INTEGRITY', 'سلامة التدقيق')}
                  </span>
                  <h2>
                    {tr(
                      'Every administrator action is accounted for.',
                      'يتم احتساب كل إجراء إداري.',
                    )}
                  </h2>
                  {overview.checkpoint ? (
                    <>
                      <strong>#{overview.checkpoint.sequence}</strong>
                      <p>
                        {tr('Latest checkpoint', 'أحدث نقطة تحقق')} ·{' '}
                        {new Date(overview.checkpoint.createdAt).toLocaleString(
                          locale,
                        )}
                      </p>
                    </>
                  ) : (
                    <p>
                      {tr(
                        'A checkpoint appears after the first audited event.',
                        'تظهر نقطة تحقق بعد أول حدث مُدقق.',
                      )}
                    </p>
                  )}
                  <button
                    className="text-button"
                    onClick={() => setTab('audit')}
                  >
                    {tr('Inspect audit trail', 'فحص سجل التدقيق')}{' '}
                    <ArrowUpRight size={14} />
                  </button>
                </aside>
              </section>
            </>
          )}
          {tab === 'organisations' && (
            <>
              <section className="panel workflow-panel">
                <h2>
                  {tr(
                    'Verified certifying body onboarding',
                    'إعداد جهة التصديق الموثقة',
                  )}
                </h2>
                <p>
                  {tr(
                    'Only a body in an active independently reviewed directory can be onboarded. The invited administrator must verify the invited email.',
                    'لا يمكن إعداد جهة إلا إذا وردت في دليل نشط تمت مراجعته بصورة مستقلة. يجب على المسؤول المدعو توثيق بريده الإلكتروني.',
                  )}
                </p>
                {activeDirectories.length ? (
                  <form
                    onSubmit={submit(
                      async (form) =>
                        api('admin/organisations', {
                          name: form.get('name'),
                          email: form.get('email'),
                          directoryResourceId: form.get('directoryResourceId'),
                          directoryBodyName: form.get('directoryBodyName'),
                          verificationReference: form.get(
                            'verificationReference',
                          ),
                        }),
                      tr(
                        'Organisation invitation created.',
                        'تم إنشاء دعوة المؤسسة.',
                      ),
                    )}
                  >
                    <label>
                      {tr('Workspace name', 'اسم مساحة العمل')}
                      <input name="name" required minLength={3} />
                    </label>
                    <label>
                      {tr('Administrator email', 'بريد المسؤول الإلكتروني')}
                      <input name="email" type="email" required />
                    </label>
                    <label>
                      {tr('Reviewed directory', 'الدليل المُراجع')}
                      <select name="directoryResourceId" required>
                        {activeDirectories.map((r: any) => (
                          <option key={r.id} value={r.id}>
                            {r.name} · {r.version}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr('Authorised body name', 'اسم الجهة المعتمدة')}
                      <input
                        name="directoryBodyName"
                        required
                        list="directory-bodies"
                      />
                      <datalist id="directory-bodies">
                        {activeDirectories.flatMap((r: any) =>
                          (r.metadata.bodies || []).map((body: any) => (
                            <option key={r.id + body.name} value={body.name} />
                          )),
                        )}
                      </datalist>
                    </label>
                    <label>
                      {tr('Verification reference', 'مرجع التحقق')}
                      <textarea
                        name="verificationReference"
                        required
                        minLength={10}
                      />
                    </label>
                    <button className="btn primary" disabled={busy}>
                      {tr('Create verified invitation', 'إنشاء دعوة موثقة')}
                    </button>
                  </form>
                ) : (
                  <p>
                    {tr(
                      'No active reviewed directory is available. Review and activate a directory snapshot first.',
                      'لا يتوفر دليل مراجع نشط. راجع وفعل لقطة دليل أولاً.',
                    )}
                  </p>
                )}
              </section>
              <section className="panel workflow-panel">
                <h2>{tr('Organisations', 'المؤسسات')}</h2>
                {
                  <PaginatedList
                    label="Organisations"
                    locale={locale}
                    resetKey={actor.id}
                    hasMore={!!data['admin/organisations']?.nextCursor}
                    onLoadMore={() => loadMore('admin/organisations')}
                  >
                    {(data['admin/organisations']?.items || []).map(
                      (org: any) => (
                        <div className="member-row" key={org.id}>
                          <strong>{org.name}</strong>
                          <span>
                            {org.kind} · {org._count.memberships}{' '}
                            {tr('members', 'أعضاء')}
                          </span>
                        </div>
                      ),
                    )}
                  </PaginatedList>
                }
              </section>
            </>
          )}
          {tab === 'resources' && (
            <section className="panel workflow-panel">
              <h2>
                {tr('Reviewed resource register', 'سجل الموارد المُراجع')}
              </h2>
              {
                <PaginatedList
                  label="Regulatory resources"
                  locale={locale}
                  resetKey={actor.id}
                >
                  {resources.map((resource: any) => (
                    <article className="member-row" key={resource.id}>
                      <div>
                        <strong>{resource.name}</strong>
                        <p>
                          {resource.kind} · {resource.version} ·{' '}
                          {resource.status}
                        </p>
                      </div>
                      <span>
                        {resource.approvals.length} {tr('reviews', 'مراجعات')}
                      </span>
                      {resource.status === 'DRAFT' && (
                        <div className="workflow-actions">
                          {resource.createdBy !== actor.id && (
                            <button
                              className="btn secondary"
                              disabled={busy}
                              onClick={() => {
                                const note = window.prompt(
                                  tr(
                                    'Review note (at least 20 characters)',
                                    'ملاحظة مراجعة (20 حرفاً على الأقل)',
                                  ),
                                );
                                if (note)
                                  void run(
                                    () =>
                                      api(
                                        `admin/resources/${resource.id}/approve`,
                                        { note },
                                      ),
                                    tr(
                                      'Review recorded.',
                                      'تم تسجيل المراجعة.',
                                    ),
                                  );
                              }}
                            >
                              {tr('Approve', 'اعتماد')}
                            </button>
                          )}
                          <button
                            className="btn secondary"
                            disabled={busy || resource.approvals.length < 2}
                            onClick={() =>
                              void run(
                                () =>
                                  api(
                                    `admin/resources/${resource.id}/activate`,
                                    {},
                                  ),
                                tr(
                                  'Reviewed version activated.',
                                  'تم تفعيل الإصدار المراجع.',
                                ),
                              )
                            }
                          >
                            {tr('Activate', 'تفعيل')}
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </PaginatedList>
              }
              <details>
                <summary>
                  {tr('Register a draft resource', 'تسجيل مورد مسودة')}
                </summary>
                <form
                  onSubmit={submit(
                    (form) =>
                      api('admin/resources', {
                        kind: form.get('kind'),
                        name: form.get('name'),
                        url: form.get('url'),
                        checksum: form.get('checksum'),
                        version: form.get('version'),
                        effectiveFrom: form.get('effectiveFrom'),
                        metadata: JSON.parse(String(form.get('metadata'))),
                      }),
                    tr('Draft resource registered.', 'تم تسجيل مورد المسودة.'),
                  )}
                >
                  <div className="workflow-grid">
                    <label>
                      {tr('Type', 'النوع')}
                      <select name="kind">
                        <option>GUIDELINE</option>
                        <option>DIRECTORY</option>
                        <option>FORMULA</option>
                      </select>
                    </label>
                    <label>
                      {tr('Name', 'الاسم')}
                      <input name="name" required minLength={3} />
                    </label>
                    <label>
                      {tr('Official HTTPS URL', 'رابط HTTPS رسمي')}
                      <input name="url" type="url" required />
                    </label>
                    <label>
                      SHA-256
                      <input name="checksum" required pattern="[a-f0-9]{64}" />
                    </label>
                    <label>
                      {tr('Version', 'الإصدار')}
                      <input name="version" required />
                    </label>
                    <label>
                      {tr('Effective from', 'ساري من')}
                      <input name="effectiveFrom" type="date" required />
                    </label>
                  </div>
                  <label>
                    {tr(
                      'Validated metadata JSON',
                      'بيانات JSON الوصفية المتحققة',
                    )}
                    <textarea
                      name="metadata"
                      required
                      rows={8}
                      placeholder={
                        '{"bodies":[{"name":"…","status":"AUTHORISED"}]}'
                      }
                    />
                  </label>
                  <button className="btn primary" disabled={busy}>
                    {tr('Save draft', 'حفظ المسودة')}
                  </button>
                </form>
              </details>
              <p>
                {tr(
                  'Directory snapshots need independently reviewed source data. Formula metadata must include the official workbook hash, parity fixtures, cell mappings and a named practitioner record before activation.',
                  'تحتاج لقطات الدليل إلى بيانات مصدر تمت مراجعتها بصورة مستقلة. يجب أن تتضمن بيانات المعادلة بصمة المصنف الرسمي واختبارات المطابقة وتعيينات الخلايا وسجل مختص محدد قبل التفعيل.',
                )}
              </p>
            </section>
          )}
          {tab === 'audit' && (
            <section className="panel workflow-panel">
              <h2>{tr('Platform audit search', 'بحث تدقيق المنصة')}</h2>
              <form
                onSubmit={submit(
                  async (form) => {
                    const query = new URLSearchParams();
                    for (const key of ['action', 'tenantId', 'actorId'])
                      if (form.get(key)) query.set(key, String(form.get(key)));
                    for (const key of ['from', 'to']) {
                      const value = form.get(key);
                      if (value)
                        query.set(key, new Date(String(value)).toISOString());
                    }
                    setAuditFilter(query.toString());
                  },
                  undefined,
                  false,
                )}
              >
                <div className="workflow-grid">
                  <label>
                    {tr('Action contains', 'الإجراء يتضمن')}
                    <input name="action" />
                  </label>
                  <label>
                    {tr('Tenant ID', 'معرف المستأجر')}
                    <input name="tenantId" />
                  </label>
                  <label>
                    {tr('Actor ID', 'معرف المنفذ')}
                    <input name="actorId" />
                  </label>
                  <label>
                    {tr('From', 'من')}
                    <input name="from" type="datetime-local" />
                  </label>
                  <label>
                    {tr('To', 'إلى')}
                    <input name="to" type="datetime-local" />
                  </label>
                </div>
                <button className="btn secondary" disabled={busy}>
                  {tr('Search', 'بحث')}
                </button>
              </form>
              {
                <PaginatedList
                  label="Audit events"
                  locale={locale}
                  resetKey={`${actor.id}-${auditFilter}`}
                  hasMore={!!data['admin/audit-events']?.nextCursor}
                  onLoadMore={() => loadMore('admin/audit-events')}
                >
                  {(data['admin/audit-events']?.items || []).map(
                    (event: any) => (
                      <article className="member-row" key={event.id}>
                        <div>
                          <strong>{event.action}</strong>
                          <p>
                            {new Date(event.createdAt).toLocaleString(locale)} ·{' '}
                            {event.tenantId}
                          </p>
                        </div>
                        <code>{event.hash.slice(0, 16)}…</code>
                      </article>
                    ),
                  )}
                </PaginatedList>
              }
            </section>
          )}
          {tab === 'operations' && (
            <section className="panel workflow-panel">
              <h2>
                {tr('Document processing recovery', 'استرداد معالجة المستندات')}
              </h2>
              <p>
                {tr(
                  'Only failed, retained documents in an unlocked case can be retried. Every retry requires a reason and is audited.',
                  'يمكن إعادة محاولة المستندات الفاشلة والمحتفظ بها فقط في ملف غير مقفل. تتطلب كل إعادة محاولة سبباً وتُسجل في التدقيق.',
                )}
              </p>
              {
                <PaginatedList
                  label="Processing jobs"
                  locale={locale}
                  resetKey={actor.id}
                  hasMore={!!data['admin/job-runs']?.nextCursor}
                  onLoadMore={() => loadMore('admin/job-runs')}
                >
                  {(data['admin/job-runs']?.items || []).map((job: any) => (
                    <article className="member-row" key={job.id}>
                      <div>
                        <strong>{job.status}</strong>
                        <p>
                          {job.documentId} · {job.attempts}{' '}
                          {tr('attempts', 'محاولات')}
                        </p>
                      </div>
                      {job.status === 'FAILED' && (
                        <button
                          className="btn secondary"
                          disabled={busy}
                          onClick={() => {
                            const reason = window.prompt(
                              tr(
                                'Reason for retry (at least 10 characters)',
                                'سبب إعادة المحاولة (10 أحرف على الأقل)',
                              ),
                            );
                            if (reason)
                              void run(
                                () =>
                                  api('admin/jobs/' + job.id + '/retry', {
                                    reason,
                                  }),
                                tr(
                                  'Job queued for retry.',
                                  'تمت إضافة المهمة لإعادة المحاولة.',
                                ),
                              );
                          }}
                        >
                          {tr('Retry', 'إعادة المحاولة')}
                        </button>
                      )}
                    </article>
                  ))}
                </PaginatedList>
              }
            </section>
          )}
          {tab === 'support' && (
            <section className="panel workflow-panel">
              <h2>
                {tr('Owner-approved support access', 'وصول دعم بموافقة المالك')}
              </h2>
              <p>
                {tr(
                  'Enter a case ID supplied by the company. QeemahFlow cannot browse company cases. A separate company owner must approve before this read-only access becomes active.',
                  'أدخل معرف ملف قدمته الشركة. لا تستطيع المنصة استعراض ملفات الشركات. يجب أن يوافق مالك شركة منفصل قبل تفعيل الوصول للقراءة فقط.',
                )}
              </p>
              <form
                onSubmit={submit(
                  (form) =>
                    api('admin/support', {
                      caseId: form.get('caseId'),
                      reason: form.get('reason'),
                      hours: Number(form.get('hours')),
                    }),
                  tr(
                    'Support request sent to the company owner.',
                    'أُرسل طلب الدعم إلى مالك الشركة.',
                  ),
                )}
              >
                <label>
                  {tr('Case ID', 'معرف الملف')}
                  <input name="caseId" required />
                </label>
                <label>
                  {tr('Reason', 'السبب')}
                  <textarea name="reason" required minLength={10} />
                </label>
                <label>
                  {tr('Maximum hours', 'الحد الأقصى للساعات')}
                  <input
                    name="hours"
                    type="number"
                    min="1"
                    max="24"
                    defaultValue="4"
                    required
                  />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Request support access', 'طلب وصول الدعم')}
                </button>
              </form>
              {
                <PaginatedList
                  label="Support requests"
                  locale={locale}
                  resetKey={actor.id}
                  hasMore={!!data['admin/support']?.nextCursor}
                  onLoadMore={() => loadMore('admin/support')}
                >
                  {(data['admin/support']?.items || []).map((grant: any) => (
                    <article className="member-row" key={grant.id}>
                      <div>
                        <strong>{grant.status}</strong>
                        <p>
                          {grant.caseId} ·{' '}
                          {new Date(grant.expiresAt).toLocaleString(locale)}
                        </p>
                      </div>
                      {grant.status === 'ACTIVE' && (
                        <a
                          className="btn secondary"
                          href={'/api/v1/admin/support/' + grant.id + '/case'}
                        >
                          {tr('View case record', 'عرض سجل الملف')}
                        </a>
                      )}
                    </article>
                  ))}
                </PaginatedList>
              }
            </section>
          )}
          {tab === 'team' && (
            <section className="panel workflow-panel">
              <h2>{tr('Platform administrators', 'مسؤولو المنصة')}</h2>
              {
                <PaginatedList
                  label="Administrators"
                  locale={locale}
                  resetKey={actor.id}
                >
                  {(data.memberships || []).map((member: any) => (
                    <div className="member-row" key={member.id}>
                      <strong>{member.name}</strong>
                      <span>
                        {member.email ||
                          tr(
                            'Verified identity pending',
                            'بانتظار هوية موثقة',
                          )}{' '}
                        · {member.role}
                      </span>
                    </div>
                  ))}
                </PaginatedList>
              }
              <form
                onSubmit={submit(
                  async (form) => {
                    const result = await api('invitations', {
                      email: form.get('email'),
                      role: 'PLATFORM_ADMIN',
                    });
                    setInvitationUrl(result.acceptUrl);
                  },
                  tr(
                    'Administrator invitation created.',
                    'تم إنشاء دعوة المسؤول.',
                  ),
                )}
              >
                <label>
                  {tr('Verified administrator email', 'بريد المسؤول الموثق')}
                  <input name="email" type="email" required />
                </label>
                <button className="btn primary" disabled={busy}>
                  {tr('Create administrator invitation', 'إنشاء دعوة مسؤول')}
                </button>
              </form>
              {invitationUrl && (
                <label>
                  {tr('Private invitation link', 'رابط الدعوة الخاص')}
                  <input
                    readOnly
                    value={invitationUrl}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </label>
              )}
              <p>
                {tr(
                  'At least one platform administrator is always retained.',
                  'يحتفظ النظام دائماً بمسؤول منصة واحد على الأقل.',
                )}
              </p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
