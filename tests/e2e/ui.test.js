// Teste end-to-end ale interfeței: un browser real (Chromium, prin Playwright) folosește paginile din
// public/, care comunică prin API cu serverul Express și cu baza de date de test.
// Rulare: npm run test:e2e   (prima dată: npx playwright install chromium)
const { chromium } = require('playwright');
const { app, pool, resetDb, fixture } = require('../helpers');

// expect-urile Playwright (toHaveCount, toHaveText…) așteaptă până la 5 s ca pagina să ajungă în starea dorită.
const { expect: pwExpect } = require('playwright/test');
const expect = Object.assign((value) => {
  if (value && typeof value.waitFor === 'function') return pwExpect(value);
  return global.expect(value);
}, global.expect);

let server;
let base;
let browser;

beforeAll(async () => {
  await resetDb();
  server = app.listen(0);
  base = `http://localhost:${server.address().port}`;
  browser = await chromium.launch();
}, 30000);

afterAll(async () => {
  await browser?.close();
  await new Promise((r) => server.close(r));
  await pool.end();
});

async function newPage(viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport, locale: 'ro-RO', timezoneId: 'Europe/Bucharest' });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return page;
}

async function login(page, email, password = 'Demo12345') {
  await page.goto(`${base}/login.html`);
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.click('#login-form button[type=submit]');
}

