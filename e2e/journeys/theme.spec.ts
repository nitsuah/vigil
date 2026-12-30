import { test, expect, step, openDashboard } from './vigil';

test(
  'visitor switches to the light theme and it sticks',
  { tag: ['@feature:modern-dashboard'] },
  async ({ page }) => {
    const root = page.locator('html');

    await step(page, 'switch to light', async () => {
      await openDashboard(page);
      await expect(root).toHaveAttribute('data-theme', 'dark');
      await page.getByRole('button', { name: 'Switch to light theme' }).click();
      await expect(root).toHaveAttribute('data-theme', 'light');
      // Move focus and hover off the toggle before the baseline.
      await page.getByRole('heading', { name: 'Keep watch over all your repositories' }).click();
    });

    await step(page, 'reload and stay light', async () => {
      await openDashboard(page);
      await expect(root).toHaveAttribute('data-theme', 'light');
    });
  },
);
