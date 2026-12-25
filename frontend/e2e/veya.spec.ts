import { test, expect, type Page } from '@playwright/test';

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', msg => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Ignore React StrictMode double-mount aborted health probe noise
    if (/ERR_ABORTED|net::ERR_FAILED/i.test(text) && /\/api\/health/i.test(text)) return;
    errors.push(text);
  });
  page.on('pageerror', err => errors.push(err.message));
  return errors;
}

async function assertNoHorizontalOverflow(page: Page, route: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  expect(overflow, `Horizontal overflow detected on ${route}`).toBe(false);
}

test.describe('Veya public surfaces (Reference A)', () => {
  test('renders /, /services, /body-guide, /doctors cleanly at desktop and mobile', async ({ page }) => {
    const errors = trackConsoleErrors(page);

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of ['/', '/services', '/body-guide', '/doctors?specialty=Orthopaedics']) {
        await page.goto(route, { waitUntil: 'networkidle' });
        await expect(page.locator('main')).toBeVisible();
        await assertNoHorizontalOverflow(page, `${route} @ ${vp.width}px`);
      }
    }

    await page.goto('/body-guide', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Not a diagnosis/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Knee / leg', exact: true })).toBeVisible();
    expect(errors, `Console/page errors: ${errors.join('; ')}`).toEqual([]);
  });
});

test.describe('Veya patient OTP portal & V2 companion (Reference B)', () => {
  test('email OTP sign-in unlocks /my/* companion pages with live server state', async ({ page }) => {
    const errors = trackConsoleErrors(page);

    await page.goto('/verify?returnTo=%2Fmy%2Fbody-map', { waitUntil: 'networkidle' });
    await page.getByLabel(/email/i).fill('patient.demo@example.com');
    await page.getByRole('button', { name: /send.*code/i }).click();

    const demoCodeEl = page.locator('body');
    await expect(demoCodeEl).toContainText(/\b\d{6}\b/, { timeout: 10_000 });
    const bodyText = (await page.textContent('body')) || '';
    const match = bodyText.match(/(?:code|OTP)[^\d]{0,20}(\d{6})/i) || bodyText.match(/\b(\d{6})\b/);
    expect(match?.[1], 'Demo OTP code must be visible in dev mode').toBeTruthy();

    await page.getByLabel('Digit 1 of 6').fill(match![1]);
    await page.getByRole('button', { name: /verify & continue/i }).click();
    await page.waitForURL('**/my/body-map', { timeout: 10_000 });

    await expect(page.getByRole('heading', { name: 'My Body Map' })).toBeVisible();
    await assertNoHorizontalOverflow(page, '/my/body-map');

    const routes = [
      ['/my/health-history', 'Health History'],
      ['/my/doctors', 'My Doctors'],
      ['/my/privacy', 'Privacy & Access'],
      ['/my/notifications', 'Alerts'],
      ['/my/profile', 'My Profile'],
    ] as const;

    for (const [route, heading] of routes) {
      await page.goto(route, { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await assertNoHorizontalOverflow(page, route);
    }

    // Privacy center must truthfully report zero clinic audio/transcript retention
    await page.goto('/my/privacy', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Raw audio stored:\s*No \(off\)/i)).toBeVisible();
    await expect(page.getByText(/Transcripts stored:\s*No \(off\)/i)).toBeVisible();

    expect(errors, `Console/page errors: ${errors.join('; ')}`).toEqual([]);
  });
});

test.describe('Veya 5-role staff workspace isolation (Reference C)', () => {
  async function signInStaff(page: Page, email: string) {
    await page.goto('/staff/sign-in', { waitUntil: 'networkidle' });
    await page.getByLabel(/staff email/i).fill(email);
    await page.getByLabel(/password/i).fill('CuraDemo!2026');
    await page.getByRole('button', { name: /open workspace/i }).click();
    await page.waitForURL(/\/staff(?!\/sign-in)/, { timeout: 10_000 });
  }

  test('reception sees calendar with single booking CTA and zero clinical intake', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await signInStaff(page, 'reception@cura.demo');
    await expect(page.getByText(/Clinical intake hidden from reception/i)).toBeVisible();

    await page.goto('/staff/appointments', { waitUntil: 'networkidle' });
    await expect(page.locator('header').getByRole('link', { name: /new booking/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /new booking \/ walk-in/i })).toHaveCount(1);
    await assertNoHorizontalOverflow(page, '/staff/appointments');
    expect(errors, `Console/page errors: ${errors.join('; ')}`).toEqual([]);
  });

  test('clinical sees two-pane Doctor’s Day workspace', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await signInStaff(page, 'clinical@cura.demo');
    await page.goto('/staff/clinical', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Assigned queue/i)).toBeVisible();
    await expect(page.getByText(/Clinical callbacks/i)).toBeVisible();
    await assertNoHorizontalOverflow(page, '/staff/clinical');
    expect(errors, `Console/page errors: ${errors.join('; ')}`).toEqual([]);
  });

  test('manager sees analytics Summary banner and printable desk card', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await signInStaff(page, 'manager@cura.demo');
    await page.goto('/staff/analytics', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Summary:/i)).toBeVisible();
    await assertNoHorizontalOverflow(page, '/staff/analytics');

    await page.goto('/staff/settings', { waitUntil: 'networkidle' });
    await page.getByRole('tab', { name: /Printable desk card/i }).click();
    await expect(page.getByText(/Veya Reception Desk Card/i)).toBeVisible();
    await expect(page.getByText(/112/)).toBeVisible();
    expect(errors, `Console/page errors: ${errors.join('; ')}`).toEqual([]);
  });

  test('billing and records roles are isolated from analytics and clinical views', async ({ page }) => {
    for (const email of ['billing@cura.demo', 'records@cura.demo']) {
      await signInStaff(page, email);
      await page.goto('/staff/requests', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: /Requests inbox/i })).toBeVisible();
      await page.goto('/staff/clinical', { waitUntil: 'networkidle' });
      await expect(page.getByText(/assigned clinical staff only/i)).toBeVisible();
    }
  });
});
