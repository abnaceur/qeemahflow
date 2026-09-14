import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const snapshot = JSON.parse(
  readFileSync('docs/compliance/cb-directory-snapshot.json', 'utf8'),
);
const html =
  readFileSync('.cache/sources/icv-directory.html', 'utf8') +
  readFileSync('.cache/sources/icv-directory-2.html', 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
// Parse source markup in an inert document, never execute its scripts.
const profiles = await page.evaluate(
  ({ html, names }) => {
    const document = new DOMParser().parseFromString(html, 'text/html');
    return Object.fromEntries(
      names.map((name) => {
        const title = [...document.querySelectorAll('h5')].find(
          (h) => h.textContent.trim() === name,
        );
        if (!title) throw new Error('Missing directory entry: ' + name);
        const card = title.parentElement;
        const rows = [...card.children].filter((e) => e.tagName === 'DIV');
        const first = rows[0];
        const designation = first?.children[0]?.textContent.trim() || '';
        const contact = first?.children[1]?.textContent.trim() || '';
        const phones = [
          ...new Set(
            [...card.querySelectorAll('a[href^="tel:"]')].map((a) =>
              a.textContent.trim(),
            ),
          ),
        ];
        return [name, { contact, designation, phones }];
      }),
    );
  },
  { html, names: snapshot.bodies.map((b) => b.name) },
);
await browser.close();
writeFileSync(
  'demo-assets/cb-company-profiles.json',
  JSON.stringify(
    { source: snapshot.source, retrievedAt: snapshot.retrievedAt, profiles },
    null,
    2,
  ) + '\n',
);
console.log(
  `Generated ${Object.keys(profiles).length} directory-sourced contact profiles`,
);