// Fiecare câmp de formular vizibil trebuie să aibă o etichetă accesibilă.
async function unlabeledFields(page) {
  return page.$$eval('input:not([type=hidden]), select, textarea', (els) => els
    .filter((el) => el.offsetParent !== null)
    .filter((el) => !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'))
    .map((el) => el.outerHTML.slice(0, 80)));
}

describe('UI – student (UC-02, UC-03)', () => {
  test('E-1 flux complet: login → test nou → rezolvare → rezultat → progres, cu date salvate în PostgreSQL', async () => {
    const page = await newPage();
    await login(page, 'student@studyhub.test');
    await page.waitForURL('**/progres.html**');
    await page.getByRole('link', { name: 'Test nou' }).first().click();
    await page.waitForURL('**/test-nou.html**');

    await page.selectOption('#subject', { label: 'Baze de date (12 întrebări)' });
    await page.check('#chapters input[value="2"]'); // SQL – JOIN-uri (3 întrebări)
    await page.fill('#count', '3');
    await page.click('#new-test-form button[type=submit]');
    await page.waitForURL('**/test.html?id=*');

    for (let i = 0; i < 3; i++) {
      await page.locator('.option input').first().check();
      if (i < 2) await page.getByRole('button', { name: 'Următoarea ›' }).click();
    }
    await expect(page.locator('.question-dots button.answered')).toHaveCount(3);
    await page.click('#submit-test');

    await page.getByRole('heading', { name: 'Rezultat' }).waitFor();
    const scoreText = await page.locator('.score').textContent();
    const correct = Number(scoreText.match(/(\d+) din 3/)[1]);
    await expect(page.locator('.feedback')).toHaveCount(3);

    const attemptId = Number(new URL(page.url()).searchParams.get('id'));
    const { rows } = await pool.query('SELECT correct_count, finished_at FROM attempts WHERE id = $1', [attemptId]);
    expect(rows[0].correct_count).toBe(correct);
    expect(rows[0].finished_at).not.toBeNull();

    await page.getByRole('link', { name: 'Progresul meu' }).last().click();
    await page.waitForURL('**/progres.html**');
    await expect(page.locator('#history-title + .table-wrap tbody tr')).toHaveCount(4);
    expect(page.errors).toEqual([]);
  });

  test('E-2 trimitere cu întrebări fără răspuns: cere confirmare, apoi le marchează „Fără răspuns”', async () => {
    const page = await newPage();
    await login(page, 'student@studyhub.test');
    await page.waitForURL('**/progres.html**');
    await page.goto(`${base}/test-nou.html?subject=1`);
    await page.fill('#count', '2');
    await page.click('#new-test-form button[type=submit]');
    await page.waitForURL('**/test.html?id=*');

    let dialogText = '';
    page.once('dialog', (d) => { dialogText = d.message(); d.accept(); });
    await page.click('#submit-test');
    await page.getByRole('heading', { name: 'Rezultat' }).waitFor();
    expect(dialogText).toMatch(/2 întrebări fără răspuns/);
    await expect(page.locator('.verdict', { hasText: 'Fără răspuns' })).toHaveCount(2);
  });

  test('E-3 răspunsul corect nu apare în pagină înainte de trimitere', async () => {
    const page = await newPage();
    await login(page, 'student@studyhub.test');
    await page.waitForURL('**/progres.html**');
    await page.goto(`${base}/test-nou.html?subject=1`);
    await page.fill('#count', '3');
    // Răspunsul pe care pagina de rezolvare îl primește de la server (GET /api/attempts/:id).
    const attemptResponse = page.waitForResponse((r) => /\/api\/attempts\/\d+$/.test(r.url()));
    await page.click('#new-test-form button[type=submit]');
    await page.waitForURL('**/test.html?id=*');
    await page.locator('.option').first().waitFor();
    const body = await (await attemptResponse).text();
    expect(body).not.toMatch(/isCorrect|correctOptionId|explanation/);
    expect(await page.locator('.is-correct, .explanation').count()).toBe(0);
  });

  test('E-4 pagină protejată fără sesiune → login, apoi revenire la pagina cerută', async () => {
    const page = await newPage();
    await page.goto(`${base}/test-nou.html?subject=1`);
    await page.waitForURL('**/login.html?next=*');
    await page.fill('#login-email', 'student@studyhub.test');
    await page.fill('#login-password', 'Demo12345');
    await page.click('#login-form button[type=submit]');
    await page.waitForURL('**/test-nou.html?subject=1');
  });

  test('E-5 studentul nu are acces la paginile de administrare (redirecționat)', async () => {
    const page = await newPage();
    await login(page, 'student@studyhub.test');
    await page.waitForURL('**/progres.html**');
    await page.goto(`${base}/admin.html`);
    await page.waitForURL('**/progres.html**');
  });
});

describe('UI – autentificare', () => {
  test('E-6 erori de validare afișate lângă câmp, cu aria-invalid', async () => {
    const page = await newPage();
    await page.goto(`${base}/login.html`);
    await page.click('#show-register');
    await page.fill('#reg-name', 'Ana Pop');
    await page.fill('#reg-email', 'ana-fara-arond');
    await page.fill('#reg-password', 'scurt');
    await page.click('#register-form button[type=submit]');
    await expect(page.locator('#reg-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#reg-email-error')).toHaveText(/format valid/);
    await expect(page.locator('#reg-password-error')).toHaveText(/cel puțin 8/);
  });

  test('E-7 parolă greșită → mesaj de eroare, fără redirecționare', async () => {
    const page = await newPage();
    await login(page, 'student@studyhub.test', 'Gresita123');
    await expect(page.locator('#login-alert')).toHaveText(/Email sau parolă incorecte/);
    expect(page.url()).toContain('/login.html');
  });
});

describe('UI – profesor (UC-01, UC-04)', () => {
  test('E-8 creare întrebare: eroare la text prea scurt, apoi salvare și apariție în bancă', async () => {
    const page = await newPage();
    await login(page, 'profesor@studyhub.test');
    await page.waitForURL('**/intrebari.html**');
    await page.click('#new-question');
    await page.waitForURL('**/intrebare.html?subject=1');

    await page.fill('#text', 'abc');
    await page.click('#question-form button[type=submit]');
    await expect(page.locator('#text')).toHaveAttribute('aria-invalid', 'true');

    await page.fill('#text', 'Ce garantează izolarea (I din ACID)?');
    await page.selectOption('#chapter', { label: 'Tranzacții' });
    await page.fill('#option-1', 'Tranzacțiile concurente nu se influențează');
    await page.fill('#option-2', 'Datele sunt replicate');
    await page.click('#add-option');
    await page.fill('#option-3', 'Datele sunt comprimate');
    await page.check('.option-edit >> nth=0 >> input[type=radio]');
    await page.click('#question-form button[type=submit]');

    await page.waitForURL('**/intrebari.html?subject=1');
    await expect(page.locator('#toast-region')).toHaveText(/salvată/);
    await page.fill('#search', 'izolarea');
    await expect(page.locator('#question-list tbody tr')).toHaveCount(1);
    const { rows } = await pool.query(
      `SELECT o.text FROM questions q JOIN answer_options o ON o.question_id = q.id
        WHERE q.text LIKE 'Ce garantează izolarea%' AND o.is_correct`);
    expect(rows).toEqual([{ text: 'Tranzacțiile concurente nu se influențează' }]);
  });

  test('E-9 text cu HTML este afișat ca text, nu executat (XSS)', async () => {
    await pool.query(`INSERT INTO questions (chapter_id, author_id, text, difficulty, text_hash)
      VALUES (1, 2, '<img src=x onerror="window.pwned=1"> ce face?', 'easy', 'xss-test-hash')`);
    const page = await newPage();
    await login(page, 'profesor@studyhub.test');
    await page.waitForURL('**/intrebari.html**');
    await page.fill('#search', 'onerror');
    await expect(page.locator('#question-list tbody tr')).toHaveCount(1);
    expect(await page.locator('#question-list img').count()).toBe(0);
    await expect(page.locator('#question-list tbody')).toContainText('<img src=x');
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
  });

  test('E-10 import CSV din interfață → raport cu rândurile respinse', async () => {
    const page = await newPage();
    await login(page, 'profesor@studyhub.test');
    await page.waitForURL('**/intrebari.html**');
    await page.goto(`${base}/import.html?subject=1`);
    await page.setInputFiles('#file', fixture('intrebari-valide-si-invalide.csv'));
    await page.click('#import-form button[type=submit]');
    await expect(page.locator('#report .alert')).toHaveText(/17 importate · 1 omise \(duplicat\) · 2 respinse/);
    const rows = page.locator('#report table').first().locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('7');
    await expect(rows.nth(1)).toContainText('Dificultate invalidă');
  });

  test('E-11 fișier care nu e .csv → eroare în browser, fără cerere către server', async () => {
    const page = await newPage();
    await login(page, 'profesor@studyhub.test');
    await page.waitForURL('**/intrebari.html**');
    await page.goto(`${base}/import.html?subject=1`);
    let uploaded = false;
    page.on('request', (r) => { if (r.url().includes('/import')) uploaded = r.method() === 'POST' || uploaded; });
    await page.setInputFiles('#file', { name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('a,b') });
    await page.click('#import-form button[type=submit]');
    await expect(page.locator('#file-error')).toHaveText(/doar fișiere .csv/);
    expect(uploaded).toBe(false);
  });
});

describe('UI – administrator (UC-05)', () => {
  test('E-12 dezactivarea unui cont din panou → utilizatorul nu se mai poate autentifica', async () => {
    const admin = await newPage();
    await login(admin, 'admin@studyhub.test');
    await admin.waitForURL('**/admin.html**');
    const row = admin.locator('tr', { hasText: 'student2@studyhub.test' });
    await row.locator('input[type=checkbox]').uncheck();
    admin.once('dialog', (d) => d.accept());
    await row.getByRole('button', { name: /Salvează/ }).click();
    await expect(row.locator('.badge')).toHaveText('dezactivat');

    const student = await newPage();
    await login(student, 'student2@studyhub.test');
    await expect(student.locator('#login-alert')).toHaveText(/Cont dezactivat/);
  });

  test('E-13 tab-urile se pot parcurge cu săgețile tastaturii', async () => {
    const page = await newPage();
    await login(page, 'admin@studyhub.test');
    await page.waitForURL('**/admin.html**');
    await page.focus('#tab-users');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-subjects')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#panel-subjects')).toBeVisible();
    await expect(page.locator('#subjects-list .card').first()).toContainText('Baze de date');
  });
});

