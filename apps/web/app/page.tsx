'use client';
import { PaginatedList, PaginatedTable } from './collections';
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  ArrowUpRight,
  ArrowRight,
  Plus,
  ChevronDown,
  Check,
  CheckCheck,
  FileText,
  FolderOpen,
  LayoutDashboard,
  ShieldCheck,
  Sparkles,
  Building2,
  Globe2,
  Search,
  Bell,
  CircleHelp,
  LogOut,
  LockKeyhole,
  Upload,
  Download,
  ExternalLink,
  X,
  AlertCircle,
  CheckCircle2,
  Layers3,
  History,
  ListChecks,
  MessageSquare,
  RefreshCw,
  Menu,
  Leaf,
  Users,
  Landmark,
  ChevronRight,
  Moon,
  Sun,
} from 'lucide-react';
import { messages, translate, type Locale } from '@qeemah/i18n';
import { Workflows } from './workflows';
import { DemoJourney } from './demo-journey';
import { PublishedDirectory } from './published-directory';
import { PlatformWorkspace } from './platform-workspace';
import { emirates, ruleSet } from '@qeemah/contracts';
type View =
  | 'overview'
  | 'documents'
  | 'review'
  | 'validation'
  | 'scenarios'
  | 'collaboration'
  | 'certificates'
  | 'activity'
  | 'resources'
  | 'entities'
  | 'imports'
  | 'approvals'
  | 'team'
  | 'notifications'
  | 'controls';
