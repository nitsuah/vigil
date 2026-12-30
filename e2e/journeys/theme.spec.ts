import { test, expect, step, openDashboard, settle, signedInContext } from './vigil';
import { NOW } from '../fixtures/demo-portfolio';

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

// The same screens as the dark journeys, with the light choice already saved.
test.describe('light theme', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('vigil-theme', 'light'));
  });

  test('a repo report reads in light', { tag: ['@feature:expandable-details'] }, async ({ page }) => {
    await step(page, 'expand vigil in light', async () => {
      await openDashboard(page);
      await page.getByRole('button', { name: 'Dismiss' }).click();
      await page.locator('table tbody tr', { hasText: 'Portfolio health dashboard' }).locator('td').nth(1).click();
      await expect(page.getByRole('heading', { name: 'Repository Stats' })).toBeVisible({ timeout: 15_000 });
      await settle(page);
    });
  });

  test('the relationship map reads in light', { tag: ['@feature:cross-repo-relationship-map'] }, async ({ page }) => {
    await step(page, 'open the relationship map in light', async () => {
      await signedInContext(page);
      await page.goto('/pmo');
      await expect(page.getByText('3 confirmed · 1 proposed')).toBeVisible({ timeout: 60_000 });
      await settle(page);
      // The map sits below the fold; bring its heading to the top of the pane.
      await page.getByText('3 confirmed · 1 proposed').evaluate((el) => el.scrollIntoView());
      await expect(page.getByText('proposed by agent')).toBeVisible();
    });
  });

  test('the chat reads in light', { tag: ['@feature:per-repo-conversational-interface'] }, async ({ page }) => {
    await step(page, 'open the chat in light', async () => {
      await signedInContext(page);
      // A seeded thread, so the journey never calls an AI provider.
      const at = NOW.toISOString();
      const thread = {
        vigil: [
          { id: 'u1', role: 'user', content: 'Summarize my stale docs', createdAt: at },
          {
            id: 'a1', role: 'assistant', createdAt: at,
            content: 'METRICS.md was last updated 41 days ago, so the 81.2% coverage figure may be stale. I drafted a refresh below.',
            proposal: { docType: 'metrics', summary: 'Refresh METRICS.md with the current coverage and test counts', content: '# Metrics\n\n| Metric | Value |\n|---|---|\n| Coverage | 81.2% |\n' },
          },
        ],
      };
      await page.addInitScript((t) => window.localStorage.setItem('vigil.repo-chat.v1.demo%40example.com', t), JSON.stringify(thread));
      await openDashboard(page);
      await page.locator('table tbody').getByRole('button', { name: 'Chat about vigil' }).click();
      await expect(page.getByRole('dialog')).toContainText('Refresh METRICS.md with the current coverage and test counts');
    });
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('the dashboard reads in light', { tag: ['@feature:responsive-design'] }, async ({ page }) => {
      await step(page, 'open the dashboard on a phone in light', async () => {
        await page.goto('/');
        await expect(page.getByText('Drone services marketplace').locator('visible=true').first()).toBeVisible({ timeout: 60_000 });
        await settle(page);
      });
    });
  });
});
