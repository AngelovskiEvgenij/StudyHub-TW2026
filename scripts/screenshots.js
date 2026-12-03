// Generează capturile de ecran din docs/screenshots/ (necesită serverul pornit și datele de demonstrație).
// Rulare: npm start (alt terminal), apoi: node scripts/screenshots.js
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'docs', 'screenshots');

async function as(browser, email, viewport, shots) {
  const context = await browser.newContext({ viewport, locale: 'ro-RO', timezoneId: 'Europe/Bucharest' });
  const page = await context.newPage();
  await page.goto(`${BASE}/login.html`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', 'Demo12345');
  await page.click('#login-form button[type=submit]');
  await page.waitForURL((u) => !u.pathname.includes('login'));
  for (const shot of shots) {
    if (shot.url) await page.goto(BASE + shot.url);
    if (shot.action) await shot.action(page);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `${shot.name}.png`), fullPage: shot.full !== false });
  }
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  const desktop = { width: 1280, height: 800 };
  const mobile = { width: 375, height: 760 };

  const login = await browser.newPage({ viewport: desktop });
  await login.goto(`${BASE}/login.html`);
  await login.screenshot({ path: path.join(OUT, '01-login.png') });

  await as(browser, 'student@studyhub.test', desktop, [
    { name: '02-student-progres', url: '/progres.html' },
    { name: '03-test-nou', url: '/test-nou.html?subject=1' },
    {
      name: '04-rezolvare-test', full: false,
      action: async (p) => {
        await p.fill('#count', '5');
        await p.click('#new-test-form button[type=submit]');
        await p.waitForURL('**/test.html?id=*');
        await p.locator('.option input').nth(1).check();
        await p.getByRole('button', { name: 'Următoarea ›' }).click();
      },
    },
    { name: '05-rezultat', url: '/test.html?id=2' },
  ]);
  await as(browser, 'profesor@studyhub.test', desktop, [
    { name: '06-banca-intrebari', url: '/intrebari.html?subject=1' },
    { name: '07-formular-intrebare', url: '/intrebare.html?subject=1&id=4' },
    {
      name: '08-import-csv', url: '/import.html?subject=1',
      action: async (p) => {
        await p.setInputFiles('#file', path.join(__dirname, '..', 'tests', 'fixtures', 'intrebari-valide-si-invalide.csv'));
        await p.click('#import-form button[type=submit]');
        await p.locator('#report .alert').waitFor();
        await p.waitForTimeout(4800); // așteaptă dispariția notificării
      },
    },
  ]);
  await as(browser, 'admin@studyhub.test', desktop, [
    { name: '09-admin-utilizatori', url: '/admin.html#users' },
    { name: '10-admin-materii', url: '/admin.html#subjects', action: (p) => p.locator('#subjects-list .card').first().waitFor() },
  ]);
  await as(browser, 'student@studyhub.test', mobile, [
    { name: '11-mobil-progres', url: '/progres.html' },
    { name: '12-mobil-meniu', url: '/progres.html', full: false, action: (p) => p.click('.menu-toggle') },
  ]);
  await browser.close();
  console.log(`Capturi salvate în ${OUT}`);
})();
