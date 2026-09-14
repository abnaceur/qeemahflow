'use client';
import { useEffect, useState, useId } from 'react';
import { Sparkles, ShieldCheck, FileSearch } from 'lucide-react';
import { PaginatedList } from './collections';

async function api(path: string, data?: unknown, signal?: AbortSignal) {
  const response = await fetch('/api/v1/' + path, {
    method: data ? 'POST' : 'GET',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.detail || result.message || 'Review request failed');
  return result;
}
export function CbAiReview({
  c,
  locale,
  refresh,
}: {
  c: any;
  locale: 'en' | 'ar';
  refresh: () => Promise<unknown>;
}) {
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const [data, setData] = useState<any>(null);
  const [model, setModel] = useState('qwen3.5:4b');
  const [check, setCheck] = useState('IDENTITY');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState<any[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const setupId = useId();
  const checkName = (value: string) =>
    ({
      IDENTITY: tr('Company identity', 'هوية الشركة'),
      PERIOD: tr('Reporting period', 'الفترة المالية'),
      REVISION: tr('Evidence changes', 'تغييرات الأدلة'),
      ELIGIBILITY: tr('Eligibility questions', 'أسئلة الأهلية'),
    })[value] || value;
  const statusName = (run: any) =>
    run.stale
      ? tr('Evidence changed', 'تغيرت الأدلة')
      : run.interrupted
        ? tr('Review interrupted', 'توقفت المراجعة')
        : run.status === 'RUNNING'
          ? tr('Review in progress', 'المراجعة جارية')
          : run.status === 'FAILED'
            ? tr('Review unavailable', 'المراجعة غير متاحة')
            : run.result?.assessment === 'INSUFFICIENT_EVIDENCE'
              ? tr('More evidence needed', 'يلزم المزيد من الأدلة')
              : run.result?.findings?.length
                ? tr('Ready for your review', 'جاهزة لمراجعتك')
                : tr('No observations in excerpts', 'لا ملاحظات في المقتطفات');
  const decisionName = (value: string) =>
    value === 'PUBLISH_QUERY'
      ? tr('Sent to company', 'أُرسلت إلى الشركة')
      : value === 'DISMISS'
        ? tr('Dismissed by reviewer', 'استبعدها المراجع')
        : tr('Saved as internal note', 'حُفظت كملاحظة داخلية');
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const next = await api(
          `icv-cases/${c.id}/ai-reviews`,
          undefined,
          controller.signal,
        );
        if (!controller.signal.aborted) setData(next);
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [c.id]);
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      setData(await api(`icv-cases/${c.id}/ai-reviews`));
      setOlder([]);
      setCursor(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const runs = [...(data?.runs || []), ...older].filter(
    (run, index, all) => all.findIndex((r) => r.id === run.id) === index,
  );
  const selected = runs.find((run) => run.id === selectedId) || runs[0];
  return (
    <section className="panel workflow-panel cb-assistant" aria-busy={busy}>
      <header className="cb-assistant-heading">
        <span className="cb-assistant-icon">
          <Sparkles size={24} aria-hidden="true" />
        </span>
        <div>
          <h2>
            {tr('AI CB review assistant', 'مساعد المراجعة الذكي لجهة التصديق')}
          </h2>
          <p>
            {tr(
              'Compare evidence. Review observations. Decide what to share.',
              'قارن الأدلة، وراجع الملاحظات، وحدد ما تريد مشاركته.',
            )}
          </p>
        </div>
        <span className="cb-review-badge">
          <ShieldCheck size={15} aria-hidden="true" />
          {tr('Private to your CB', 'خاص بجهة التصديق')}
        </span>
      </header>
      <div className="cb-review-notice">
        {tr(
          'Experimental · Not CB-validated. You remain the decision-maker. Only selected text is checked; no observations does not mean approval or certification.',
          'تجريبي · غير معتمد من جهة تصديق. ملاحظات أولية فقط وليست اعتماداً للمستندات أو شهادة. تُراجع مقتطفات محدودة من النص المستخرج وليس جميع الصفحات والصور. غياب الملاحظات لا يعني اجتياز الملف.',
        )}
      </div>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {!data && !error && (
        <p role="status">
          {tr('Loading review workspace…', 'جارٍ تحميل مساحة المراجعة…')}
        </p>
      )}
      {data && !data.enabled && (
        <p>
          {tr(
            'Local model service is disabled. Enable the optional AI Compose configuration; no cloud fallback is used.',
            'خدمة النموذج المحلي غير مفعلة. فعّل إعداد الذكاء الاختياري؛ لا يُستخدم بديل سحابي.',
          )}
        </p>
      )}
      <form
        id={setupId}
        className="cb-review-setup"
        onSubmit={(e) => {
          e.preventDefault();
          void act(async () => {
            const started = await api(`icv-cases/${c.id}/ai-reviews`, {
              model,
              locale,
              check,
            });
            setSelectedId(started.id);
          });
        }}
      >
        <div className="cb-review-setup-title">
          <span className="cb-review-step">1</span>
          <div>
            <h3>{tr('Choose what to check', 'اختر ما تريد فحصه')}</h3>
            <p>
              {tr(
                'Start a focused review manually. Uploading evidence does not trigger AI.',
                'ابدأ فحصاً محدداً يدوياً. رفع الأدلة لا يشغّل الذكاء الاصطناعي تلقائياً.',
              )}
            </p>
          </div>
        </div>
        <div className="cb-review-controls">
          <label>
            {tr('Focused check', 'الفحص المحدد')}
            <select
              aria-label={tr('Focused check', 'الفحص المحدد')}
              value={check}
              onChange={(e) => setCheck(e.target.value)}
            >
              <option value="IDENTITY">
                {tr('Company identity', 'هوية الشركة')}
              </option>
              <option value="PERIOD">
                {tr('Reporting period', 'الفترة المالية')}
              </option>
              <option value="REVISION">
                {tr('Current vs previous evidence', 'الأدلة الحالية والسابقة')}
              </option>
              <option value="ELIGIBILITY">
                {tr(
                  'Eligibility against approved clauses',
                  'الأهلية وفق المواد المعتمدة',
                )}
              </option>
            </select>
          </label>
          <details className="cb-model-settings">
            <summary>
              {tr('Model settings', 'إعدادات النموذج')} ·{' '}
              {model === 'qwen3.5:4b' ? 'Qwen3.5 4B' : 'Phi-4 mini'}
            </summary>
            <label>
              {tr('Local model', 'النموذج المحلي')}
              <select
                aria-label={tr('Local model', 'النموذج المحلي')}
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                <option value="qwen3.5:4b">Qwen3.5 4B</option>
                <option value="phi4-mini:3.8b">
                  {tr(
                    'Phi-4 mini 3.8B — comparison only; not CB-qualified',
                    'Phi-4 mini 3.8B — للمقارنة فقط؛ غير معتمد من جهة تصديق',
                  )}
                </option>
              </select>
            </label>
          </details>
          <button
            className="btn primary"
            disabled={
              busy ||
              !data?.enabled ||
              data?.runs.some(
                (run: any) => run.status === 'RUNNING' && !run.interrupted,
              )
            }
          >
            {tr('Run preliminary review', 'تشغيل المراجعة الأولية')}
          </button>
        </div>
        <p className="cb-review-helper">
          {tr(
            'Results stay private until you explicitly send an edited question to the company.',
            'تظل النتائج خاصة حتى ترسل سؤالاً معدلاً إلى الشركة صراحةً.',
          )}
        </p>
      </form>
      {data && !runs.length && (
        <div className="cb-review-empty">
          <FileSearch size={32} aria-hidden="true" />
          <h3>
            {tr('Your first review starts here', 'ابدأ مراجعتك الأولى هنا')}
          </h3>
          <p>
            {tr(
              'Choose a check above. Observations will appear here with the source evidence and your next actions.',
              'اختر فحصاً أعلاه. ستظهر الملاحظات هنا مع الأدلة المصدرية والإجراءات التالية.',
            )}
          </p>
        </div>
      )}
      {!!runs.length && (
        <details className="cb-review-history">
          <summary>
            {tr('Review history', 'سجل المراجعات')} · {runs.length}{' '}
            {tr('loaded', 'محمّلة')}
          </summary>
          <PaginatedList
            label="AI review history"
            locale={locale}
            resetKey={c.id}
          >
            {runs.map((run: any) => (
              <button
                key={run.id}
                type="button"
                className="cb-history-item"
                aria-pressed={selected?.id === run.id}
                onClick={() => setSelectedId(run.id)}
              >
                <span>
                  <strong>{checkName(run.context.check || 'IDENTITY')}</strong>
                  <small>
                    {new Date(run.createdAt).toLocaleString(
                      locale === 'ar' ? 'ar-AE' : 'en-GB',
                    )}
                  </small>
                </span>
                <span>{statusName(run)}</span>
              </button>
            ))}
          </PaginatedList>
        </details>
      )}
      {selected &&
        [selected].map((run: any) => (
          <article key={run.id} className="cb-review-result">
            <header className="cb-result-heading">
              <div>
                <span className="cb-review-eyebrow">
                  {tr('2 · Review the observations', '٢ · راجع الملاحظات')}
                </span>
                <h3>{checkName(run.context.check || 'IDENTITY')}</h3>
                <p>
                  {new Date(run.createdAt).toLocaleString(
                    locale === 'ar' ? 'ar-AE' : 'en-GB',
                  )}
                </p>
              </div>
              <span
                className={`cb-review-badge ${run.stale || run.status === 'FAILED' ? 'cb-review-attention' : ''}`}
              >
                {statusName(run)}
              </span>
            </header>
            {run.stale && (
              <div className="cb-review-notice">
                {tr(
                  'This review refers to earlier evidence. Decisions are disabled. Choose the same check above and run it again against the current evidence.',
                  'ترتبط هذه المراجعة بأدلة سابقة. القرارات معطلة. اختر الفحص نفسه أعلاه وأعد تشغيله على الأدلة الحالية.',
                )}{' '}
                <a href={`#${setupId}`}>
                  {tr('Back to review setup', 'العودة لإعداد المراجعة')}
                </a>
              </div>
            )}
            <details className="cb-run-details">
              <summary>{tr('Technical details', 'التفاصيل التقنية')}</summary>
              <p>
                {run.model} · {run.skillVersion} ·{' '}
                {run.result?.execution || run.status}
                {run.durationMs != null &&
                  ` · ${(run.durationMs / 1000).toFixed(1)}s`}
              </p>
            </details>
            {run.status === 'RUNNING' && !run.interrupted && (
              <p role="status" className="cb-review-progress">
                {tr(
                  'Review running locally. You may continue working; results will appear here. CPU inference can take several minutes.',
                  'تجري المراجعة محلياً. يمكنك متابعة العمل وستظهر النتائج هنا. قد يستغرق الاستدلال عدة دقائق.',
                )}
              </p>
            )}
            {run.error && (
              <div className="cb-review-notice" role="alert">
                <strong>
                  {tr('No review decision was made.', 'لم يُتخذ قرار مراجعة.')}
                </strong>
                <p>{run.error}</p>
                <a href={`#${setupId}`}>
                  {tr(
                    'Return to setup to retry',
                    'العودة للإعداد لإعادة المحاولة',
                  )}
                </a>
              </div>
            )}
            <details>
              <summary>
                {tr('Evidence coverage and limitations', 'نطاق الأدلة والقيود')}
              </summary>
              <ul>
                {[
                  ...(run.context.limitations || []),
                  ...(run.result?.limitations || []),
                ].map((limitation: string, i: number) => (
                  <li key={i}>{limitation}</li>
                ))}
              </ul>
              <PaginatedList
                label="AI evidence coverage"
                contextLabel={run.id}
                locale={locale}
                resetKey={run.id}
              >
                {run.context.coverage.map((entry: any) => (
                  <p key={entry.documentId}>
                    {entry.name} ·{' '}
                    {entry.historical
                      ? tr('Previous version', 'إصدار سابق')
                      : tr('Current version', 'الإصدار الحالي')}{' '}
                    · {entry.includedCharacters}/{entry.availableCharacters}{' '}
                    {tr('extracted characters included', 'حرف مستخرج مضمن')} ·{' '}
                    {entry.status}
                  </p>
                ))}
              </PaginatedList>
              <p>
                {tr(
                  'Retrieved excerpts above are not full-document coverage. Selected passage counts below describe the focused model input; preflight abstention means no model review occurred.',
                  'المقتطفات المسترجعة ليست تغطية كاملة للمستند. يوضح العدد أدناه المقاطع المختارة؛ الامتناع الأولي يعني عدم تشغيل النموذج.',
                )}
              </p>
              <PaginatedList
                label="Focused passage coverage"
                contextLabel={run.id}
                locale={locale}
                resetKey={run.id}
              >
                {(run.context.selection?.sources || []).map((s: any) => (
                  <p key={s.sourceId}>
                    {s.label} · {s.selectedCharacters}{' '}
                    {tr('selected characters', 'حرف مختار')} {s.warning || ''}
                  </p>
                ))}
              </PaginatedList>
            </details>
            <details>
              <summary>
                {tr(
                  'Separate deterministic validation results',
                  'نتائج التحقق الحسابي المنفصلة',
                )}
              </summary>
              <PaginatedList
                label="Deterministic checks"
                contextLabel={run.id}
                locale={locale}
                resetKey={run.id}
              >
                {run.context.systemFindings
                  ?.filter((f: any) => f.outcome === 'FAIL')
                  .map((f: any) => (
                    <p key={f.id}>
                      {f.severity} · {locale === 'ar' ? f.ar : f.en}
                    </p>
                  ))}
              </PaginatedList>
            </details>
            {run.status === 'COMPLETED' && !run.result?.findings.length && (
              <p>
                {tr(
                  'No supported observations were generated. Human review is still required.',
                  'لم تُنتج ملاحظات مدعومة. تظل المراجعة البشرية مطلوبة.',
                )}
              </p>
            )}
            {!!run.result?.findings.length && (
              <PaginatedList
                label="AI draft findings"
                contextLabel={run.id}
                locale={locale}
                resetKey={run.id}
              >
                {run.result?.findings.map((finding: any, index: number) => (
                  <section key={index} className="cb-finding">
                    <h4>
                      <span className="cb-review-step">{index + 1}</span>
                      {finding.title}
                    </h4>
                    <p>{finding.detail}</p>
                    <div className="cb-evidence-comparison">
                      {finding.citations.map((citation: any, i: number) => {
                        const source = run.context.sources.find(
                          (s: any) => s.id === citation.sourceId,
                        );
                        return (
                          <blockquote key={i}>
                            <span className="cb-review-eyebrow">
                              {source?.id === 'case-manifest'
                                ? tr('Case information', 'معلومات الملف')
                                : source?.historical
                                  ? tr('Previous evidence', 'الأدلة السابقة')
                                  : tr('Submitted evidence', 'الأدلة المقدمة')}
                            </span>
                            <p>{citation.quote}</p>
                            <small>{source?.label}</small>
                            {source?.documentId && (
                              <a
                                className="btn secondary"
                                href={`/api/v1/documents/${source.documentId}/download`}
                              >
                                {tr(
                                  'Open source evidence',
                                  'فتح المستند المصدر',
                                )}
                              </a>
                            )}
                          </blockquote>
                        );
                      })}
                    </div>
                    {finding.ruleIds.map((id: string) => (
                      <p key={id}>
                        {
                          run.context.references.find(
                            (ref: any) => ref.id === id,
                          )?.source
                        }
                      </p>
                    ))}
                    {!finding.ruleIds.length && (
                      <p>
                        {tr(
                          'No approved rule cited. Treat this as a question, not a regulatory conclusion.',
                          'لا توجد إحالة إلى قاعدة معتمدة. تعامل معها كسؤال وليس استنتاجاً تنظيمياً.',
                        )}
                      </p>
                    )}
                    {run.decisions[index] ? (
                      <p className="cb-decision-saved">
                        <strong>
                          {decisionName(run.decisions[index].decision)}
                        </strong>{' '}
                        · {run.decisions[index].note}
                      </p>
                    ) : (
                      <form
                        className="cb-decision-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = new FormData(e.currentTarget);
                          void act(() =>
                            api(`ai-reviews/${run.id}/decisions`, {
                              index,
                              decision: form.get('decision'),
                              note: form.get('note'),
                            }),
                          );
                        }}
                      >
                        <h5>
                          {tr(
                            '3 · Choose the next action',
                            '٣ · اختر الإجراء التالي',
                          )}
                        </h5>
                        <label>
                          {tr(
                            'CB-reviewed comment / company question',
                            'تعليق المراجع / سؤال الشركة',
                          )}
                          <textarea
                            rows={4}
                            name="note"
                            required
                            minLength={10}
                            maxLength={2000}
                            value={
                              notes[`${run.id}:${index}`] ??
                              finding.suggestedQuestion
                            }
                            onChange={(event) =>
                              setNotes((current) => ({
                                ...current,
                                [`${run.id}:${index}`]: event.target.value,
                              }))
                            }
                            disabled={run.stale}
                          />
                        </label>
                        <label>
                          {tr('Human decision', 'القرار البشري')}
                          <select
                            aria-label={tr('Human decision', 'القرار البشري')}
                            name="decision"
                            value={
                              choices[`${run.id}:${index}`] || 'ACCEPT_NOTE'
                            }
                            onChange={(e) =>
                              setChoices((prior) => ({
                                ...prior,
                                [`${run.id}:${index}`]: e.target.value,
                              }))
                            }
                            disabled={run.stale}
                          >
                            <option value="ACCEPT_NOTE">
                              {tr(
                                'Keep as internal reviewed note',
                                'حفظ كملاحظة داخلية مراجعة',
                              )}
                            </option>
                            <option value="DISMISS">
                              {tr(
                                'Dismiss with reason',
                                'استبعاد مع ذكر السبب',
                              )}
                            </option>
                            <option value="PUBLISH_QUERY">
                              {tr(
                                'Send edited question to company',
                                'إرسال السؤال المعدل للشركة',
                              )}
                            </option>
                          </select>
                        </label>
                        <p className="cb-review-helper" aria-live="polite">
                          {choices[`${run.id}:${index}`] === 'PUBLISH_QUERY'
                            ? tr(
                                'Company-visible: your edited text will be sent as a review question. Include the relevant evidence details.',
                                'ظاهر للشركة: سيُرسل نصك المعدل كسؤال مراجعة. أدرج تفاصيل الأدلة ذات الصلة.',
                              )
                            : tr(
                                'Internal only: this decision and comment remain private to the CB.',
                                'داخلي فقط: يظل هذا القرار والتعليق خاصين بجهة التصديق.',
                              )}
                        </p>
                        <button
                          className="btn secondary"
                          disabled={busy || run.stale}
                        >
                          {choices[`${run.id}:${index}`] === 'PUBLISH_QUERY'
                            ? tr(
                                'Send question to company',
                                'إرسال السؤال للشركة',
                              )
                            : choices[`${run.id}:${index}`] === 'DISMISS'
                              ? tr('Dismiss finding', 'استبعاد الملاحظة')
                              : tr(
                                  'Save internal note',
                                  'حفظ الملاحظة الداخلية',
                                )}
                        </button>
                      </form>
                    )}
                  </section>
                ))}
              </PaginatedList>
            )}
          </article>
        ))}
      {(cursor || (!older.length && data?.nextCursor)) && (
        <button
          className="btn secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void api(
              `icv-cases/${c.id}/ai-reviews?cursor=${cursor || data.nextCursor}`,
            )
              .then((next) => {
                setOlder((prior) => [...prior, ...next.runs]);
                setCursor(next.nextCursor);
              })
              .catch((e) => setError(e.message))
              .finally(() => setBusy(false));
          }}
        >
          {tr('Load older reviews', 'تحميل المراجعات الأقدم')}
        </button>
      )}
    </section>
  );
}
