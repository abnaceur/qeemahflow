'use client';
import { useState, useEffect } from 'react';
export default function About() {
  const [ar, setAr] = useState(false);
  useEffect(() => {
    document.documentElement.lang = ar ? 'ar' : 'en';
    document.documentElement.dir = ar ? 'rtl' : 'ltr';
  }, [ar]);
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  return (
    <main className="public-information">
      <header>
        <a href="/" className="brand">
          QeemahFlow
        </a>
        <button className="btn secondary" onClick={() => setAr(!ar)}>
          {ar ? 'English' : 'العربية'}
        </button>
      </header>
      <h1>
        {tr(
          'From evidence to ICV readiness.',
          'من المستندات إلى الجاهزية للقيمة الوطنية المضافة.',
        )}
      </h1>
      <p className="public-intro">
        {tr(
          'An independent preparation and certification collaboration platform for UAE companies.',
          'منصة مستقلة لإعداد ملفات القيمة الوطنية المضافة والتعاون في التصديق للشركات في الإمارات.',
        )}
      </p>
      <nav aria-label={tr('Information sections', 'أقسام المعلومات')}>
        <a href="#how">{tr('How it works', 'كيف تعمل')}</a>
        <a href="#security">{tr('Security', 'الأمان')}</a>
        <a href="#privacy">{tr('Privacy', 'الخصوصية')}</a>
        <a href="#contact">{tr('Contact', 'التواصل')}</a>
      </nav>
      <section id="how">
        <h2>{tr('A clear preparation journey', 'رحلة إعداد واضحة')}</h2>
        <ol>
          <li>
            {tr(
              'Create a case for one legal entity and financial year.',
              'أنشئ ملفاً لمنشأة قانونية وسنة مالية واحدة.',
            )}
          </li>
          <li>
            {tr(
              'Upload evidence, inspect extracted values and reconcile supporting ledgers.',
              'ارفع المستندات وافحص القيم المستخرجة وطابق السجلات الداعمة.',
            )}
          </li>
          <li>
            {tr(
              'Resolve validation findings, obtain independent review and approve a locked evidence package.',
              'عالج نتائج التحقق واحصل على مراجعة مستقلة واعتمد حزمة مستندات مثبتة.',
            )}
          </li>
          <li>
            {tr(
              'Authorise access for your selected certifying body, respond to queries and export the preparation pack.',
              'امنح جهة التصديق المختارة صلاحية الوصول وأجب عن الاستفسارات وصدّر حزمة الإعداد.',
            )}
          </li>
          <li>
            {tr(
              'Complete the official process on MoIAT’s ICV Platform and record the externally issued certificate.',
              'أكمل العملية الرسمية على منصة الوزارة وسجل الشهادة الصادرة خارجياً.',
            )}
          </li>
        </ol>
      </section>
      <section id="security">
        <h2>
          {tr('Evidence protected by design', 'حماية المستندات في التصميم')}
        </h2>
        <p>
          {tr(
            'Workspace permissions and case-level consent control document access. Uploaded files are scanned before processing. Original versions are hashed, stored with encryption, and linked to review records. Every material extracted value needs human approval.',
            'تتحكم صلاحيات مساحة العمل والموافقة لكل ملف في الوصول إلى المستندات. تُفحص الملفات قبل المعالجة وتحفظ الإصدارات الأصلية مشفرة ومرتبطة بسجلات المراجعة. تتطلب كل قيمة جوهرية مستخرجة اعتماداً بشرياً.',
          )}
        </p>
        <p>
          {tr(
            'The local POC uses English and Arabic OCR, spreadsheets and manual review. Documents are not sent to a hosted AI provider. No customer data is used to train models.',
            'يستخدم النموذج المحلي التعرف على النصوص الإنجليزية والعربية والجداول والمراجعة اليدوية. لا ترسل المستندات إلى مزود ذكاء اصطناعي مستضاف ولا تستخدم بيانات العملاء لتدريب النماذج.',
          )}
        </p>
      </section>
      <section id="privacy">
        <h2>
          {tr(
            'Privacy and independent-platform boundary',
            'الخصوصية وحدود المنصة المستقلة',
          )}
        </h2>
        <p>
          {tr(
            'QeemahFlow does not issue official ICV certificates or claim MoIAT approval. Estimates require a verified, versioned formula. Current draft rules remain unavailable for submission-ready scoring until practitioner approval.',
            'لا تصدر المنصة شهادات قيمة وطنية رسمية ولا تدعي اعتماد الوزارة. تتطلب التقديرات معادلة موثقة ذات إصدار محدد. تظل القواعد المسودة غير متاحة للتقديرات الجاهزة للتقديم حتى اعتماد المختص.',
          )}
        </p>
        <p>
          {tr(
            'Use synthetic data in the local demonstration. Legal notices, data-processing terms and retention policies are draft documents awaiting business details and UAE legal review. Company owners control collaboration consent and retention requests; legal holds can prevent deletion.',
            'استخدم بيانات اصطناعية في العرض المحلي. إشعارات الخصوصية وشروط معالجة البيانات وسياسات الاحتفاظ مسودات تنتظر معلومات النشاط والمراجعة القانونية الإماراتية. يتحكم مالك الشركة في موافقات التعاون وطلبات الاحتفاظ، وقد يمنع الحجز القانوني الحذف.',
          )}
        </p>
      </section>
      <section id="contact">
        <h2>
          {tr('Contact and official resources', 'التواصل والمراجع الرسمية')}
        </h2>
        <p>
          {tr(
            'For this local POC, contact your workspace owner through your agreed support channel. Public business contact details will be added after the operating entity is confirmed.',
            'للنموذج المحلي، تواصل مع مالك مساحة العمل عبر قناة الدعم المتفق عليها. ستضاف بيانات التواصل العامة بعد تحديد الجهة المشغلة.',
          )}
        </p>
        <a
          href="https://moiat.gov.ae/en/programs/icv-formula"
          rel="noreferrer"
          target="_blank"
        >
          {tr('MoIAT formula and guidance', 'معادلة الوزارة وإرشاداتها')}
        </a>
        <p>
          <a href="https://icv.moiat.gov.ae" rel="noreferrer" target="_blank">
            {tr(
              'Official ICV Platform',
              'المنصة الرسمية للقيمة الوطنية المضافة',
            )}
          </a>
        </p>
      </section>
      <footer>
        <a className="btn primary" href="/">
          {tr('Open your workspace', 'افتح مساحة عملك')}
        </a>
        <p>
          © 2026 QeemahFlow ·{' '}
          {tr('Local proof of concept', 'نموذج إثبات مفهوم محلي')}
        </p>
      </footer>
    </main>
  );
}
