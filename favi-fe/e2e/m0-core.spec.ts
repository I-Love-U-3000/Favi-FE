import { test, expect } from '@playwright/test';
import { registerAndLogin, expectLoadedImages } from './helpers';
import en from '../messages/en.json';

test('M0: register, login, seed feed, open post and Like', async ({ page }) => {
  await registerAndLogin(page, 'en');
  await page.getByRole('button', { name: en.TasteOnboarding.skip, exact: true }).click();
  await expect(page).toHaveURL(/\/en\/home/);
  const card = page.getByRole('article').filter({ has: page.locator('img[src^="/seed-assets/"]') }).first();
  await expect(card).toBeVisible();
  await expectLoadedImages(page, 'article img[src^="/seed-assets/"]');
  await card.getByRole('button', { name: en.HomePage.CommentsLabel, exact: true }).click();
  await expect(page).toHaveURL(/\/en\/posts\//);
  const count = page.getByRole('button', { name: /^(View reactions|No reactions yet)$/ });
  await expect(count).toBeVisible();
  const before = Number((await count.textContent())?.trim());
  expect(Number.isFinite(before)).toBe(true);
  const reaction = page.waitForResponse(response =>
    response.request().method() === 'POST' && /\/reactions(?:\?|$)/.test(response.url())
  );
  await page.getByRole('button', { name: 'react', exact: true }).first().click();
  expect((await reaction).status()).toBe(200);
  await expect(count).toHaveText(String(before + 1));
});
