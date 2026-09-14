import { test, expect, type Page } from '@playwright/test';

async function assertSelectTheme(page: Page, theme: 'dark' | 'light') {
  await expect(page.locator('select:visible').first()).toBeVisible();
  const controls = await page.locator('select:visible').evaluateAll((nodes) =>
    nodes.map((node) => {
      const s = getComputedStyle(node);
      return {
        scheme: s.colorScheme,
        background: s.backgroundColor,
        color: s.color,
        options: Array.from(node.querySelectorAll('option')).map((option) => {
          const o = getComputedStyle(option);
          return {
            background: o.backgroundColor,
            color: o.color,
            selected: option.selected,
            disabled: option.disabled,
          };
        }),
      };
    }),
  );
  const input = theme === 'dark' ? 'rgb(10, 25, 37)' : 'rgb(255, 255, 255)';
  const foreground =
    theme === 'dark' ? 'rgb(237, 246, 245)' : 'rgb(11, 31, 51)';
  const selected = theme === 'dark' ? 'rgb(147, 235, 221)' : 'rgb(8, 107, 97)';
  const selectedText =
    theme === 'dark' ? 'rgb(7, 19, 31)' : 'rgb(247, 249, 250)';
  for (const control of controls) {
    expect(control.scheme).toBe(theme);
    expect(control.background).toBe(input);
    expect(control.color).toBe(foreground);
    for (const option of control.options.filter((o) => !o.disabled)) {
      expect(option.background).toBe(option.selected ? selected : input);
      expect(option.color).toBe(option.selected ? selectedText : foreground);
    }
  }
}

for (const theme of ['dark', 'light'] as const) {
  test(`${theme} select surfaces cover company, dialogs, pagination and administration`, async ({
    page,
  }) => {
    await page.addInitScript(
      (theme) => localStorage.setItem('qf-theme', theme),
      theme,
    );
    const login = async (id: string) => {
      await page.request.post('/api/v1/auth/demo-session', {
        headers: { Origin: 'http://localhost:3000' },
        data: { membershipId: `40000000-0000-4000-8000-00000000000${id}` },
      });
    };
    await login('1');
    for (const view of [
      'documents',
      'imports',
      'team',
      'notifications',
      'entities',
    ]) {
      await page.goto(`/?view=${view}`);
      await assertSelectTheme(page, theme);
    }
    await page.getByRole('button', { name: 'Add entity', exact: true }).click();
    await expect(page.locator('select[name="emirate"]')).toBeVisible();
    await assertSelectTheme(page, theme);
    await page.locator('select[name="emirate"]').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.locator('select[name="emirate"]')).toHaveCSS(
      'outline-style',
      'solid',
    );
    await page.screenshot({ path: `docs/testing/select-${theme}-dialog.png` });

    await page.goto('/?view=notifications');
    const language = page.locator('select[name="locale"]');
    await language.waitFor();
    await language.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await expect(language).toHaveValue('ar');
    // Theme changes must restyle already mounted options, not just new pages.
    await page
      .getByRole('button', {
        name: `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`,
      })
      .click();
    await assertSelectTheme(page, theme === 'dark' ? 'light' : 'dark');

    await login('5');
    await page.goto('/');
    await page
      .getByRole('button', { name: 'Regulatory resources', exact: true })
      .click();
    await page.getByText('Register a draft resource', { exact: true }).click();
    await expect(page.locator('select[name="kind"]')).toBeVisible();
    await assertSelectTheme(page, theme);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `docs/testing/select-${theme}-admin-mobile.png`,
    });
  });
}