const nav: { key: View; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', icon: LayoutDashboard },
  { key: 'documents', icon: FolderOpen },
  { key: 'review', icon: ListChecks },
  { key: 'validation', icon: ShieldCheck },
  { key: 'scenarios', icon: Sparkles },
  { key: 'collaboration', icon: Users },
  { key: 'certificates', icon: FileText },
  { key: 'imports', icon: Layers3 },
  { key: 'approvals', icon: CheckCheck },
  { key: 'team', icon: Users },
  { key: 'notifications', icon: Bell },
  { key: 'controls', icon: LockKeyhole },
];
async function request(path: string, options: RequestInit = {}) {
  const response = await fetch('/api/v1/' + path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    throw new Error(problem.detail || 'Unable to complete request');
  }
  return response.json();
}
const post = (path: string, data: unknown = {}) =>
  request(path, { method: 'POST', body: JSON.stringify(data) });
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={onClose} aria-labelledby="modal-title">
      <div className="modal-heading">
        <h2 id="modal-title">{title}</h2>
        <button
          className="icon-button"
          aria-label="Close / إغلاق"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={'badge ' + tone}>
      <span className="badge-dot" />
      {children}
    </span>
  );
}
function Empty({
  icon: Icon = FolderOpen,
  title,
  description,
  children,
}: {
  icon?: typeof FolderOpen;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={28} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export default function Page() {
  const [authConfig, setAuthConfig] = useState<any>(null);
  const [locale, setLocale] = useState<Locale>('en');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    typeof window !== 'undefined' &&
    localStorage.getItem('qf-theme') === 'light'
      ? 'light'
      : 'dark',
  );
  const tr = (en: string, ar: string) => (locale === 'en' ? en : ar);
  const t = (key: keyof typeof messages.en) => translate(locale, key);
  const [me, setMe] = useState<any>(null),
    [personas, setPersonas] = useState<any[]>([]),
    [cases, setCases] = useState<any[]>([]),
    [entities, setEntities] = useState<any[]>([]),
    [caseId, setCaseId] = useState(''),
    [view, setView] = useState<View>('overview'),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [modal, setModal] = useState(''),
    [mobileNav, setMobileNav] = useState(false),
    [audit, setAudit] = useState<any[]>([]),
    [auditMore, setAuditMore] = useState(false),
    [directory, setDirectory] = useState<any>(null),
    [filter, setFilter] = useState(''),
    [selectedRequirement, setSelectedRequirement] = useState('afs'),
    [selectedField, setSelectedField] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const current = cases.find((c) => c.id === caseId) || cases[0];
  const isCompany = me?.kind === 'COMPANY';
  const isCB = me?.kind === 'CB';
  const workspaceTitle = isCB
    ? tr('Certifying body workspace', 'مساحة عمل جهة التصديق')
    : me?.kind === 'PLATFORM'
      ? tr('Administration workspace', 'مساحة عمل الإدارة')
      : tr('Company workspace', 'مساحة عمل الشركة');
  const viewLabel = (key: View) =>
    isCB && key === 'collaboration'
      ? tr('Engagements & queries', 'التكليفات والاستفسارات')
      : isCB && key === 'imports'
        ? tr('Evidence viewer', 'معاينة المستندات')
        : t(key);
  const canWrite = isCompany && ['OWNER', 'PREPARER'].includes(me?.role);
  const canReview = isCompany && ['OWNER', 'REVIEWER'].includes(me?.role);
  const canShare = isCompany && ['OWNER', 'SIGNATORY'].includes(me?.role);
  const navigate = (v: View) => {
    setView(v);
    setMobileNav(false);
    setFilter('');
    window.history.pushState(null, '', `?view=${v}`);
  };
  const refresh = useCallback(async () => {
    const [c, e] = await Promise.all([
      request('icv-cases'),
      request('entities'),
    ]);
    setCases(c);
    setEntities(e);
    return c;
  }, []);
  useEffect(() => {
    const loc = localStorage.getItem('qf-locale');
    if (loc === 'ar') setLocale('ar');
    const initial = new URLSearchParams(window.location.search).get(
      'view',
    ) as View;
    if (
      [...nav.map((n) => n.key), 'activity', 'resources', 'entities'].includes(
        initial,
      )
    )
      setView(initial);
    const onPop = () =>
      setView(
        (new URLSearchParams(window.location.search).get('view') ||
          'overview') as View,
      );
    window.addEventListener('popstate', onPop);
    void request('auth/configuration')
      .then(setAuthConfig)
      .catch(() => {});
    void request('auth/me')
      .then(async (user) => {
        setMe(user);
        if (!user.termsRequired) await refresh();
      })
      .catch(async () => {
        const data = await request('auth/demo-personas');
        setPersonas(data.personas);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    return () => window.removeEventListener('popstate', onPop);
  }, [refresh]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('qf-locale', locale);
  }, [locale]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('qf-theme', theme);
  }, [theme]);
  useEffect(() => {
    if (isCB && ['entities', 'scenarios'].includes(view)) {
      setView('overview');
      window.history.replaceState(null, '', '?view=overview');
    }
  }, [isCB, view]);
  useEffect(() => {
    if (!current || !me) return;
    let cancelled = false;
    if (view === 'activity') {
      setAudit([]);
      setAuditMore(false);
      void request(`icv-cases/${current.id}/audit-events`)
        .then((rows) => {
          if (!cancelled) {
            setAudit(rows);
            setAuditMore(rows.length === 200);
          }
        })
        .catch((e) => {
          if (!cancelled) setError(e.message);
        });
    }
    if (view === 'collaboration')
      void request('certifying-bodies')
        .then(setDirectory)
        .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [view, current?.id, me, current?.version]);
  async function loadMoreActivity() {
    const cursor = audit.at(-1)?.id;
    if (!cursor || !current) return;
    const rows = await request(
      `icv-cases/${current.id}/audit-events?cursor=${encodeURIComponent(cursor)}`,
    );
    setAudit((old) => (old.at(-1)?.id === cursor ? [...old, ...rows] : old));
    setAuditMore(rows.length === 200);
  }
  useEffect(() => {
    if (
      !cases.some((c) =>
        c.documents.some((d: any) => d.status === 'PROCESSING'),
      )
    )
      return;
    const timer = setInterval(() => void refresh().catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [cases, refresh]);
  async function act(fn: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      await refresh();
      setNotice(success || tr('Changes saved.', 'تم حفظ التغييرات.'));
      setModal('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function signIn(id: string) {
    setBusy(true);
    setError('');
    try {
      await post('auth/demo-session', { membershipId: id });
      setMe(await request('auth/me'));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function formData(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return Object.fromEntries(new FormData(event.currentTarget));
  }
  const langButton = (
    <button
      className="language-button"
      onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
    >
      <Globe2 size={17} />
      {locale === 'en' ? 'العربية' : 'English'}
    </button>
  );
  const themeButton = (
    <button
      className="icon-button theme-button"
      aria-label={
        theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
      }
      aria-pressed={theme === 'dark'}
      title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() =>
        setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
      }
    >
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
  if (loading)
    return (
      <div className="loading">
        <img src="/mark.svg" width="48" height="48" alt="" />
        <p>{t('loading')}</p>
      </div>
    );
  if (me?.termsRequired)
    return (
      <main className="landing">
        <header>
          <a className="brand" href="/">
            QeemahFlow
          </a>
          {langButton}
        </header>
        <section
          className="panel"
          style={{ maxWidth: 760, margin: '3rem auto', padding: '2rem' }}
        >
          <h1>
            {tr(
              'Before you enter your workspace',
              'قبل الدخول إلى مساحة العمل',
            )}
          </h1>
          <p>
            {tr(
              'This is an independent local proof of concept. Use fictional data only. Estimated results require verification by an authorised Certifying Body; QeemahFlow does not issue certificates.',
              'هذا نموذج أولي محلي مستقل. استخدم بيانات افتراضية فقط. تتطلب النتائج التقديرية التحقق من جهة تصديق معتمدة؛ ولا تصدر المنصة شهادات.',
            )}
          </p>
          <p>
            {tr(
              'Documents are processed locally and material values require human approval. Customer data is not used to train models. Production terms and the privacy notice require legal review before customer use.',
              'تُعالج المستندات محلياً وتتطلب القيم الجوهرية موافقة بشرية. لا تُستخدم بيانات العملاء لتدريب النماذج. تتطلب شروط الإنتاج وإشعار الخصوصية مراجعة قانونية قبل استخدام بيانات العملاء.',
            )}
          </p>
          <a href={authConfig?.termsUrl || '/about'}>
            {tr(
              'Read the platform and privacy information',
              'اقرأ معلومات المنصة والخصوصية',
            )}
          </a>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void act(async () => {
                const config =
                  authConfig || (await request('auth/configuration'));
                await post('auth/terms', {
                  accepted: true,
                  version: config.termsVersion,
                });
                setMe(await request('auth/me'));
              });
            }}
          >
            <label>
              <input type="checkbox" required name="accepted" />{' '}
              {tr(
                `I understand and accept the platform conditions (version ${authConfig?.termsVersion || '2026-09-09'}).`,
                `أفهم وأوافق على شروط المنصة (الإصدار ${authConfig?.termsVersion || '2026-09-09'}).`,
              )}
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="btn" disabled={busy}>
              {tr('Accept and continue', 'الموافقة والمتابعة')}
            </button>
          </form>
        </section>
      </main>
    );
  if (!me)
    return (
      <main className="landing">
        <header>
          <a className="brand" href="/">
            <img src="/mark.svg" alt="" />
            <span>
              Qeemah<span className="brand-light">Flow</span>
            </span>
          </a>
          <div className="header-actions">
            {langButton}
            <Badge tone="sand">
              {tr('LOCAL PROOF OF CONCEPT', 'نموذج أولي محلي')}
            </Badge>
          </div>
        </header>
        <div className="landing-grid">
          <section>
            <div className="eyebrow">
              <span />
              {tr('EVIDENCE. CLARITY. CONFIDENCE.', 'مستندات. وضوح. ثقة.')}
            </div>
            <h1>
              {tr('Your value.', 'قيمتك.')}
              <br />
              <em>{tr('Clearly evidenced.', 'موثقة بوضوح.')}</em>
            </h1>
            <p>
              {tr(
                'A calmer, more connected way to prepare your National ICV submission. Bring your documents, data and certifying body into one clear workspace.',
                'طريقة أكثر وضوحاً وترابطاً لإعداد ملف القيمة الوطنية المضافة. اجمع مستنداتك وبياناتك وجهة التصديق في مساحة عمل واحدة.',
              )}
            </p>
            <a className="btn secondary" href="/landing.html">
              {tr('Explore the product overview', 'استكشف نظرة عامة على المنتج')}
              <ArrowUpRight size={16} />
            </a>
            <div className="landing-points">
              {[
                [FolderOpen, 'Evidence in one place', 'مستندات في مكان واحد'],
                [
                  ShieldCheck,
                  'Every figure, traceable',
                  'كل قيمة مرتبطة بمصدر',
                ],
                [Users, 'Built for collaboration', 'مصمم للتعاون'],
              ].map(([Icon, en, ar]: any) => (
                <div key={en}>
                  <Icon size={20} />
                  {tr(en, ar)}
                </div>
              ))}
            </div>
            <div className="independent-note">
              <LockKeyhole size={17} />
              {tr(
                'Independent preparation platform. Official certification stays with authorised Certifying Bodies through MoIAT.',
                'منصة مستقلة للإعداد. يتم التصديق الرسمي بواسطة جهات التصديق المعتمدة عبر منصة الوزارة.',
              )}
            </div>
          </section>
          <section className="signin-card">
            <div className="eyebrow">
              {tr('EXPLORE THE WORKSPACE', 'استكشف مساحة العمل')}
            </div>
            <h2>{tr('Make yourself at home.', 'مرحباً بك في مساحة عملك.')}</h2>
            <p>
              {tr(
                'Choose a fictional user to try the local POC. Demo access is for synthetic data only.',
                'اختر مستخدماً افتراضياً لتجربة النموذج المحلي. الوصول التجريبي مخصص للبيانات الاصطناعية فقط.',
              )}
            </p>
            {error && (
              <div role="alert" className="alert error">
                {error}
              </div>
            )}
            {authConfig?.oidcEnabled && (
              <div className="workflow-actions">
                <a className="btn primary" href={authConfig.loginUrl}>
                  {tr('Sign in securely', 'تسجيل دخول آمن')}
                </a>
                <a className="btn secondary" href={authConfig.registrationUrl}>
                  {tr('Create account', 'إنشاء حساب')}
                </a>
              </div>
            )}
            <div className="persona-list">
              {personas.map((p) => (
                <button
                  disabled={busy}
                  key={p.id}
                  onClick={() => void signIn(p.id)}
                >
                  <span className="avatar">
                    {p.name
                      .split(' ')
                      .map((s: string) => s[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.role.replaceAll('_', ' ')} · {p.tenant.kind}
                    </small>
                  </span>
                  <ArrowUpRight size={18} />
                </button>
              ))}
            </div>
            {!personas.length && (
              <p>
                {tr(
                  'Demo access is disabled. Configure your identity provider to continue.',
                  'الوصول التجريبي معطل. يرجى إعداد مزود الهوية للمتابعة.',
                )}
              </p>
            )}
            <small className="signin-footer">
              {tr(
                'No UAE Pass or government account required for this demo.',
                'لا يلزم حساب هوية رقمية أو حساب حكومي لهذه التجربة.',
              )}
            </small>
          </section>
        </div>
        <footer>
          <a href="/about">
            {tr(
              'How it works · Security · Privacy · Contact',
              'كيف تعمل · الأمان · الخصوصية · التواصل',
            )}
          </a>
          <br />© 2026 QeemahFlow ·{' '}
          {tr(
            'From evidence to ICV readiness.',
            'من المستندات إلى الجاهزية للقيمة الوطنية المضافة.',
          )}
        </footer>
      </main>
    );
  if (me.kind === 'PLATFORM')
    return (
      <PlatformWorkspace
        actor={me}
        locale={locale}
        setLocale={setLocale}
        theme={theme}
        setTheme={setTheme}
        onLogout={async () => {
          await post('auth/logout');
          window.location.assign('/');
        }}
      />
    );
  const latest = (key: string) =>
    current?.documents.find((d: any) => d.requirementKey === key);
  const required = current?.requirements.filter((r: any) => r.required) || [];
  const uploaded = required.filter((r: any) =>
    ['VALID', 'NEEDS_HUMAN_REVIEW', 'UPLOADED'].includes(latest(r.key)?.status),
  ).length;
  const readiness = required.length
    ? Math.round((uploaded / required.length) * 100)
    : 0;
  const pending =
    current?.fields.filter((f: any) => f.status === 'PROPOSED').length || 0;
  const blockers =
    current?.validation?.findings.filter((f: any) => f.outcome === 'FAIL')
      .length || 0;
  const statusLabel = (s: string) =>
    ({
      DRAFT: tr('Draft', 'مسودة'),
      COLLECTING: tr('Collecting evidence', 'جمع المستندات'),
      EXTRACTION_REVIEW: t('review'),
      VALIDATION: t('validation'),
      PROCESSING: t('processing'),
      NEEDS_HUMAN_REVIEW: t('reviewNeeded'),
      PROCESSING_FAILED: tr('Processing failed', 'فشلت المعالجة'),
      QUARANTINED: tr('Quarantined', 'معزول'),
      PROPOSED: tr('Awaiting review', 'بانتظار المراجعة'),
      APPROVED: t('approved'),
      REJECTED: t('rejected'),
      VALID: tr('Valid', 'صالح'),
      INVITED: tr('Invited', 'تمت الدعوة'),
      ACTIVE: tr('Active', 'نشط'),
      REVOKED: tr('Access revoked', 'تم إلغاء الوصول'),
      OPEN: tr('Open', 'مفتوح'),
      ANSWERED: tr('Answered', 'تم الرد'),
      RESOLVED: tr('Resolved', 'تم الحل'),
    })[s] || s;
  async function uploadFile(file: File) {
    if (!current) return;
    await act(
      async () => {
        const data = new FormData();
        data.set('file', file);
        data.set('requirementKey', selectedRequirement);
        await request(`icv-cases/${current.id}/documents`, {
          method: 'POST',
          body: data,
        });
      },
      tr(
        'Evidence uploaded. Local scanning and processing are queued.',
        'تم رفع المستند. الفحص والمعالجة المحلية في قائمة الانتظار.',
      ),
    );
  }
  const downloadPack = () => {
    window.location.assign(`/api/v1/icv-cases/${current.id}/exports`);
  };
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        {tr('Skip to content', 'انتقل إلى المحتوى')}
      </a>
      <aside className={'sidebar ' + (mobileNav ? 'mobile-open' : '')}>
        <a className="brand" href="/">
          <img src="/mark.svg" alt="" />
          <span>
            Qeemah<span className="brand-light">Flow</span>
          </span>
        </a>
        <div className="workspace-switch">
          <span className="workspace-icon">
            <Building2 size={20} />
          </span>
          <div>
            <strong>{workspaceTitle}</strong>
            <small>{me.tenantName.split(' · ')[0]}</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">{tr('YOUR WORKSPACE', 'مساحة عملك')}</div>
        <nav aria-label={tr('Main navigation', 'التنقل الرئيسي')}>
          {nav
            .filter(({ key }) => !isCB || key !== 'scenarios')
            .map(({ key, icon: Icon }) => (
              <button
                key={key}
                className={'nav-item ' + (view === key ? 'active' : '')}
                aria-current={view === key ? 'page' : undefined}
                onClick={() => navigate(key)}
              >
                <Icon size={19} />
                <span>{viewLabel(key)}</span>
                {key === 'review' && pending > 0 && (
                  <span className="nav-count">{pending}</span>
                )}
                {view === key && <span className="active-dot" />}
              </button>
            ))}
        </nav>
        <div className="nav-label second">{tr('MANAGE', 'الإدارة')}</div>
        {[
          { key: 'entities' as View, icon: Building2 },
          { key: 'activity' as View, icon: History },
          { key: 'resources' as View, icon: Layers3 },
        ]
          .filter(({ key }) => isCompany || key !== 'entities')
          .map(({ key, icon: Icon }) => (
            <button
              key={key}
              className={'nav-item ' + (view === key ? 'active' : '')}
              onClick={() => navigate(key)}
            >
              <Icon size={19} />
              <span>{viewLabel(key)}</span>
            </button>
          ))}
        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon">
              <CircleHelp size={19} />
            </span>
            <strong>{tr('A little guidance?', 'هل تحتاج إلى إرشادات؟')}</strong>
            <p>
              {tr(
                'Find the rules behind your next step.',
                'اطّلع على القواعد التي توجّه خطوتك التالية.',
              )}
            </p>
            <button onClick={() => navigate('resources')}>
              {tr('Explore resources', 'استكشف المراجع')}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <button
            className="profile"
            onClick={() =>
              void act(async () => {
                await post('auth/logout');
                window.location.assign('/');
              })
            }
          >
            <span className="avatar">
              {me.name
                .split(' ')
                .map((s: string) => s[0])
                .slice(0, 2)
                .join('')}
            </span>
            <span>
              <strong>{me.name}</strong>
              <small>
                {tr('Demo', 'تجريبي')} · {me.role}
              </small>
            </span>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label={tr('Open navigation', 'فتح التنقل')}
              onClick={() => setMobileNav(!mobileNav)}
            >
              <Menu size={21} />
            </button>
            <span>{tr('Workspace', 'مساحة العمل')}</span>
            <ChevronRight size={14} />
            <strong>{viewLabel(view)}</strong>
          </div>
          <div className="header-actions">
            <span className="demo-label">
              <span />
              {tr('POC environment', 'بيئة تجريبية')}
            </span>
            {themeButton}
            {langButton}
            <span className="header-divider" />
            <button
              className="icon-button"
              aria-label={tr('View activity', 'عرض النشاط')}
              onClick={() => navigate('activity')}
            >
              <Bell size={19} />
            </button>
            <span className="avatar small">{me.name[0]}</span>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {tr('YOUR ICV, WITH CLARITY', 'قيمة وطنية مضافة بكل وضوح')}
              </div>
              <h1>
                {view === 'overview'
                  ? isCB
                    ? tr('Certifying body overview', 'نظرة عامة لجهة التصديق')
                    : tr('Workspace overview', 'نظرة عامة على مساحة العمل')
                  : viewLabel(view)}
              </h1>
              <p>
                {view === 'overview'
                  ? isCB
                    ? tr(
                        'Review company invitations, shared evidence and outstanding queries.',
                        'راجع دعوات الشركات والمستندات المشتركة والاستفسارات المفتوحة.',
                      )
                    : tr(
                        'Every document. Every detail. One step closer to ready.',
                        'كل مستند. كل تفصيل. خطوة أقرب إلى الجاهزية.',
                      )
                  : tr(
                      'A clear view of your evidence and the next step.',
                      'رؤية واضحة لمستنداتك والخطوة التالية.',
                    )}
              </p>
            </div>
            {canWrite && (
              <button
                className="button primary"
                onClick={() => setModal('case')}
              >
                <Plus size={18} />
                {t('newCase')}
              </button>
            )}
          </div>
          {error && (
            <div className="alert error" role="alert">
              <AlertCircle size={19} />
              <span>
                {locale === 'ar' ? 'تعذر إكمال الطلب: ' : ''}
                {error}
              </span>
              <button
                className="icon-button"
                aria-label={t('close')}
                onClick={() => setError('')}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert success" role="status">
              <CheckCircle2 size={18} />
              {notice}
              <button
                className="icon-button"
                aria-label={t('close')}
                onClick={() => setNotice('')}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {cases.length > 0 && (
            <div className="case-context">
              <div className="case-company">
                <span className="entity-icon">
                  <Building2 size={21} />
                </span>
                <div>
                  <label className="sr-only" htmlFor="case-select">
                    {tr('Active case', 'الملف الحالي')}
                  </label>
                  <select
                    id="case-select"
                    value={current?.id || ''}
                    onChange={(e) => setCaseId(e.target.value)}
                  >
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.entity.name} · FY {c.periodEnd.slice(0, 4)}
                      </option>
                    ))}
                  </select>
                  <small>
                    {current.entity.emirate} <span>·</span>{' '}
                    {tr(
                      current.entity.companyType === 'SERVICE_PROVIDER'
                        ? 'Service provider'
                        : 'Goods manufacturer',
                      current.entity.companyType === 'SERVICE_PROVIDER'
                        ? 'مزود خدمات'
                        : 'مصنّع سلع',
                    )}{' '}
                    <span>·</span> {current.entity.licence}
                  </small>
                </div>
              </div>
              <div className="case-context-end">
                <span className="period-label">
                  {tr('Reporting period', 'الفترة المالية')}{' '}
                  <strong>{current.periodEnd.slice(0, 4)}</strong>
                </span>
                <Badge tone="sand">{statusLabel(current.status)}</Badge>
              </div>
            </div>
          )}
          {[
            'imports',
            'scenarios',
            'approvals',
            'team',
            'notifications',
            'controls',
            'resources',
          ].includes(view) && (
            <Workflows
              view={view}
              actor={me}
              current={current}
              locale={locale}
              refresh={refresh}
            />
          )}
          {view === 'certificates' && me.demo && current && (
            <DemoJourney c={current} actor={me} refresh={refresh} />
          )}
          {view === 'collaboration' && <PublishedDirectory locale={locale} />}
          {view === 'overview' && isCB && (
            <>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>
                      {tr('Shared company cases', 'ملفات الشركات المشتركة')}
                    </h2>
                    <p>
                      {tr(
                        'Only cases authorised for your certifying body and reviewer assignment appear here.',
                        'تظهر هنا فقط الملفات المصرح بها لجهة التصديق والمخصصة لمراجعتك.',
                      )}
                    </p>
                  </div>
                  <Badge tone="teal">{cases.length}</Badge>
                </div>
                {cases.length ? (
                  <PaginatedList
                    label="Shared cases"
                    locale={locale}
                    resetKey={`${me?.id}-${current?.id || ''}`}
                  >
                    {cases.map((c) => {
                      const engagement = c.engagements.find(
                        (e: any) =>
                          e.cbTenantId === me.tenantId &&
                          ['INVITED', 'ACTIVE'].includes(e.status),
                      );
                      const queries = c.queries.filter(
                        (q: any) => q.status !== 'RESOLVED',
                      ).length;
                      return (
                        <article className="entity-row" key={c.id}>
                          <span className="entity-icon">
                            <Building2 size={22} />
                          </span>
                          <div>
                            <h3>{c.entity.name}</h3>
                            <p>
                              {tr('Reporting period', 'الفترة المالية')}:{' '}
                              {c.periodStart} — {c.periodEnd}
                            </p>
                            <p>
                              {tr('Open queries', 'الاستفسارات المفتوحة')}:{' '}
                              {queries}
                            </p>
                            <Badge
                              tone={
                                engagement?.status === 'INVITED'
                                  ? 'sand'
                                  : 'teal'
                              }
                            >
                              {statusLabel(engagement?.status || c.status)}
                            </Badge>
                          </div>
                          <button
                            className="button secondary"
                            onClick={() => {
                              setCaseId(c.id);
                              navigate('collaboration');
                            }}
                          >
                            {engagement?.status === 'INVITED'
                              ? tr('Review invitation', 'مراجعة الدعوة')
                              : tr('Open review', 'فتح المراجعة')}
                            <ArrowUpRight size={16} />
                          </button>
                        </article>
                      );
                    })}
                  </PaginatedList>
                ) : (
                  <Empty
                    icon={Users}
                    title={tr(
                      'No shared cases yet',
                      'لا توجد ملفات مشتركة بعد',
                    )}
                    description={tr(
                      'A company must grant your certifying body access before a case appears here. Your CB administrator can assign engagements to reviewers.',
                      'يجب أن تمنح الشركة جهة التصديق صلاحية الوصول قبل ظهور الملف هنا. يمكن لمسؤول جهة التصديق تعيين المراجعين للتكليفات.',
                    )}
                  />
                )}
              </section>
              <div className="alert sand">
                {tr(
                  'Record your preparation review here. Official approval and certificate issuance take place through the MoIAT ICV Platform.',
                  'سجّل مراجعة ملف الإعداد هنا. تتم الموافقة الرسمية وإصدار الشهادة عبر منصة القيمة الوطنية التابعة للوزارة.',
                )}
              </div>
            </>
          )}
          {view === 'overview' && !isCB && (
            <>
              {current ? (
                <>
                  <section className="hero-card">
                    <div className="hero-copy">
                      <Badge tone="hero">
                        <span className="pulse" />
                        {tr('LET’S MAKE PROGRESS', 'لنحقق التقدم')}
                      </Badge>
                      <h2>
                        {tr('Good evidence.', 'مستندات موثوقة.')}
                        <br />
                        {tr('A stronger starting point.', 'بداية أقوى.')}
                      </h2>
                      <p>
                        {tr(
                          'Build a complete, traceable ICV file — from your first upload to a confident handoff.',
                          'أنشئ ملف قيمة وطنية مضافة مكتملًا وقابلًا للتتبع — من أول مستند إلى تسليم منظم.',
                        )}
                      </p>
                      <button
                        className="button white"
                        onClick={() => navigate('documents')}
                      >
                        {tr('Continue preparing', 'متابعة الإعداد')}
                        <ArrowRight size={17} />
                      </button>
                    </div>
                    <div className="hero-graphic" aria-hidden="true">
                      <div className="orbit orbit-one" />
                      <div className="orbit orbit-two" />
                      <div className="floating-document">
                        <div className="graphic-doc-icon">
                          <FileText size={31} />
                          <span>
                            <Check size={14} />
                          </span>
                        </div>
                        <div className="graphic-line long" />
                        <div className="graphic-line" />
                        <div className="graphic-line short" />
                        <div className="graphic-stamp">
                          <ShieldCheck size={16} />
                          <span>Evidence linked</span>
                        </div>
                      </div>
                      <div className="graphic-chip chip-top">
                        <CheckCircle2 size={16} />
                        One connected workspace
                      </div>
                      <div className="graphic-chip chip-bottom">
                        <Layers3 size={17} />A clear source for every value
                      </div>
                      <span className="graphic-spark spark-one">+</span>
                      <span className="graphic-spark spark-two">+</span>
                    </div>
                  </section>
                  <div className="stat-grid">
                    <div className="stat-card">
                      <div className="stat-top">
                        <span>
                          {tr('Evidence collected', 'المستندات المجمعة')}
                        </span>
                        <FolderOpen size={19} />
                      </div>
                      <div className="stat-number">
                        {uploaded}
                        <span> / {required.length}</span>
                      </div>
                      <div className="progress-track">
                        <span style={{ width: readiness + '%' }} />
                      </div>
                      <small>
                        {tr(
                          'Required evidence passed scanning',
                          'مستندات مطلوبة اجتازت الفحص',
                        )}
                      </small>
                    </div>
                    <div className="stat-card">
                      <div className="stat-top">
                        <span>
                          {tr('Values to review', 'قيم تتطلب المراجعة')}
                        </span>
                        <ListChecks size={19} />
                      </div>
                      <div className="stat-number">
                        {pending}
                        <span> {tr('fields', 'حقول')}</span>
                      </div>
                      <small>
                        <span className="tiny-dot amber" />
                        {tr(
                          'Human approval before calculation',
                          'اعتماد بشري قبل الحساب',
                        )}
                      </small>
                    </div>
                    <div className="stat-card">
                      <div className="stat-top">
                        <span>{tr('Validation checks', 'فحوصات التحقق')}</span>
                        <ShieldCheck size={19} />
                      </div>
                      <div className="stat-number">
                        {current.validation ? blockers : '—'}
                        <span>
                          {current.validation
                            ? tr(' to resolve', ' تتطلب الحل')
                            : tr(' not run', ' لم تُجرَ بعد')}
                        </span>
                      </div>
                      <small>
                        {tr(
                          'Reconcile figures to their source',
                          'طابق الأرقام مع مصادرها',
                        )}
                      </small>
                    </div>
                    <div className="stat-card score-stat">
                      <div className="stat-top">
                        <span>
                          {tr(
                            'Estimated ICV score',
                            'الدرجة التقديرية للقيمة الوطنية',
                          )}
                        </span>
                        <LockKeyhole size={18} />
                      </div>
                      <div className="stat-number">
                        {current.calculations?.[0]?.result?.score ?? '—'}
                        <span>%</span>
                      </div>
                      <small>
                        {current.calculations?.length
                          ? tr(
                              'Last calculation — view its version in Review & handoff',
                              'آخر حساب — راجع إصداره في المراجعة والتسليم',
                            )
                          : tr(
                              'Awaiting verified scoring rules',
                              'بانتظار التحقق من قواعد الحساب',
                            )}
                      </small>
                    </div>
                  </div>
                  <section className="card journey-card">
                    <div className="section-heading">
                      <div>
                        <h2>
                          {tr('Your path to readiness', 'طريقك إلى الجاهزية')}
                        </h2>
                        <p>
                          {tr(
                            'Preparation here. Official certification through MoIAT.',
                            'الإعداد هنا. التصديق الرسمي عبر منصة الوزارة.',
                          )}
                        </p>
                      </div>
                      <span className="subtle-label">
                        {tr('STEP 01 OF 05', 'الخطوة ٠١ من ٠٥')}
                      </span>
                    </div>
                    <div className="journey">
                      {[
                        [
                          '01',
                          'Collect evidence',
                          'جمع المستندات',
                          FolderOpen,
                          'documents',
                        ],
                        [
                          '02',
                          'Review your data',
                          'مراجعة البيانات',
                          ListChecks,
                          'review',
                        ],
                        [
                          '03',
                          'Validate & reconcile',
                          'التحقق والمطابقة',
                          ShieldCheck,
                          'validation',
                        ],
                        [
                          '04',
                          'Collaborate with a CB',
                          'التعاون مع جهة التصديق',
                          Users,
                          'collaboration',
                        ],
                        [
                          '05',
                          'Official handoff',
                          'التسليم الرسمي',
                          ArrowUpRight,
                          'certificates',
                        ],
                      ].map(([num, en, ar, Icon, target]: any, i) => (
                        <button
                          key={num}
                          onClick={() => navigate(target)}
                          className={i === 0 ? 'current-step' : ''}
                        >
                          <span className="step-number">{num}</span>
                          <Icon size={18} />
                          <strong>{tr(en, ar)}</strong>
                          <small>
                            {i === 0
                              ? tr('In progress', 'قيد التنفيذ')
                              : tr('Coming next', 'الخطوة التالية')}
                          </small>
                        </button>
                      ))}
                    </div>
                  </section>
                  <div className="overview-bottom">
                    <section className="card">
                      <div className="section-heading">
                        <div>
                          <h2>
                            {tr('Your next best steps', 'خطواتك التالية')}
                          </h2>
                          <p>
                            {tr(
                              'Small actions that move your file forward.',
                              'إجراءات صغيرة تدفع ملفك إلى الأمام.',
                            )}
                          </p>
                        </div>
                        <button
                          className="text-button"
                          onClick={() => navigate('documents')}
                        >
                          {tr('View checklist', 'عرض القائمة')}
                          <ArrowRight size={15} />
                        </button>
                      </div>
                      {required
                        .filter((r: any) => !latest(r.key))
                        .slice(0, 3)
                        .map((r: any, i: number) => (
                          <button
                            key={r.key}
                            className="next-step"
                            onClick={() => {
                              setSelectedRequirement(r.key);
                              navigate('documents');
                            }}
                          >
                            <span className={'next-icon tone-' + i}>
                              <FileText size={19} />
                            </span>
                            <span>
                              <strong>{tr(r.en, r.ar)}</strong>
                              <small>
                                {tr(
                                  'Upload evidence to complete this requirement',
                                  'ارفع المستندات لاستكمال هذا المتطلب',
                                )}
                              </small>
                            </span>
                            <Badge tone="sand">{t('missing')}</Badge>
                            <ChevronRight size={17} />
                          </button>
                        ))}
                      {required.every((r: any) => latest(r.key)) && (
                        <div className="inline-empty">
                          <CheckCheck size={21} />
                          {tr(
                            'Evidence uploaded. Continue with human review.',
                            'تم رفع المستندات. تابع المراجعة البشرية.',
                          )}
                        </div>
                      )}
                    </section>
                    <section className="planning-card">
                      <span className="planning-icon">
                        <Sparkles size={23} />
                      </span>
                      <span className="eyebrow">
                        {tr('LOOKING AHEAD', 'نظرة إلى المستقبل')}
                      </span>
                      <h2>
                        {tr('Build tomorrow’s value.', 'ابنِ قيمة الغد.')}
                      </h2>
                      <p>
                        {tr(
                          'Explore future procurement and hiring plans in a separate scenario workspace.',
                          'استكشف خطط المشتريات والتوظيف المستقبلية في مساحة سيناريوهات منفصلة.',
                        )}
                      </p>
                      <button
                        className="text-button"
                        onClick={() => navigate('scenarios')}
                      >
                        {tr(
                          'Explore future planning',
                          'استكشف التخطيط المستقبلي',
                        )}
                        <ArrowUpRight size={17} />
                      </button>
                    </section>
                  </div>
                </>
              ) : (
                <Empty
                  title={tr('Your first case starts here', 'ابدأ بملفك الأول')}
                  description={tr(
                    'Create a legal entity and reporting period to build your evidence checklist.',
                    'أنشئ منشأة قانونية وفترة مالية لإعداد قائمة المستندات.',
                  )}
                >
                  {canWrite && (
                    <button
                      className="button primary"
                      onClick={() => setModal('entity')}
                    >
                      {tr('Add legal entity', 'إضافة منشأة قانونية')}
                    </button>
                  )}
                </Empty>
              )}
            </>
          )}
          {view === 'entities' && (
            <section className="card">
              <div className="section-heading">
                <div>
                  <h2>{tr('Legal entities', 'المنشآت القانونية')}</h2>
                  <p>
                    {tr(
                      'Each legal entity and financial period has its own ICV case.',
                      'لكل منشأة قانونية وفترة مالية ملف مستقل.',
                    )}
                  </p>
                </div>
                {canWrite && (
                  <button
                    className="button primary"
                    onClick={() => setModal('entity')}
                  >
                    <Plus size={16} />
                    {tr('Add entity', 'إضافة منشأة')}
                  </button>
                )}
              </div>
              {
                <PaginatedList
                  label="Legal entities"
                  locale={locale}
                  resetKey={`${me?.id}-${current?.id || ''}`}
                >
                  {entities.map((e) => (
                    <div className="entity-row" key={e.id}>
                      <span className="entity-icon">
                        <Building2 size={22} />
                      </span>
                      <div>
                        <strong>{e.name}</strong>
                        <p>
                          {e.licence} · {e.emirate} · {e.legalForm}
                        </p>
                      </div>
                      <Badge>
                        {tr(
                          e.companyType === 'SERVICE_PROVIDER'
                            ? 'Service provider'
                            : 'Manufacturer',
                          e.companyType === 'SERVICE_PROVIDER'
                            ? 'مزود خدمات'
                            : 'مصنّع',
                        )}
                      </Badge>
                    </div>
                  ))}
                </PaginatedList>
              }
              {!entities.length && (
                <Empty
                  icon={Building2}
                  title={tr('No entities yet', 'لا توجد منشآت بعد')}
                  description={tr(
                    'Company owners and preparers can register a legal entity.',
                    'يمكن للمالكين ومعدّي الملفات تسجيل منشأة قانونية.',
                  )}
                />
              )}
            </section>
          )}
          {view === 'documents' && current && (
            <>
              <section className="card upload-card">
                <div>
                  <span className="eyebrow">
                    {tr('YOUR EVIDENCE ROOM', 'غرفة المستندات')}
                  </span>
                  <h2>
                    {tr(
                      'Everything starts with a source.',
                      'كل شيء يبدأ بمصدر.',
                    )}
                  </h2>
                  <p>
                    {tr(
                      'Originals are versioned, encrypted and scanned locally. Material values always need human approval.',
                      'تُحفظ النسخ الأصلية بإصدارات مشفرة وتُفحص محلياً. تتطلب القيم الجوهرية اعتماداً بشرياً.',
                    )}
                  </p>
                </div>
                {canWrite && (
                  <div className="upload-controls">
                    <label htmlFor="requirement">
                      {tr('Document requirement', 'متطلب المستند')}
                    </label>
                    <select
                      id="requirement"
                      value={selectedRequirement}
                      onChange={(e) => setSelectedRequirement(e.target.value)}
                    >
                      {current.requirements.map((r: any) => (
                        <option key={r.key} value={r.key}>
                          {tr(r.en, r.ar)}
                        </option>
                      ))}
                      <option value="official_certificate">
                        {tr(
                          'Issued official certificate',
                          'الشهادة الرسمية الصادرة',
                        )}
                      </option>
                      <option value="eligibility_review">
                        {tr(
                          'Practitioner eligibility matrix',
                          'مصفوفة الأهلية المهنية',
                        )}
                      </option>
                    </select>
                    <div
                      className="dropzone"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (e.dataTransfer.files[0] && !busy)
                          void uploadFile(e.dataTransfer.files[0]);
                      }}
                    >
                      <Upload size={26} />
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => fileRef.current?.click()}
                      >
                        {busy
                          ? tr('Uploading…', 'جارٍ الرفع…')
                          : tr(
                              'Choose a file or drop it here',
                              'اختر ملفاً أو اسحبه هنا',
                            )}
                      </button>
                      <small>
                        PDF, CSV, PNG, JPG ·{' '}
                        {tr('up to 20 MB', 'حتى ٢٠ ميجابايت')}
                      </small>
                      <input
                        aria-label={t('upload')}
                        ref={fileRef}
                        type="file"
                        accept=".pdf,.csv,.png,.jpg,.jpeg"
                        hidden
                        onChange={(e) => {
                          if (e.target.files?.[0])
                            void uploadFile(e.target.files[0]);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>
                )}
              </section>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>{tr('Document checklist', 'قائمة المستندات')}</h2>
                    <p>
                      {tr(
                        'Required evidence is based on the current case profile; practitioner verification is pending.',
                        'المتطلبات مبنية على بيانات الملف الحالية وتخضع لمراجعة المختص.',
                      )}
                    </p>
                  </div>
                  <div className="search-field">
                    <Search size={17} />
                    <input
                      aria-label={tr('Search documents', 'البحث عن مستند')}
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      placeholder={tr('Find a requirement…', 'ابحث عن متطلب…')}
                    />
                  </div>
                </div>
                <div className="table-scroll">
                  <PaginatedTable
                    label="Evidence requirements"
                    locale={locale}
                    resetKey={`${me?.id}-${current?.id || ''}-${filter}`}
                    searchable={false}
                  >
                    <thead>
                      <tr>
                        <th>{tr('Document requirement', 'متطلب المستند')}</th>
                        <th>{tr('Requirement', 'المتطلب')}</th>
                        <th>{tr('Status', 'الحالة')}</th>
                        <th>{tr('Latest evidence', 'أحدث المستندات')}</th>
                        <th>{tr('Actions', 'الإجراءات')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.requirements
                        .filter((r: any) =>
                          (r.en + r.ar)
                            .toLowerCase()
                            .includes(filter.toLowerCase()),
                        )
                        .map((r: any) => {
                          const d = latest(r.key);
                          return (
                            <tr key={r.key}>
                              <td>
                                <div className="table-document">
                                  <FileText size={18} />
                                  <span>
                                    <strong>{tr(r.en, r.ar)}</strong>
                                    <a
                                      href={r.source}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      {tr('Rule source', 'مصدر القاعدة')}
                                      <ArrowUpRight size={11} />
                                    </a>
                                  </span>
                                </div>
                              </td>
                              <td>
                                <span className="muted">
                                  {r.required
                                    ? tr('Required', 'مطلوب')
                                    : tr(
                                        'Conditional / optional',
                                        'مشروط / اختياري',
                                      )}
                                </span>
                              </td>
                              <td>
                                <Badge
                                  tone={
                                    d?.status === 'QUARANTINED' ||
                                    d?.status === 'PROCESSING_FAILED'
                                      ? 'red'
                                      : d
                                        ? 'teal'
                                        : 'sand'
                                  }
                                >
                                  {d ? statusLabel(d.status) : t('missing')}
                                </Badge>
                              </td>
                              <td>
                                {d ? (
                                  <span className="filename">
                                    {d.name}
                                    <small>
                                      v{d.version} ·{' '}
                                      {(d.bytes / 1024).toFixed(1)} KB
                                    </small>
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td>
                                {d &&
                                [
                                  'UPLOADED',
                                  'VALID',
                                  'NEEDS_HUMAN_REVIEW',
                                ].includes(d.status) ? (
                                  <a
                                    className="icon-button"
                                    aria-label={`${t('download')} ${d.name}`}
                                    href={`/api/v1/documents/${d.id}/download`}
                                  >
                                    <Download size={17} />
                                  </a>
                                ) : d?.status === 'PROCESSING_FAILED' &&
                                  canWrite ? (
                                  <button
                                    className="text-button"
                                    disabled={busy}
                                    onClick={() =>
                                      void act(() =>
                                        post(`documents/${d.id}/retry`),
                                      )
                                    }
                                  >
                                    {tr('Retry', 'إعادة المحاولة')}
                                  </button>
                                ) : canWrite && !d ? (
                                  <button
                                    className="icon-button"
                                    aria-label={`${t('upload')} ${tr(r.en, r.ar)}`}
                                    onClick={() => {
                                      setSelectedRequirement(r.key);
                                      fileRef.current?.click();
                                    }}
                                  >
                                    <Upload size={17} />
                                  </button>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </PaginatedTable>
                </div>
              </section>
              {current.documents.length > 0 && (
                <details className="card version-history">
                  <summary>
                    {tr('All document versions', 'جميع إصدارات المستندات')} (
                    {current.documents.length})
                  </summary>
                  {
                    <PaginatedList
                      label="Document versions"
                      locale={locale}
                      resetKey={`${me?.id}-${current?.id || ''}`}
                    >
                      {current.documents.map((d: any) => (
                        <div className="version-row" key={d.id}>
                          <FileText size={17} />
                          <span>
                            {d.name} · v{d.version}
                            <small>{d.sha256.slice(0, 20)}…</small>
                            {d.job?.error && (
                              <small className="error-text">
                                {d.job.error}
                              </small>
                            )}
                          </span>
                          <Badge>{statusLabel(d.status)}</Badge>
                        </div>
                      ))}
                    </PaginatedList>
                  }
                </details>
              )}
            </>
          )}
          {view === 'review' && current && (
            <section className="card">
              <div className="section-heading">
                <div>
                  <h2>{tr('Every value has a story.', 'لكل قيمة مصدر.')}</h2>
                  <p>
                    {tr(
                      'Review proposed values beside their document and source coordinates. CSV imports use field,value columns.',
                      'راجع القيم المقترحة مع مستنداتها ومراجعها. يستخدم استيراد CSV عمودي field وvalue.',
                    )}
                  </p>
                </div>
                {canWrite && (
                  <button
                    className="button primary"
                    onClick={() => setModal('field')}
                  >
                    <Plus size={17} />
                    {tr('Add sourced value', 'إضافة قيمة مرتبطة بمصدر')}
                  </button>
                )}
              </div>
              {current.fields.length ? (
                <div className="table-scroll">
                  <PaginatedTable
                    label="Extracted fields"
                    locale={locale}
                    resetKey={`${me?.id}-${current?.id || ''}`}
                  >
                    <thead>
                      <tr>
                        <th>{tr('Field', 'الحقل')}</th>
                        <th>{tr('Value', 'القيمة')}</th>
                        <th>{tr('Source & method', 'المصدر والطريقة')}</th>
                        <th>{tr('Status', 'الحالة')}</th>
                        <th>{tr('Review', 'مراجعة')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.fields.map((f: any) => {
                        const d = current.documents.find(
                          (d: any) => d.id === f.documentId,
                        );
                        return (
                          <tr key={f.id}>
                            <td>
                              <code>{f.key}</code>
                            </td>
                            <td>
                              <strong dir="auto">{f.value}</strong>
                            </td>
                            <td>
                              <a
                                href={`/api/v1/documents/${f.documentId}/download`}
                              >
                                {d?.name}
                              </a>
                              <small>
                                {f.source} · {f.method}
                              </small>
                              <small>
                                {tr('Parser confidence', 'ثقة المحلل')}:{' '}
                                {Math.round(f.confidence * 100)}% ·{' '}
                                {tr('not verified accuracy', 'ليست دقة موثقة')}
                              </small>
                              {latest(d?.requirementKey)?.id !== d?.id && (
                                <Badge tone="sand">
                                  {tr('Superseded evidence', 'مستند مستبدل')}
                                </Badge>
                              )}
                            </td>
                            <td>
                              <Badge
                                tone={
                                  f.status === 'APPROVED'
                                    ? 'teal'
                                    : f.status === 'REJECTED'
                                      ? 'red'
                                      : 'sand'
                                }
                              >
                                {statusLabel(f.status)}
                              </Badge>
                            </td>
                            <td>
                              {canReview && (
                                <button
                                  className="text-button"
                                  onClick={() => {
                                    setSelectedField(f);
                                    setModal('review');
                                  }}
                                >
                                  {tr('Review value', 'مراجعة القيمة')}
                                  <ArrowUpRight size={15} />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </PaginatedTable>
                </div>
              ) : (
                <Empty
                  icon={ListChecks}
                  title={tr(
                    'Bring your figures into focus',
                    'اجمع أرقامك بوضوح',
                  )}
                  description={tr(
                    'Upload evidence for local extraction, or add a value with a document reference. Every extracted value remains subject to human review.',
                    'ارفع المستندات للاستخراج المحلي أو أضف قيمة مع مرجع مستند. تظل جميع القيم المستخرجة خاضعة للمراجعة البشرية.',
                  )}
                />
              )}
            </section>
          )}
          {view === 'validation' && current && (
            <>
              <div className="alert sand">
                <ShieldCheck size={20} />
                <span>
                  {tr(
                    'This POC checks document presence, reviewed values, entity and period matching, and cost/revenue reconciliation. Comprehensive regulatory eligibility remains unverified.',
                    'يفحص النموذج توفر المستندات والقيم المراجعة وتطابق المنشأة والفترة ومطابقة التكاليف والإيرادات. لم يتم التحقق من جميع قواعد الأهلية التنظيمية.',
                  )}
                </span>
              </div>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>{tr('Reconcile with confidence', 'مطابقة بوضوح')}</h2>
                    <p>
                      {tr(
                        'Deterministic checks. Clear findings. Traceable sources.',
                        'فحوصات حتمية. نتائج واضحة. مصادر قابلة للتتبع.',
                      )}
                    </p>
                  </div>
                  {isCompany && (
                    <button
                      className="button primary"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          () => post(`icv-cases/${current.id}/validations`),
                          tr(
                            'Validation complete. Review the findings below.',
                            'اكتمل التحقق. راجع النتائج أدناه.',
                          ),
                        )
                      }
                    >
                      <RefreshCw size={16} />
                      {tr('Run validation', 'تشغيل التحقق')}
                    </button>
                  )}
                </div>
                {current.validation ? (
                  <>
                    {current.validationVersion !== current.version && (
                      <div className="alert sand">
                        {tr(
                          'Evidence changed after this run. Rerun validation.',
                          'تغيرت المستندات بعد الفحص. أعد تشغيل التحقق.',
                        )}
                      </div>
                    )}
                    {
                      <PaginatedList
                        label="Validation findings"
                        locale={locale}
                        resetKey={`${me?.id}-${current?.id || ''}`}
                      >
                        {current.validation.findings.map((f: any) => (
                          <div key={f.id} className="finding">
                            {f.outcome === 'PASS' ? (
                              <CheckCircle2 className="teal-text" size={20} />
                            ) : (
                              <AlertCircle className="amber-text" size={20} />
                            )}
                            <div>
                              <strong>{tr(f.en, f.ar)}</strong>
                              <small>
                                {f.id}
                                {f.fields.length
                                  ? ' · ' + f.fields.join(', ')
                                  : ''}
                              </small>
                            </div>
                            <Badge
                              tone={f.outcome === 'PASS' ? 'teal' : 'sand'}
                            >
                              {f.outcome === 'PASS'
                                ? tr('Passed', 'اجتاز الفحص')
                                : tr('Needs attention', 'يتطلب الانتباه')}
                            </Badge>
                          </div>
                        ))}
                      </PaginatedList>
                    }
                  </>
                ) : (
                  <Empty
                    icon={ShieldCheck}
                    title={tr('Ready for a closer look', 'جاهز لفحص أدق')}
                    description={tr(
                      'Run validation to check document completeness and reconcile your approved financial values.',
                      'شغّل التحقق لفحص اكتمال المستندات ومطابقة القيم المالية المعتمدة.',
                    )}
                  />
                )}
              </section>
            </>
          )}
          {view === 'scenarios' && current && (
            <>
              <div className="alert sand">
                <LockKeyhole size={19} />
                <span>
                  {tr(
                    'Future planning only. Score projections are disabled until the formula is verified. Scenarios never change current-period evidence.',
                    'للتخطيط المستقبلي فقط. توقعات الدرجة معطلة حتى التحقق من المعادلة. لا تغيّر السيناريوهات مستندات الفترة الحالية.',
                  )}
                </span>
              </div>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>
                      {tr(
                        'Plan the value you can build',
                        'خطط للقيمة التي يمكنك بناؤها',
                      )}
                    </h2>
                    <p>
                      {tr(
                        'Record assumptions, cost and timing for your next financial period.',
                        'سجّل الافتراضات والتكلفة والمدة للفترة المالية التالية.',
                      )}
                    </p>
                  </div>
                  {canWrite && (
                    <button
                      className="button primary"
                      onClick={() => setModal('scenario')}
                    >
                      <Plus size={16} />
                      {tr('New scenario', 'سيناريو جديد')}
                    </button>
                  )}
                </div>
                <div className="opportunities">
                  {[
                    [
                      Building2,
                      'UAE procurement',
                      'المشتريات الإماراتية',
                      'Consider eligible local suppliers for future purchasing.',
                      'ادرس الموردين المحليين المؤهلين للمشتريات المستقبلية.',
                    ],
                    [
                      Users,
                      'Emirati talent',
                      'الكفاءات الإماراتية',
                      'Plan future hiring and employee development.',
                      'خطط للتوظيف وتطوير الموظفين مستقبلاً.',
                    ],
                    [
                      Leaf,
                      'Sustainable operations',
                      'عمليات مستدامة',
                      'Collect evidence of qualifying sustainability activities.',
                      'اجمع أدلة أنشطة الاستدامة المؤهلة.',
                    ],
                  ].map(([Icon, en, ar, desc, descAr]: any) => (
                    <div key={en}>
                      <Icon size={24} />
                      <h3>{tr(en, ar)}</h3>
                      <p>{tr(desc, descAr)}</p>
                      <a
                        href={ruleSet.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {tr('Read MoIAT guidance', 'اطلع على إرشادات الوزارة')}
                        <ArrowUpRight size={13} />
                      </a>
                    </div>
                  ))}
                </div>
                {
                  <PaginatedList
                    label="Scenarios"
                    locale={locale}
                    resetKey={`${me?.id}-${current?.id || ''}`}
                  >
                    {current.scenarios.map((s: any) => (
                      <div className="scenario-row" key={s.id}>
                        <Sparkles size={22} />
                        <div>
                          <h3>{s.name}</h3>
                          <p>
                            FY {s.targetYear} · {tr('Budget', 'الميزانية')}: AED{' '}
                            {s.assumptions.budget} · {s.assumptions.months}{' '}
                            {tr('months', 'أشهر')}
                          </p>
                          <small>
                            {tr(
                              'Future UAE procurement',
                              'مشتريات إماراتية مستقبلية',
                            )}
                            : AED {s.assumptions.uaeProcurement} ·{' '}
                            {tr('Emirati hires', 'توظيف إماراتيين')}:{' '}
                            {s.assumptions.emiratiHires}
                          </small>
                        </div>
                        <Badge>
                          {tr('Score not calculated', 'لم تُحسب الدرجة')}
                        </Badge>
                      </div>
                    ))}
                  </PaginatedList>
                }
              </section>
            </>
          )}
          {view === 'collaboration' && current && (
            <>
              <div className="collaboration-banner">
                <span className="entity-icon">
                  <Landmark size={24} />
                </span>
                <div>
                  <h2>
                    {tr(
                      'Connected preparation. Official certification.',
                      'إعداد مشترك. تصديق رسمي.',
                    )}
                  </h2>
                  <p>
                    {tr(
                      'Quotations, formal engagement and certificate issuance take place on the official ICV Platform.',
                      'تتم عروض الأسعار والتعاقد الرسمي وإصدار الشهادة على منصة القيمة الوطنية الرسمية.',
                    )}
                  </p>
                </div>
                <a
                  className="button secondary"
                  href="https://icv.moiat.gov.ae"
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr('Continue on MoIAT', 'المتابعة على منصة الوزارة')}
                  <ExternalLink size={15} />
                </a>
              </div>
              <div className="two-columns">
                <section className="card">
                  <div className="section-heading">
                    <div>
                      <h2>
                        {tr('Your collaboration workspace', 'مساحة التعاون')}
                      </h2>
                      <p>
                        {tr(
                          'Preliminary evidence sharing with explicit company consent.',
                          'مشاركة أولية للمستندات بموافقة صريحة من الشركة.',
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="padded">
                    <div className="alert sand">
                      {tr(
                        'The body below is fictional demo data. The retrieved official directory awaits review.',
                        'الجهة أدناه بيانات تجريبية افتراضية. مزامنة دليل الجهات المعتمدة قيد الإعداد.',
                      )}
                    </div>
                    {
                      <PaginatedList
                        label="Available demo bodies"
                        locale={locale}
                        resetKey={`${me?.id}-${current?.id || ''}`}
                      >
                        {directory?.bodies.map((b: any) => (
                          <div className="cb-card" key={b.id}>
                            <span className="cb-monogram">HA</span>
                            <h3>{b.name}</h3>
                            <p>
                              {tr(
                                'Local demonstration workspace',
                                'مساحة عمل للعرض المحلي',
                              )}
                            </p>
                            {canShare && (
                              <button
                                className="button primary"
                                onClick={() => setModal('share')}
                              >
                                {tr(
                                  'Manage sharing consent',
                                  'إدارة موافقة المشاركة',
                                )}
                                <ArrowUpRight size={16} />
                              </button>
                            )}
                          </div>
                        ))}
                      </PaginatedList>
                    }
                    <a
                      className="text-button"
                      href="https://moiat.gov.ae/en/open-data/national-icv"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tr(
                        'View the official authorised-CB directory',
                        'عرض الدليل الرسمي لجهات التصديق المعتمدة',
                      )}
                      <ExternalLink size={14} />
                    </a>
                    {
                      <PaginatedList
                        label="Engagements"
                        locale={locale}
                        resetKey={`${me?.id}-${current?.id || ''}`}
                      >
                        {current.engagements.map((e: any) => (
                          <div className="engagement" key={e.id}>
                            <Badge
                              tone={e.status === 'ACTIVE' ? 'teal' : 'sand'}
                            >
                              {statusLabel(e.status)}
                            </Badge>
                            <small>
                              {tr('Access ends', 'ينتهي الوصول')}:{' '}
                              {new Date(e.expiresAt).toLocaleDateString(locale)}
                            </small>
                            {me.kind === 'CB' && e.status === 'INVITED' && (
                              <div className="button-row">
                                <button
                                  className="button primary"
                                  disabled={busy}
                                  onClick={() =>
                                    void act(() =>
                                      request(`engagements/${e.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({
                                          status: 'ACTIVE',
                                        }),
                                      }),
                                    )
                                  }
                                >
                                  {tr('Accept invitation', 'قبول الدعوة')}
                                </button>
                                <button
                                  className="button secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void act(() =>
                                      request(`engagements/${e.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({
                                          status: 'DECLINED',
                                        }),
                                      }),
                                    )
                                  }
                                >
                                  {tr('Decline', 'رفض')}
                                </button>
                              </div>
                            )}
                            {canShare &&
                              ['INVITED', 'ACTIVE'].includes(e.status) && (
                                <button
                                  className="text-button danger"
                                  disabled={busy}
                                  onClick={() =>
                                    void act(() =>
                                      request(`engagements/${e.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({
                                          status: 'REVOKED',
                                        }),
                                      }),
                                    )
                                  }
                                >
                                  {tr('Revoke access', 'إلغاء الوصول')}
                                </button>
                              )}
                          </div>
                        ))}
                      </PaginatedList>
                    }
                  </div>
                </section>
                <section className="card">
                  <div className="section-heading">
                    <div>
                      <h2>{tr('Review queries', 'استفسارات المراجعة')}</h2>
                      <p>
                        {tr(
                          'Keep questions and corrections with the evidence.',
                          'احتفظ بالأسئلة والتصحيحات مع المستندات.',
                        )}
                      </p>
                    </div>
                    {me.kind === 'CB' && (
                      <button
                        className="button primary"
                        onClick={() => setModal('query')}
                      >
                        <Plus size={15} />
                        {tr('Ask a question', 'إضافة استفسار')}
                      </button>
                    )}
                  </div>
                  {!current.queries.length ? (
                    <Empty
                      icon={MessageSquare}
                      title={tr(
                        'A clear line of communication',
                        'قناة تواصل واضحة',
                      )}
                      description={tr(
                        'The CB can accept the invitation and request clarification here.',
                        'يمكن لجهة التصديق قبول الدعوة وطلب التوضيح هنا.',
                      )}
                    />
                  ) : (
                    <div className="padded">
                      {
                        <PaginatedList
                          label="Review queries"
                          locale={locale}
                          resetKey={`${me?.id}-${current?.id || ''}`}
                        >
                          {current.queries.map((q: any) => (
                            <div className="query-card" key={q.id}>
                              <Badge
                                tone={q.status === 'RESOLVED' ? 'teal' : 'sand'}
                              >
                                {statusLabel(q.status)}
                              </Badge>
                              <p>{q.body}</p>
                              {q.anchor && <small>{q.anchor}</small>}
                              {
                                <PaginatedList
                                  label="Responses"
                                  locale={locale}
                                  resetKey={`${me?.id}-${current?.id || ''}`}
                                >
                                  {q.responses.map((r: any, i: number) => (
                                    <div className="response" key={i}>
                                      <strong>{r.actor}</strong>
                                      <p>{r.body}</p>
                                    </div>
                                  ))}
                                </PaginatedList>
                              }
                              {q.status !== 'RESOLVED' && (
                                <form
                                  onSubmit={(e) => {
                                    const f = formData(e);
                                    void act(() =>
                                      post(`review-queries/${q.id}/responses`, {
                                        body: f.body,
                                        resolve: f.resolve === 'on',
                                      }),
                                    );
                                  }}
                                >
                                  <label>
                                    {tr('Your response', 'ردك')}
                                    <textarea
                                      name="body"
                                      required
                                      minLength={3}
                                      maxLength={4000}
                                    />
                                  </label>
                                  {me.kind === 'CB' && (
                                    <label className="checkbox">
                                      <input name="resolve" type="checkbox" />
                                      {tr(
                                        'Resolve this query',
                                        'إغلاق الاستفسار',
                                      )}
                                    </label>
                                  )}
                                  <button
                                    className="button secondary"
                                    disabled={busy}
                                  >
                                    {tr('Save response', 'حفظ الرد')}
                                  </button>
                                </form>
                              )}
                            </div>
                          ))}
                        </PaginatedList>
                      }
                    </div>
                  )}
                </section>
              </div>
              <section className="card handoff">
                <div>
                  <h2>
                    {tr(
                      'Your evidence, ready to carry forward',
                      'مستنداتك جاهزة للمشاركة',
                    )}
                  </h2>
                  <p>
                    {tr(
                      'Download source files, hashes, case data and validation findings. This preliminary pack excludes scenarios and is not an official workbook.',
                      'نزّل ملفات المصادر وبصماتها وبيانات الملف ونتائج التحقق. تستبعد الحزمة الأولية السيناريوهات وليست النموذج الرسمي.',
                    )}
                  </p>
                </div>
                <button className="button primary" onClick={downloadPack}>
                  <Download size={17} />
                  {tr('Export evidence pack', 'تصدير حزمة المستندات')}
                </button>
              </section>
            </>
          )}
          {view === 'certificates' && current && (
            <section className="card">
              <div className="section-heading">
                <div>
                  <h2>
                    {tr(
                      'A home for your issued certificate',
                      'مكان لشهادتك الصادرة',
                    )}
                  </h2>
                  <p>
                    {tr(
                      'Record a certificate issued externally. Uploaded metadata remains company-reported until independently verified.',
                      'سجّل شهادة صادرة خارج المنصة. تبقى البيانات مقدمة من الشركة حتى التحقق المستقل.',
                    )}
                  </p>
                </div>
                {canShare && (
                  <button
                    className="button primary"
                    onClick={() => setModal('certificate')}
                  >
                    <Plus size={17} />
                    {tr('Record certificate', 'تسجيل شهادة')}
                  </button>
                )}
              </div>
              {current.certificates.length ? (
                <PaginatedList
                  label="Certificates"
                  locale={locale}
                  resetKey={`${me?.id}-${current?.id || ''}`}
                >
                  {current.certificates.map((c: any) => (
                    <div className="certificate-row" key={c.id}>
                      <span className="certificate-icon">
                        <FileText size={30} />
                      </span>
                      <div>
                        <h3>{c.number}</h3>
                        <p>
                          {c.issuer} · {tr('Recorded score', 'الدرجة المسجلة')}:{' '}
                          {c.score}
                        </p>
                        <small>
                          {c.issueDate} → {c.expiryDate}
                        </small>
                        <Badge tone="sand">
                          {tr(
                            `${c.lifecycleStatus || 'PENDING'} · ${c.verification}`,
                            `${c.lifecycleStatus || 'PENDING'} · ${c.verification}`,
                          )}
                        </Badge>
                      </div>
                      <a
                        className="button secondary"
                        href={`/api/v1/documents/${c.documentId}/download`}
                      >
                        <Download size={16} />
                        {t('download')}
                      </a>
                    </div>
                  ))}
                </PaginatedList>
              ) : (
                <Empty
                  icon={FileText}
                  title={tr(
                    'Official certificates live here',
                    'الشهادات الرسمية تُحفظ هنا',
                  )}
                  description={tr(
                    'QeemahFlow does not issue certificates. Upload the system-generated certificate after your authorised CB issues it through the official platform.',
                    'لا تصدر المنصة شهادات. ارفع الشهادة الناتجة عن النظام بعد إصدارها من جهة التصديق المعتمدة عبر المنصة الرسمية.',
                  )}
                />
              )}
            </section>
          )}
          {view === 'activity' && current && (
            <section className="card">
              <div className="section-heading">
                <div>
                  <h2>{tr('A trace of every step', 'سجل لكل خطوة')}</h2>
                  <p>
                    {tr(
                      'Timestamped events with an append-only integrity chain. Latest 200 events.',
                      'أحداث مؤرخة بسجل مترابط لا يقبل التعديل. آخر ٢٠٠ حدث.',
                    )}
                  </p>
                </div>
                <History size={22} />
              </div>
              <div className="timeline">
                {
                  <PaginatedList
                    label="Activity records"
                    locale={locale}
                    resetKey={`${me?.id}-${current?.id || ''}`}
                    hasMore={auditMore}
                    onLoadMore={loadMoreActivity}
                  >
                    {audit.map((e) => (
                      <div className="timeline-item" key={e.id}>
                        <span className="timeline-dot" />
                        <div>
                          <strong>
                            {e.action
                              .replaceAll('.', ' / ')
                              .replaceAll('_', ' ')}
                          </strong>
                          <small>
                            {new Date(e.createdAt).toLocaleString(locale)} ·{' '}
                            {e.actorId === 'local-worker'
                              ? tr('Local processor', 'المعالج المحلي')
                              : e.actorId.slice(0, 8)}
                          </small>
                          <code>{e.hash.slice(0, 24)}…</code>
                        </div>
                        <Badge>#{e.sequence}</Badge>
                      </div>
                    ))}
                  </PaginatedList>
                }
              </div>
            </section>
          )}
          {view === 'resources' && (
            <>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>{tr('Rules you can trace', 'قواعد يمكن تتبعها')}</h2>
                    <p>
                      {tr(
                        'Controlled sources. Reviewed versions. No silent changes.',
                        'مصادر مضبوطة. إصدارات مراجعة. لا تغييرات صامتة.',
                      )}
                    </p>
                  </div>
                  <Badge tone="sand">
                    {tr('Calculation disabled', 'الحساب معطل')}
                  </Badge>
                </div>
                <div className="resource-content">
                  <div className="resource-icon">
                    <Layers3 size={29} />
                  </div>
                  <div>
                    <h3>National ICV · September 2025</h3>
                    <p>
                      <code>{ruleSet.id}</code> · {ruleSet.version}
                    </p>
                    <p>
                      {tr(
                        'Guideline downloaded and hashed on 9 September 2026. Eight workbook parity examples pass; practitioner approval remains pending.',
                        'تم تنزيل الإرشادات وتسجيل بصمتها في ٩ سبتمبر ٢٠٢٦. اجتازت ثمانية أمثلة مطابقة النموذج؛ اعتماد المختص ما زال معلقاً.',
                      )}
                    </p>
                    <code className="hash-block">
                      SHA-256: {ruleSet.sourceHash}
                    </code>
                    <div className="button-row">
                      <a
                        className="button secondary"
                        href={ruleSet.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {tr('View supplier guidelines', 'عرض إرشادات الموردين')}
                        <ExternalLink size={15} />
                      </a>
                      <a
                        className="text-button"
                        href="https://moiat.gov.ae/en/programs/icv-formula"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {tr('Formula resources', 'مراجع المعادلة')}
                        <ArrowUpRight size={15} />
                      </a>
                    </div>
                  </div>
                </div>
              </section>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>
                      {tr('Independent by design', 'استقلالية في التصميم')}
                    </h2>
                    <p>
                      {tr(
                        'QeemahFlow prepares evidence and supports collaboration. It is not a government service, an authorised CB, or a certificate issuer.',
                        'تُعد المنصة المستندات وتدعم التعاون. وهي ليست خدمة حكومية أو جهة تصديق معتمدة أو جهة إصدار شهادات.',
                      )}
                    </p>
                  </div>
                </div>
                <div className="padded">
                  <p>
                    {tr(
                      'The visual system takes inspiration from the clarity, accessibility and bilingual usability principles of the Dubai Design System, with original branding and components.',
                      'يستلهم التصميم مبادئ الوضوح وسهولة الوصول والاستخدام الثنائي اللغة من نظام تصميم دبي، بهوية ومكونات أصلية.',
                    )}
                  </p>
                  <a
                    className="text-button"
                    href="https://designsystem.dubai.ae/foundations/usability-guidelines"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {tr('Design reference', 'مرجع التصميم')}
                    <ArrowUpRight size={14} />
                  </a>
                </div>
              </section>
            </>
          )}
          {!current &&
            ![
              'overview',
              'entities',
              'resources',
              'team',
              'notifications',
            ].includes(view) && (
              <Empty
                title={tr('No case selected', 'لم يتم اختيار ملف')}
                description={tr(
                  'Create a case, or ask the company owner to share one with your workspace.',
                  'أنشئ ملفاً أو اطلب من مالك الشركة مشاركته مع مساحة عملك.',
                )}
              />
            )}
          <footer className="app-footer">
            <span>
              <ShieldCheck size={15} />
              {tr(
                'Independent preparation. Evidence-led confidence.',
                'إعداد مستقل. ثقة قائمة على المستندات.',
              )}
            </span>
            <span>
              QeemahFlow <span className="footer-dot">·</span>{' '}
              {tr('Local POC', 'نموذج محلي')}{' '}
              <span className="footer-dot">·</span>{' '}
              {tr(
                'Not an official certification service',
                'ليست خدمة تصديق رسمية',
              )}
            </span>
          </footer>
        </main>
      </div>
      {modal && (
        <Modal
          title={
            modal === 'entity'
              ? tr('Add a legal entity', 'إضافة منشأة قانونية')
              : modal === 'case'
                ? t('newCase')
                : modal === 'field'
                  ? tr('Add a sourced value', 'إضافة قيمة مرتبطة بمصدر')
                  : modal === 'review'
                    ? tr('Review extracted value', 'مراجعة قيمة مستخرجة')
                    : modal === 'scenario'
                      ? tr('Plan a future scenario', 'تخطيط سيناريو مستقبلي')
                      : modal === 'share'
                        ? tr(
                            'Authorise evidence sharing',
                            'تفويض مشاركة المستندات',
                          )
                        : modal === 'certificate'
                          ? tr(
                              'Record an issued certificate',
                              'تسجيل شهادة صادرة',
                            )
                          : tr('Create review query', 'إنشاء استفسار مراجعة')
          }
          onClose={() => setModal('')}
        >
          {error && (
            <div className="alert error" role="alert">
              {error}
            </div>
          )}
          {modal === 'entity' && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(() => post('entities', f));
              }}
            >
              <label>
                {tr('Legal entity name', 'اسم المنشأة القانوني')}
                <input name="name" required minLength={2} maxLength={160} />
              </label>
              <div className="form-grid">
                <label>
                  {tr('Trade licence number', 'رقم الرخصة التجارية')}
                  <input name="licence" required minLength={2} maxLength={60} />
                </label>
                <label>
                  {tr('Emirate', 'الإمارة')}
                  <select name="emirate">
                    {emirates.map((e) => (
                      <option key={e}>{e}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                {tr('Legal form', 'الشكل القانوني')}
                <input
                  name="legalForm"
                  required
                  defaultValue="Limited liability company"
                />
              </label>
              <label>
                {tr('Company type', 'نوع الشركة')}
                <select name="companyType">
                  <option value="SERVICE_PROVIDER">
                    {tr('Service provider', 'مزود خدمات')}
                  </option>
                  <option value="GOODS_MANUFACTURER">
                    {tr('Goods manufacturer', 'مصنّع سلع')}
                  </option>
                </select>
              </label>
              <label>
                {tr(
                  'Industrial licence (required for manufacturers)',
                  'الرخصة الصناعية (مطلوبة للمصنّعين)',
                )}
                <input name="industrialLicence" maxLength={80} />
              </label>
              <label>
                {tr('Authorised representative', 'الممثل المفوض')}
                <input name="representative" required minLength={2} />
              </label>
              <div className="form-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setModal('')}
                >
                  {t('cancel')}
                </button>
                <button disabled={busy} className="button primary">
                  {t('save')}
                </button>
              </div>
            </form>
          )}
          {modal === 'case' && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(async () => {
                  const c = await post('icv-cases', {
                    entityId: f.entityId,
                    periodStart: f.periodStart,
                    periodEnd: f.periodEnd,
                    hasExports: f.hasExports === 'on',
                    hasEmployees: f.hasEmployees === 'on',
                    hasSuppliers: f.hasSuppliers === 'on',
                  });
                  setCaseId(c.id);
                  navigate('documents');
                });
              }}
            >
              {entities.length ? (
                <>
                  <label>
                    {tr('Legal entity', 'المنشأة القانونية')}
                    <select name="entityId">
                      {entities.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="form-grid">
                    <label>
                      {tr('Period start', 'بداية الفترة')}
                      <input
                        type="date"
                        name="periodStart"
                        required
                        defaultValue="2025-01-01"
                      />
                    </label>
                    <label>
                      {tr('Period end', 'نهاية الفترة')}
                      <input
                        type="date"
                        name="periodEnd"
                        required
                        defaultValue="2025-12-31"
                      />
                    </label>
                  </div>
                  <fieldset>
                    <legend>{tr('Case circumstances', 'ظروف الملف')}</legend>
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        name="hasEmployees"
                        defaultChecked
                      />
                      {tr('Employees and payroll', 'موظفون ورواتب')}
                    </label>
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        name="hasSuppliers"
                        defaultChecked
                      />
                      {tr('Supplier procurement', 'مشتريات من الموردين')}
                    </label>
                    <label className="checkbox">
                      <input type="checkbox" name="hasExports" />
                      {tr('Export revenue claims', 'مطالبات إيرادات التصدير')}
                    </label>
                  </fieldset>
                  <div className="form-actions">
                    <button className="button primary" disabled={busy}>
                      {tr('Create case', 'إنشاء ملف')}
                    </button>
                  </div>
                </>
              ) : (
                <Empty
                  icon={Building2}
                  title={tr(
                    'Add a legal entity first',
                    'أضف منشأة قانونية أولاً',
                  )}
                  description={tr(
                    'Your case belongs to one entity and reporting period.',
                    'يرتبط الملف بمنشأة وفترة مالية محددة.',
                  )}
                >
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => setModal('entity')}
                  >
                    {tr('Add entity', 'إضافة منشأة')}
                  </button>
                </Empty>
              )}
            </form>
          )}
          {modal === 'field' && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(() => post(`icv-cases/${current.id}/fields`, f));
              }}
            >
              <label>
                {tr('Scanned source document', 'المستند المصدر المفحوص')}
                <select name="documentId" required>
                  <option value="">
                    {tr('Choose evidence', 'اختر مستنداً')}
                  </option>
                  {current.documents
                    .filter((d: any) =>
                      ['VALID', 'NEEDS_HUMAN_REVIEW', 'UPLOADED'].includes(
                        d.status,
                      ),
                    )
                    .map((d: any) => (
                      <option key={d.id} value={d.id}>
                        {d.name} · v{d.version}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {tr('Field key', 'معرّف الحقل')}
                <input
                  name="key"
                  required
                  list="field-keys"
                  placeholder="afs.total_cost"
                  pattern="[a-z][a-z0-9_.]*"
                />
              </label>
              <datalist id="field-keys">
                {[
                  'afs.entity_name',
                  'afs.period_end',
                  'afs.issue_date',
                  'afs.total_cost',
                  'ledger.total_cost',
                  'afs.revenue',
                  'revenue.total',
                ].map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
              <label>
                {tr('Value', 'القيمة')}
                <input name="value" required maxLength={500} />
              </label>
              <label>
                {tr(
                  'Page or spreadsheet cell reference',
                  'مرجع الصفحة أو خلية الجدول',
                )}
                <input
                  name="source"
                  required
                  minLength={2}
                  placeholder={tr(
                    'Page 3, note 7 / Sheet1!B12',
                    'صفحة ٣، ملاحظة ٧ / Sheet1!B12',
                  )}
                />
              </label>
              <div className="alert sand">
                {tr(
                  'This creates a proposal. An owner or reviewer must approve it before validation.',
                  'ينشئ هذا الإجراء قيمة مقترحة. يجب أن يعتمدها مالك أو مراجع قبل التحقق.',
                )}
              </div>
              <div className="form-actions">
                <button className="button primary" disabled={busy}>
                  {t('save')}
                </button>
              </div>
            </form>
          )}
          {modal === 'review' && selectedField && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(() =>
                  request(`fields/${selectedField.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      ...f,
                      version: selectedField.version,
                    }),
                  }),
                );
              }}
            >
              <div className="source-reference">
                <FileText size={20} />
                <div>
                  <strong>{selectedField.key}</strong>
                  <p>{selectedField.source}</p>
                  <a
                    href={`/api/v1/documents/${selectedField.documentId}/download`}
                  >
                    {tr(
                      'Download source for comparison',
                      'تنزيل المصدر للمقارنة',
                    )}
                  </a>
                </div>
              </div>
              <label>
                {tr('Reviewed value', 'القيمة المراجعة')}
                <input
                  name="value"
                  required
                  defaultValue={selectedField.value}
                />
              </label>
              <label>
                {tr('Decision', 'القرار')}
                <select name="status">
                  <option value="APPROVED">{t('approved')}</option>
                  <option value="REJECTED">{t('rejected')}</option>
                </select>
              </label>
              <label>
                {tr('Review or correction reason', 'سبب المراجعة أو التصحيح')}
                <textarea
                  name="reason"
                  required
                  minLength={3}
                  maxLength={500}
                />
              </label>
              <div className="form-actions">
                <button className="button primary" disabled={busy}>
                  <Check size={16} />
                  {tr('Save review', 'حفظ المراجعة')}
                </button>
              </div>
            </form>
          )}
          {modal === 'scenario' && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(() =>
                  post(`icv-cases/${current.id}/scenarios`, {
                    name: f.name,
                    targetYear: Number(f.targetYear),
                    assumptions: {
                      uaeProcurement: f.uaeProcurement,
                      emiratiHires: Number(f.emiratiHires),
                      budget: f.budget,
                      months: Number(f.months),
                    },
                  }),
                );
              }}
            >
              <label>
                {tr('Scenario name', 'اسم السيناريو')}
                <input name="name" required minLength={2} />
              </label>
              <label>
                {tr('Future financial year', 'السنة المالية المستقبلية')}
                <input
                  type="number"
                  name="targetYear"
                  required
                  min={Number(current.periodEnd.slice(0, 4)) + 1}
                  max={2100}
                  defaultValue={Number(current.periodEnd.slice(0, 4)) + 1}
                />
              </label>
              <label>
                {tr(
                  'Planned UAE procurement (AED)',
                  'المشتريات الإماراتية المخططة (درهم)',
                )}
                <input
                  name="uaeProcurement"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  defaultValue="0"
                />
              </label>
              <label>
                {tr('Planned Emirati hires', 'التوظيف الإماراتي المخطط')}
                <input
                  name="emiratiHires"
                  type="number"
                  min="0"
                  required
                  defaultValue="0"
                />
              </label>
              <div className="form-grid">
                <label>
                  {tr('Estimated budget (AED)', 'الميزانية التقديرية (درهم)')}
                  <input
                    name="budget"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    defaultValue="0"
                  />
                </label>
                <label>
                  {tr('Implementation months', 'أشهر التنفيذ')}
                  <input
                    name="months"
                    type="number"
                    min="1"
                    max="60"
                    required
                    defaultValue="12"
                  />
                </label>
              </div>
              <div className="form-actions">
                <button disabled={busy} className="button primary">
                  {tr('Save future assumptions', 'حفظ الافتراضات المستقبلية')}
                </button>
              </div>
            </form>
          )}
          {modal === 'share' && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(() =>
                  post(`icv-cases/${current.id}/engagements`, {
                    cbTenantId: f.cbTenantId,
                    consent: f.consent === 'on',
                    purpose: f.purpose,
                    days: Number(f.days),
                  }),
                );
              }}
            >
              <div className="alert sand">
                {tr(
                  'This grants access to the preliminary case, source documents, fields, queries and future document versions until expiry or revocation. It is not an official engagement.',
                  'يمنح هذا الإجراء الوصول إلى الملف الأولي ومستنداته وحقوله واستفساراته وإصداراته اللاحقة حتى الانتهاء أو الإلغاء. لا يمثل تعاقداً رسمياً.',
                )}
              </div>
              <label>
                {tr('Selected workspace', 'مساحة العمل المختارة')}
                <select name="cbTenantId">
                  {directory?.bodies.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr('Sharing purpose', 'غرض المشاركة')}
                <textarea
                  name="purpose"
                  minLength={10}
                  maxLength={500}
                  required
                  defaultValue={tr(
                    'Preliminary review of ICV preparation evidence, including replacement document versions.',
                    'مراجعة أولية لمستندات إعداد القيمة الوطنية المضافة بما يشمل إصدارات المستندات البديلة.',
                  )}
                />
              </label>
              <label>
                {tr('Access period (days)', 'مدة الوصول (أيام)')}
                <input
                  name="days"
                  type="number"
                  min="1"
                  max="90"
                  required
                  defaultValue="30"
                />
              </label>
              <label className="checkbox">
                <input name="consent" type="checkbox" required />
                {tr(
                  'I am authorised by the company and explicitly consent to this case-level sharing.',
                  'أنا مفوض من الشركة وأوافق صراحةً على مشاركة هذا الملف.',
                )}
              </label>
              <div className="form-actions">
                <button className="button primary" disabled={busy}>
                  <LockKeyhole size={16} />
                  {tr('Grant preliminary access', 'منح وصول أولي')}
                </button>
              </div>
            </form>
          )}
          {modal === 'query' && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(() => post(`icv-cases/${current.id}/queries`, f));
              }}
            >
              <label>
                {tr(
                  'Question or requested correction',
                  'السؤال أو التصحيح المطلوب',
                )}
                <textarea name="body" required minLength={5} maxLength={4000} />
              </label>
              <label>
                {tr(
                  'Field or document reference (optional)',
                  'مرجع الحقل أو المستند (اختياري)',
                )}
                <input name="anchor" maxLength={200} />
              </label>
              <div className="form-actions">
                <button className="button primary" disabled={busy}>
                  {tr('Create query', 'إنشاء استفسار')}
                </button>
              </div>
            </form>
          )}
          {modal === 'certificate' && (
            <form
              onSubmit={(e) => {
                const f = formData(e);
                void act(() => post(`icv-cases/${current.id}/certificates`, f));
              }}
            >
              <div className="alert sand">
                {tr(
                  'First upload the issued file under “Issued official certificate” in the evidence library and allow scanning to finish. Recording does not verify authenticity or change the case to Certified.',
                  'ارفع الشهادة أولاً تحت «الشهادة الرسمية الصادرة» في مكتبة المستندات وانتظر اكتمال الفحص. التسجيل لا يتحقق من أصالتها ولا يغيّر حالة الملف إلى معتمد.',
                )}
              </div>
              <label>
                {tr('Issued certificate file', 'ملف الشهادة الصادرة')}
                <select name="documentId" required>
                  <option value="">
                    {tr('Choose uploaded certificate', 'اختر شهادة مرفوعة')}
                  </option>
                  {current.documents
                    .filter(
                      (d: any) =>
                        d.requirementKey === 'official_certificate' &&
                        ['NEEDS_HUMAN_REVIEW', 'VALID', 'UPLOADED'].includes(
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
                {tr('Certificate number', 'رقم الشهادة')}
                <input name="number" required minLength={2} />
              </label>
              <label>
                {tr('Issuing certifying body', 'جهة التصديق المصدرة')}
                <input name="issuer" required minLength={3} />
              </label>
              <label>
                {tr('Official score as printed', 'الدرجة الرسمية المطبوعة')}
                <input
                  name="score"
                  type="number"
                  min="0"
                  max="111"
                  step="0.0001"
                  required
                />
              </label>
              <div className="form-grid">
                <label>
                  {tr('Issue date', 'تاريخ الإصدار')}
                  <input name="issueDate" type="date" required />
                </label>
                <label>
                  {tr('Expiry date', 'تاريخ الانتهاء')}
                  <input name="expiryDate" type="date" required />
                </label>
              </div>
              <div className="form-actions">
                <button className="button primary" disabled={busy}>
                  {tr('Record certificate', 'تسجيل الشهادة')}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
