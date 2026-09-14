'use client';

import {
  Children,
  isValidElement,
  useId,
  useState,
  type ReactNode,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  X,
} from 'lucide-react';

type Props = {
  children: ReactNode;
  label: string;
  contextLabel?: string;
  locale?: 'en' | 'ar';
  pageSize?: number;
  resetKey?: string;
  searchable?: boolean;
  list?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => Promise<void>;
};

const labels: Record<string, string> = {
  'Shared cases': 'الحالات المشتركة',
  'Legal entities': 'المنشآت القانونية',
  'Document versions': 'إصدارات المستندات',
  'Validation findings': 'نتائج التحقق',
  Scenarios: 'السيناريوهات',
  'Available demo bodies': 'جهات العرض المتاحة',
  Engagements: 'الارتباطات',
  'Review queries': 'استفسارات المراجعة',
  Responses: 'الردود',
  Certificates: 'الشهادات',
  'Activity records': 'سجل النشاط',
  'Evidence requirements': 'متطلبات المستندات',
  'Extracted fields': 'القيم المستخرجة',
  'Spreadsheet rows': 'صفوف جدول البيانات',
  Imports: 'الاستيرادات',
  'Import errors': 'أخطاء الاستيراد',
  'Review snapshots': 'لقطات المراجعة',
  Calculations: 'الحسابات',
  Workspaces: 'مساحات العمل',
  Members: 'الأعضاء',
  Invitations: 'الدعوات',
  Notifications: 'الإشعارات',
  'Processing jobs': 'مهام المعالجة',
  'Case engagements': 'ارتباطات الحالة',
  'Deletion requests': 'طلبات الحذف',
  'Certificate verification': 'التحقق من الشهادات',
  'Support grants': 'صلاحيات الدعم',
  'Scenario results': 'نتائج السيناريوهات',
  'Regulatory resources': 'الموارد التنظيمية',
  'Reviewed directory': 'الدليل المراجع',
  Organisations: 'المؤسسات',
  'Audit events': 'أحداث التدقيق',
  'Support requests': 'طلبات الدعم',
  Administrators: 'المسؤولون',
  'Certifying bodies': 'جهات التصديق',
};

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (isValidElement<{ children?: ReactNode; value?: string }>(node))
    return textOf(node.props.children) + ' ' + (node.props.value || '');
  return '';
}

function useCollection({ children, pageSize = 10, resetKey = '' }: Props) {
  const [settings, setSettings] = useState({
    page: 1,
    size: pageSize,
    query: '',
    key: resetKey,
  });
  // Derive the reset immediately: no old-case records or empty last page flashes.
  const current =
    settings.key === resetKey
      ? settings
      : { ...settings, page: 1, query: '', key: resetKey };
  const update = (changes: Partial<typeof settings>) =>
    setSettings({ ...current, ...changes });
  const all = Children.toArray(children);
  const query = current.query.trim().toLocaleLowerCase();
  const filtered = query
    ? all.filter((node) => textOf(node).toLocaleLowerCase().includes(query))
    : all;
  const pages = Math.max(1, Math.ceil(filtered.length / current.size));
  const page = Math.min(current.page, pages);
  return {
    all,
    filtered,
    query: current.query,
    page,
    pages,
    size: current.size,
    update,
    visible: filtered.slice((page - 1) * current.size, page * current.size),
  };
}

