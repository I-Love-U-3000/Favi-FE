import { test, expect } from '@playwright/test';
import { registerAndLogin } from './helpers';
import en from '../messages/en.json';

test('M6: single-click like on post detail reflects server state across reload', async ({ page }) => {
  await registerAndLogin(page, 'en');
  await page.getByRole('button', { name: en.TasteOnboarding.skip, exact: true }).click();
  await expect(page).toHaveURL(/\/en\/home/);

  const card = page.getByRole('article').first();
  await expect(card).toBeVisible();
  await card.getByTitle(en.HomePage.CommentsLabel, { exact: true }).click();
  await expect(page).toHaveURL(/\/en\/posts\//);

  const count = page.getByTitle(/^(View reactions|No reactions yet)$/);
  await expect(count).toBeVisible();
  const initialCount = Number((await count.textContent())?.trim());
  expect(Number.isFinite(initialCount)).toBe(true);

  const likeBtn = page.getByRole('button', { name: 'react', exact: true }).first();
  await expect(likeBtn).toBeVisible();

  let postCount = 0;
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/reactions\?type=Like/.test(req.url())) {
      postCount += 1;
    }
  });

  // 1. Click main Like button once -> sends 1 POST reactions?type=Like (2xx), shows 👍, count + 1
  const likeResponsePromise = page.waitForResponse(
    (res) => res.request().method() === 'POST' && /\/reactions\?type=Like/.test(res.url())
  );
  await likeBtn.click();
  const likeRes = await likeResponsePromise;
  expect(likeRes.ok()).toBe(true);
  expect(postCount).toBe(1);
  await expect(count).toHaveText(String(initialCount + 1));

  // 2. Reload -> still shows 👍 and count remains initialCount + 1
  await page.reload();
  const countAfterReload = page.getByTitle(/^(View reactions|No reactions yet)$/);
  await expect(countAfterReload).toHaveText(String(initialCount + 1));
  const likedBtnAfterReload = page.locator('button', { hasText: '👍' }).first();
  await expect(likedBtnAfterReload).toBeVisible();

  // 3. Click again -> unlike (toggle), reload -> back to initial state
  const unlikeResponsePromise = page.waitForResponse(
    (res) => res.request().method() === 'POST' && /\/reactions\?type=Like/.test(res.url())
  );
  await likedBtnAfterReload.click();
  const unlikeRes = await unlikeResponsePromise;
  expect(unlikeRes.ok()).toBe(true);
  await expect(countAfterReload).toHaveText(String(initialCount));

  await page.reload();
  await expect(page.getByTitle(/^(View reactions|No reactions yet)$/)).toHaveText(String(initialCount));
  await expect(page.getByRole('button', { name: 'react', exact: true }).first()).toBeVisible();
});
