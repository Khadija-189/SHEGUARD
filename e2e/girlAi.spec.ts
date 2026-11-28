import { expect, test } from '@playwright/test';

const LABEL = 'Local demo mode (not a real AI model)';

test('Girl AI shows Local demo mode and replies locally in English and Roman Urdu', async ({ page }) => {
  const chatCalls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/chat')) chatCalls.push(r.url());
  });
  await page.goto('/girl-ai');
  await expect(page.getByTestId('mode-label')).toContainText(LABEL);

  const input = page.locator('#girl-ai-input');
  await input.fill('I have period cramps, what can help?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant').last()).toContainText(LABEL);

  const before = await page.getByTestId('msg-assistant').count();
  await input.fill('mujhe mahwari mein bohat dard hai');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByTestId('msg-assistant')).toHaveCount(before + 1);
  await expect(page.getByTestId('msg-assistant').last()).toContainText('Local demo mode');
  expect(chatCalls).toEqual([]);
});
