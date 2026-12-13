import { test, expect } from '@playwright/test';
import { loginExistingAccount } from './helpers';
import vi from '../messages/vi.json';

test('M5: existing account opens notifications without application errors', async ({ page }) => {
  test.skip(!process.env.E2E_NOTIFICATION_USER || !process.env.E2E_NOTIFICATION_PASSWORD,
    'Requires an existing onboarded account; never registers or retries login.');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await loginExistingAccount(page, 'vi');
    await page.goto('/vi/home');
    const notificationsResponse = page.waitForResponse(response =>
      response.request().method() === 'GET' && /\/notifications\?/.test(response.url()));
    await page.getByRole('button', { name: vi.Navbar.Notifications }).click();
    expect((await notificationsResponse).ok()).toBe(true);
    const dialog = page.getByRole('dialog').filter({ hasText: 'Notifications' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('No notifications yet').or(dialog.locator('.notif-item').first())).toBeVisible();
    await expect(page.getByText('Application error', { exact: false })).toHaveCount(0);
  } finally {
    expect(errors, 'No uncaught browser exceptions').toEqual([]);
  }
});

test('M5: realtime notification arrives without reload', () => {
  test.skip(true, process.env.NEXT_PUBLIC_HUB_URL?.trim()
    ? 'Existing helpers provide no second account for a cross-account Like.'
    : 'NEXT_PUBLIC_HUB_URL is unset; realtime is disabled.');
});
