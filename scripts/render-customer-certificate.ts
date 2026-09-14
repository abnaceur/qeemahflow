import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { customerCertificate } from './customer-certificate';

async function main() {
  const folder = 'demo-assets/al-noor-complete';
  const manifest = JSON.parse(readFileSync(`${folder}/manifest.json`, 'utf8'));
  const escape = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c]!,
    );
  const html = customerCertificate(
    escape(manifest.company),
    escape(manifest.licence),
    manifest.result.score,
  );
  writeFileSync(`${folder}/sample-certificate.html`, html);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    await page.pdf({
      path: `${folder}/sample-certificate.pdf`,
      format: 'A4',
      printBackground: true,
    });
  } finally {
    await browser.close();
  }
}
void main();
