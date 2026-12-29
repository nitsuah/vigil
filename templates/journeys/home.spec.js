/* eslint-disable @typescript-eslint/no-require-imports */
// First journey: replace with what a real user does in this app.
const { test, expect, step } = require('./journey');

test('visitor opens the home page', async ({ page }) => {
    // Set screenshot back on once you have generated a Linux baseline.
    await step(page, 'open the home page', async () => {
        const response = await page.goto('/');
        expect(response?.ok()).toBeTruthy();
        await expect(page.locator('body')).toBeVisible();
    }, { screenshot: false });
});