type Collection = ReturnType<typeof useCollection>;
function CollectionTools({
  collection: c,
  label,
  locale = 'en',
  searchable = true,
  hasMore,
}: Props & { collection: Collection }) {
  label = locale === 'ar' ? labels[label] || label : label;
  const id = useId();
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  return (
    <div className="collection-toolbar">
      <div className="collection-heading">
        <strong>{label}</strong>
        <span className="collection-count">
          {c.filtered.length.toLocaleString(locale)}{' '}
          {hasMore ? tr('loaded', 'محمّل') : tr('items', 'عناصر')}
        </span>
      </div>
      {searchable && (c.all.length > 5 || c.query) && (
        <div className="collection-search">
          <Search size={16} aria-hidden="true" />
          <label className="sr-only" htmlFor={id}>
            {tr('Search', 'بحث في')} {label}
          </label>
          <input
            id={id}
            type="search"
            placeholder={tr(
              `Search ${label.toLowerCase()}…`,
              `بحث في ${label}…`,
            )}
            value={c.query}
            onChange={(e) => c.update({ query: e.target.value, page: 1 })}
          />
          {c.query && (
            <button
              type="button"
              className="icon-button"
              aria-label={tr('Clear search', 'مسح البحث')}
              onClick={() => c.update({ query: '', page: 1 })}
            >
              <X size={15} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Pagination({
  collection: c,
  label,
  locale = 'en',
  hasMore,
  onLoadMore,
  contextLabel,
}: Props & { collection: Collection }) {
  label = locale === 'ar' ? labels[label] || label : label;
  const [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const first = c.filtered.length ? (c.page - 1) * c.size + 1 : 0;
  const pages = [...new Set([1, c.page - 1, c.page, c.page + 1, c.pages])]
    .filter((p) => p >= 1 && p <= c.pages)
    .sort((a, b) => a - b);
  const change = (page: number) => c.update({ page });
  return (
    <div className="collection-footer">
      <p className="collection-range" role="status" aria-live="polite">
        {first.toLocaleString(locale)}–
        {Math.min(c.page * c.size, c.filtered.length).toLocaleString(locale)}{' '}
        {tr('of', 'من')} {c.filtered.length.toLocaleString(locale)}
        {hasMore ? ` ${tr('loaded records', 'سجل محمّل')}` : ''}
      </p>
      <label className="collection-size">
        {tr('Per page', 'لكل صفحة')}
        <select
          aria-label={`${label}: ${tr('items per page', 'عناصر لكل صفحة')}`}
          value={c.size}
          onChange={(e) => c.update({ size: Number(e.target.value), page: 1 })}
        >
          {[5, 10, 25, 50].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
      <nav
        className="pagination"
        aria-label={`${label} ${tr('pagination', 'ترقيم الصفحات')}${contextLabel ? ` — ${contextLabel}` : ''}`}
      >
        <button
          type="button"
          disabled={c.page === 1}
          aria-label={tr('First page', 'الصفحة الأولى')}
          onClick={() => change(1)}
        >
          <ChevronsLeft size={16} />
        </button>
        <button
          type="button"
          disabled={c.page === 1}
          aria-label={tr('Previous page', 'الصفحة السابقة')}
          onClick={() => change(c.page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        {pages.map((page, i) => (
          <span className="pagination-slot" key={page}>
            {i > 0 && page - pages[i - 1] > 1 && (
              <span aria-hidden="true" className="pagination-gap">
                …
              </span>
            )}
            <button
              type="button"
              aria-label={`${tr('Page', 'الصفحة')} ${page}`}
              aria-current={page === c.page ? 'page' : undefined}
              onClick={() => change(page)}
            >
              {page.toLocaleString(locale)}
            </button>
          </span>
        ))}
        <button
          type="button"
          disabled={c.page === c.pages}
          aria-label={tr('Next page', 'الصفحة التالية')}
          onClick={() => change(c.page + 1)}
        >
          <ChevronRight size={16} />
        </button>
        <button
          type="button"
          disabled={c.page === c.pages}
          aria-label={tr('Last page', 'الصفحة الأخيرة')}
          onClick={() => change(c.pages)}
        >
          <ChevronsRight size={16} />
        </button>
      </nav>
      {hasMore && onLoadMore && (
        <button
          type="button"
          className="btn secondary collection-load"
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            setError('');
            try {
              await onLoadMore();
            } catch (e) {
              setError(
                e instanceof Error
                  ? e.message
                  : tr('Unable to load records', 'تعذر تحميل السجلات'),
              );
            } finally {
              setLoading(false);
            }
          }}
        >
          {loading
            ? tr('Loading…', 'جارٍ التحميل…')
            : tr('Load more records', 'تحميل المزيد من السجلات')}
        </button>
      )}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function PaginatedList(props: Props) {
  const collection = useCollection(props);
  const tr = (en: string, ar: string) => (props.locale === 'ar' ? ar : en);
  const Shell = props.list ? 'li' : 'div';
  return (
    <>
      <Shell className="collection-chrome">
        <CollectionTools {...props} collection={collection} />
      </Shell>
      {collection.visible.length ? (
        collection.visible
      ) : (
        <Shell className="collection-empty">
          <Search size={22} aria-hidden="true" />
          <strong>
            {collection.query
              ? tr('No matching records', 'لا توجد سجلات مطابقة')
              : tr('No records yet', 'لا توجد سجلات بعد')}
          </strong>
          <p>
            {collection.query
              ? tr(
                  'Try another search or clear the filter.',
                  'جرّب بحثاً آخر أو امسح عامل التصفية.',
                )
              : tr(
                  'New records will appear here.',
                  'ستظهر السجلات الجديدة هنا.',
                )}
          </p>
        </Shell>
      )}
      <Shell className="collection-chrome">
        <Pagination {...props} collection={collection} />
      </Shell>
    </>
  );
}

export function PaginatedTable(props: Props) {
  const parts = Children.toArray(props.children);
  const body = parts.find(
    (node) => isValidElement(node) && node.type === 'tbody',
  );
  const rows = isValidElement<{ children: ReactNode }>(body)
    ? body.props.children
    : [];
  const collection = useCollection({ ...props, children: rows });
  return (
    <div className="paged-table">
      <CollectionTools {...props} collection={collection} />
      <div
        className="collection-table-scroll"
        tabIndex={0}
        role="region"
        aria-label={props.label}
      >
        <table>
          {parts.filter((node) => node !== body)}
          <tbody>
            {collection.visible.length ? (
              collection.visible
            ) : (
              <tr>
                <td colSpan={100} className="collection-empty">
                  {props.locale === 'ar'
                    ? 'لا توجد سجلات مطابقة'
                    : 'No matching records'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination {...props} collection={collection} />
    </div>
  );
}
