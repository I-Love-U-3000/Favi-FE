import { test, expect } from '@playwright/test';
import { registerAndLogin, expectLoadedImages, expectFeedReasons } from './helpers';
import en from '../messages/en.json';
import vi from '../messages/vi.json';

for (const locale of ['vi', 'en'] as const) {
  test.describe(`M2 taste (${locale})`, () => {
    test('onboard, explain feed, lock, add keyword and delete cluster', async ({ page }) => {
      const messages = locale === 'vi' ? vi : en;
      const t = messages.Taste;
      const gridResponse = page.waitForResponse(response =>
        response.request().method() === 'GET' && response.url().includes('/api/taste/onboarding-grid')
      );
      await registerAndLogin(page, locale);
      const grid: { groupIndex: number }[] = await (await gridResponse).json();
      const choices = page.getByRole('button', { name: new RegExp(
        `^${messages.TasteOnboarding.imageLabel.replace('{number}', '\\d+')}$`
      ) });
      await expect(choices).toHaveCount(24);
      await expectLoadedImages(page, 'main button img');
      // Two grid groups leave room for a keyword cluster (maximum five).
      const groups = [...new Set(grid.map(image => image.groupIndex))].slice(0, 2);
      const indices = grid.flatMap((image, index) => groups.includes(image.groupIndex) ? [index] : []);
      expect(indices).toHaveLength(6);
      for (const index of indices) await choices.nth(index).click();
      await expect(page.locator('button[aria-pressed="true"]')).toHaveCount(6);
      const submitResponse = page.waitForResponse(response =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/taste/onboarding',
        { timeout: 45_000 }
      );
      await page.getByRole('button', { name: messages.TasteOnboarding.continue, exact: true }).click();
      expect((await submitResponse).ok()).toBeTruthy();
      await expect(page).toHaveURL(new RegExp(`/${locale}/home`));
      await expectFeedReasons(page);
      const tasteLink = page.getByTestId('feed-reason').getByRole('link').first();
      await expect(tasteLink).toBeVisible();
      await page.getByRole('article').filter({ has: page.getByTestId('feed-reason').getByRole('link') })
        .first().getByTitle(messages.HomePage.CommentsLabel, { exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/posts/`));
      const dialogProfile = page.waitForResponse(response =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/taste/profile'
      );
      const matchResponse = page.waitForResponse(response =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/taste/clusters/match'
      );
      await page.getByRole('button', { name: t.addImage, exact: true }).click();
      const beforeAdd = await (await dialogProfile).json();
      const match = await (await matchResponse).json();
      expect(match.clusterId).toBeTruthy();
      expect(match.similarity).toBeGreaterThanOrEqual(match.threshold);
      const dialog = page.getByRole('dialog');
      await expect(dialog.locator(`input[type="radio"][value="${match.clusterId}"]`)).toBeChecked();
      const addResponse = page.waitForResponse(response =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/taste/clusters/${match.clusterId}/images`
      );
      await dialog.getByRole('button', { name: t.confirm, exact: true }).click();
      expect((await addResponse).ok()).toBeTruthy();
      await expect(page.getByRole('status').filter({ hasText: t.added })).toBeVisible();
      const profileResponse = page.waitForResponse(response =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/taste/profile'
      );
      await page.getByRole('status').filter({ hasText: t.added }).getByRole('link').click();
      expect((await profileResponse).ok()).toBeTruthy();
      await expect(page).toHaveURL(new RegExp(`/${locale}/taste`));
      const clusters = page.locator('section[id^="cluster-"]');
      await expect(clusters).toHaveCount(beforeAdd.clusters.length);
      await expect(clusters.first()).toBeVisible();
      const first = clusters.first();
      const clusterId = await first.getAttribute('id');
      expect(clusterId).toMatch(/^cluster-/);
      const heading = first.getByRole('heading', { level: 2 });
      await expect(heading).not.toHaveText('');
      await expect(heading).not.toHaveText(t.unnamed);
      const lockResponse = page.waitForResponse(response =>
        response.request().method() === 'PATCH' &&
        new URL(response.url()).pathname === `/api/taste/clusters/${clusterId!.slice('cluster-'.length)}`
      );
      await first.getByRole('button', { name: t.lock, exact: true }).click();
      expect((await lockResponse).ok()).toBeTruthy();
      await expect(page.locator(`[id="${clusterId}"]`).getByRole('button', { name: t.unlock, exact: true }))
        .toHaveAttribute('aria-pressed', 'true');
      await page.reload();
      const locked = page.locator(`[id="${clusterId}"]`);
      await expect(locked.getByRole('button', { name: t.unlock, exact: true })).toHaveAttribute('aria-pressed', 'true');
      const keyword = locale === 'en' ? 'cat' : 'mèo';
      await page.getByRole('textbox', { name: t.keyword, exact: true }).fill(keyword);
      await page.getByRole('button', { name: t.searchImages, exact: true }).click();
      const searchGrid = page.getByLabel(t.searchGrid, { exact: true });
      await expect(searchGrid.getByRole('button').nth(2)).toBeVisible();
      for (let index = 0; index < 3; index++) await searchGrid.getByRole('button').nth(index).click();
      await expect(page.getByRole('button', { name: t.confirm, exact: true })).toBeEnabled();
      await page.getByRole('radio', { name: t.newTaste, exact: true }).check();
      await page.getByRole('button', { name: t.confirm, exact: true }).click();
      await expect(clusters.filter({ has: page.getByRole('heading', { name: keyword, exact: true }) })).toBeVisible();
      await expect(page.getByRole('button', { name: t.refresh, exact: true })).toBeEnabled();
      const deleted = clusters.first();
      const deletedName = (await deleted.getByRole('heading', { level: 2 }).innerText()).trim();
      const deletedId = await deleted.getAttribute('id');
      await deleted.getByRole('button', { name: t.delete, exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: t.delete, exact: true }).click();
      await expect(page.locator(`[id="${deletedId}"]`)).toHaveCount(0);
      await expect(page.getByRole('button', { name: t.refresh, exact: true })).toBeEnabled();
      await page.goto(`/${locale}/home`);
      await expectFeedReasons(page);
      const deletedReason = messages.HomePage.FeedReason.taste.replace('{label}', deletedName);
      await expect(page.getByTestId('feed-reason').getByText(deletedReason, { exact: true })).toHaveCount(0);
      await expect(page.getByTestId('feed-reason').locator(`a[href$="#${deletedId}"]`)).toHaveCount(0);
    });
  });
}
