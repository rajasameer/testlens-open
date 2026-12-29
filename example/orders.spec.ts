import { test, expect } from '@playwright/test';
import { verifyAuditRecord } from './audit-helper';

test('order submission', async ({ page }) => {
  await page.goto('/orders/new');
  await page.getByLabel('Item').fill('Sample item');
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('status')).toHaveText('Order created');
});

test('duplicate retry', async ({ request }) => {
  const payload = { requestId: 'example-request', item: 'Sample item' };
  await request.post('/orders', { data: payload });
  const retry = await request.post('/orders', { data: payload });
  expect(retry.ok()).toBeTruthy();
});

test('audit entry', async ({ page }) => {
  await page.goto('/orders/1');
  await verifyAuditRecord(page);
});
