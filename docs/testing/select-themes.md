# Native select themes

10 September 2026 — shared styles in `apps/web/app/experience.css` now explicitly theme select fields, option rows and optgroups. This avoids relying on inheritance from transparent parent controls for browser-owned popup surfaces. Dark is the default; the selected application theme also controls native input colour schemes.

Selected and disabled options have dedicated colours. Case selection now has a solid input surface and visible border. Keyboard navigation, native mobile pickers, focus outlines and forced-colour accessibility remain intact. Native OS/browser highlight colours may take precedence while a menu is open. Checkbox/radio widths no longer stretch their labels across workflow forms.

Regression tests: `tests/e2e/select-theme.spec.ts` covers dark and light company pages, modal forms, pagination selectors, live theme changes, keyboard selection and the expanded administrative resource form at mobile width. Open-menu screenshots are `select-dark-open.png` and `select-light-open.png`; dialog and mobile-admin screenshots are saved alongside them.
