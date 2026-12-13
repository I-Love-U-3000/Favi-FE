import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export async function loginExistingAccount(page: Page, locale: 'vi' | 'en') {
  const identifier = process.env.E2E_NOTIFICATION_USER;
  const password = process.env.E2E_NOTIFICATION_PASSWORD;
  if (!identifier || !password) throw new Error('Set E2E_NOTIFICATION_USER and E2E_NOTIFICATION_PASSWORD');
  await page.goto(`/${locale}/login`);
  await page.locator('#usernameOrEmail').fill(identifier);
  await page.locator('#password').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/home`));
}

export async function registerAndLogin(page: Page, locale: 'vi' | 'en') {
  const id = randomUUID().replaceAll('-', '');
  const email = `e2e-${id}@example.com`;
  const password = `${randomUUID()}Aa1!`;
  const response = await page.request.post('http://localhost:5000/api/auth/register', {
    data: { email, password, username: `e2e${id.slice(0, 16)}`, displayName: 'E2E Test' },
    timeout: 30_000,
  });
  expect(response.ok(), `Registration HTTP ${response.status()}`).toBeTruthy();
  await page.goto(`/${locale}/login`);
  // Use DOM IDs so failure reports never include the entered credentials.
  await page.locator('#usernameOrEmail').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/onboarding/taste`));
}

export async function expectLoadedImages(page: Page, selector: string) {
  await expect.poll(() => page.locator(selector).evaluateAll(images =>
    images.length > 0 && images.every(image =>
      image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
    )
  )).toBe(true);
}

export async function expectFeedReasons(page: Page) {
  const cards = page.getByRole('article');
  await expect(cards.first()).toBeVisible();
  await expect.poll(async () => {
    const count = await cards.count();
    return count > 0 && await page.getByRole('article').filter({
      has: page.getByTestId('feed-reason'),
    }).count() === count;
  }).toBe(true);
}