describe('UI – accesibilitate și responsive', () => {
  const pagesByRole = {
    'student@studyhub.test': ['/progres.html', '/test-nou.html', '/test.html?id=1', '/cont.html'],
    'profesor@studyhub.test': ['/intrebari.html', '/intrebare.html?subject=1&id=4', '/import.html'],
    'admin@studyhub.test': ['/admin.html'],
  };

  test('E-14 toate câmpurile de formular au etichete; un singur h1 pe pagină', async () => {
    const problems = [];
    const page = await newPage();
    await page.goto(`${base}/login.html`);
    problems.push(...(await unlabeledFields(page)).map((f) => `/login.html: ${f}`));
    for (const [email, paths] of Object.entries(pagesByRole)) {
      await login(page, email);
      await page.waitForURL((u) => !u.pathname.includes('login'));
      for (const path of paths) {
        await page.goto(base + path);
        await page.waitForLoadState('networkidle');
        problems.push(...(await unlabeledFields(page)).map((f) => `${path}: ${f}`));
        if ((await page.locator('h1').count()) !== 1) problems.push(`${path}: număr greșit de h1`);
        expect(await page.getAttribute('html', 'lang')).toBe('ro');
      }
      await page.click('#logout');
      await page.waitForURL('**/login.html');
    }
    expect(problems).toEqual([]);
  }, 60000);

  test('E-15 la 360 px nicio pagină nu are scroll orizontal; meniul se deschide cu butonul „Meniu”', async () => {
    const page = await newPage({ width: 360, height: 780 });
    const overflow = [];
    for (const [email, paths] of Object.entries(pagesByRole)) {
      await login(page, email);
      await page.waitForURL((u) => !u.pathname.includes('login'));
      for (const path of paths) {
        await page.goto(base + path);
        await page.waitForLoadState('networkidle');
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        if (width > 360) overflow.push(`${path}: ${width}px`);
      }
      const toggle = page.locator('.menu-toggle');
      await expect(page.locator('#main-nav')).toBeHidden();
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await page.click('#logout');
      await page.waitForURL('**/login.html');
    }
    expect(overflow).toEqual([]);
  }, 60000);

  test('E-16 opțiunile testului se pot alege doar cu tastatura', async () => {
    const page = await newPage();
    await login(page, 'student@studyhub.test');
    await page.waitForURL('**/progres.html**');
    await page.goto(`${base}/test-nou.html?subject=1`);
    await page.fill('#count', '1');
    await page.press('#count', 'Enter');
    await page.waitForURL('**/test.html?id=*');
    await page.locator('.option input').first().focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.option input').nth(1)).toBeChecked();
    await expect(page.locator('.question-dots button.answered')).toHaveCount(1);
  });
});
