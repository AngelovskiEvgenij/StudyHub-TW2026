# StudyHub

**Platformă web pentru bănci de întrebări, teste și analiză de progres**

Proiect realizat pentru disciplina *Tehnologii Web*, anul universitar 2026–2027.
Direcția tematică: **P7 – Învățare și evaluare educațională**.

> Stadiu curent: **Etapa 3 – Prototip funcțional**. Aplicația rulează complet: interfața web (HTML/CSS/JavaScript) comunică prin API-ul REST cu serverul Node.js, iar datele sunt salvate în PostgreSQL. Funcționalitățile sunt acoperite de 53 de teste de API și 16 teste de interfață în browser.

---

## 1. Problema abordată

Studenții și cadrele didactice folosesc adesea materiale de verificare răspândite în fișiere separate, fără o evidență clară a progresului. **StudyHub** centralizează aceste materiale: profesorii creează și organizează bănci de întrebări pe materii și capitole, iar studenții rezolvă teste, primesc feedback imediat și își urmăresc progresul.

## 2. Obiective (verificabile)

| # | Obiectiv | Stadiu în prototip |
|---|----------|--------------------|
| O1 | Creare și gestionare întrebări pe materii și capitole | ✅ API complet (CRUD, filtre, paginare) |
| O2 | Generare și rezolvare de teste cu scor automat | ✅ flux end-to-end, corectare pe server |
| O3 | Afișarea progresului individual pe grafice | ✅ grafic Chart.js al evoluției, reușită pe capitole, istoric |
| O4 | Import/export CSV al întrebărilor | ✅ import din interfață cu raport de erori pe rânduri, export reimportabil |

## 3. Utilizatori vizați

- **Student** – exersează pe teste, își urmărește progresul.
- **Profesor** – creează conținut, importă/exportă CSV.
- **Administrator** – gestionează conturile și materiile.

## 4. Echipa și responsabilități

| Membru | Contact | Responsabilități |
|--------|---------|------------------|
| **[Nume Prenume – Student 1]** (persoană de contact) | [email] | Backend (API REST), autentificare și roluri, baza de date PostgreSQL, logica de business (generare teste, calcul scor, statistici), import/export CSV, securitate pe server, teste de API |
| **[Nume Prenume – Student 2]** | [email] | Frontend (HTML/CSS/JS responsive, accesibilitate), grafice de progres (Chart.js), panou de administrare (interfață), testare UI |

## 5. Funcționalități implementate (Etapa 3)

### Backend (Student 1)
| Funcționalitate | Endpoint-uri principale | Cerințe |
|-----------------|-------------------------|---------|
| Înregistrare, autentificare, deconectare, schimbare parolă (sesiuni + bcrypt) | `/api/auth/*` | FR-01–04 |
| Control acces pe roluri și pe proprietate (student / profesor / admin) | toate rutele | FR-03 |
| Materii și capitole (CRUD, asociere profesori) | `/api/subjects`, `/api/chapters` | FR-05, FR-06 |
| Bancă de întrebări: creare, editare, ștergere logică, filtrare, paginare | `/api/subjects/:id/questions`, `/api/questions/:id` | FR-07–09 |
| **Test de exersare: generare aleatorie, rezolvare, scor calculat pe server, feedback per întrebare** | `/api/tests/practice`, `/api/attempts/:id/submit` | FR-11–13 |
| Istoric și date de progres (evoluție scor, procent pe capitol, capitole slabe) | `/api/me/attempts`, `/api/me/progress` | FR-16–18 |
| Import CSV cu raport de erori pe rânduri; export CSV reimportabil; jurnal de importuri | `/api/subjects/:id/questions/import`, `/export` | FR-21–24, FR-28 |
| Administrare utilizatori (rol, activare) | `/api/admin/*` | FR-26, FR-27 |

### Frontend (Student 2)
| Pagină | Rol | Ce face | Endpoint-uri folosite |
|--------|-----|---------|-----------------------|
| `login.html` | public | autentificare și înregistrare, cu validare în browser și erori afișate lângă câmp | `/api/auth/login`, `/api/auth/register` |
| `progres.html` | student | grafic Chart.js al evoluției scorurilor, reușită pe capitole (capitolele slabe marcate), statistici, istoric | `/api/me/progress`, `/api/me/attempts` |
| `test-nou.html` | student | alegere materie, capitole și număr de întrebări (maximul se actualizează după capitolele bifate) | `/api/subjects`, `/api/subjects/:id/chapters`, `/api/tests/practice` |
| `test.html` | student | rezolvare (o întrebare pe ecran, navigare, salt la întrebare, confirmare pentru întrebări fără răspuns), apoi rezultat cu feedback și explicații | `/api/attempts/:id`, `/api/attempts/:id/submit` |
| `intrebari.html` | profesor, admin | bancă de întrebări cu filtre (capitol, dificultate, text), paginare, ștergere, gestionarea capitolelor | `/api/subjects/:id/questions`, `/api/questions/:id`, `/api/subjects/:id/chapters`, `/api/chapters/:id` |
| `intrebare.html` | profesor, admin | formular de creare / editare: 2–6 variante, varianta corectă, dificultate, explicație | `/api/subjects/:id/questions`, `/api/questions/:id` |
| `import.html` | profesor, admin | încărcare CSV cu raport de erori pe rânduri, export CSV, fișier model | `/api/subjects/:id/questions/import`, `/export` |
| `admin.html` | admin | tab-uri: utilizatori (rol, activare), materii (creare, dezactivare, profesori asociați), jurnal importuri | `/api/admin/*`, `/api/subjects*` |
| `cont.html` | toți | date de cont, schimbarea parolei | `/api/auth/me`, `/api/auth/password` |

Interfața este **responsive** (de la 360 px; tabelele devin carduri pe telefon, meniul se strânge sub butonul „Meniu”) și **accesibilă**: etichete pentru toate câmpurile, erori anunțate cititoarelor de ecran, navigare completă cu tastatura (inclusiv tab-uri cu săgeți), stări indicate și prin text/simbol, nu doar prin culoare. Capturi de ecran: [docs/screenshots](docs/screenshots/).

### Fluxul end-to-end demonstrat
**Student → Test nou** (`test-nou.html`) → `POST /api/tests/practice` → PostgreSQL (`tests`, `test_questions`, `attempts`) → **rezolvare** (`test.html`) → `POST /api/attempts/:id/submit` → corectare pe server și salvare (`attempt_answers`) → **rezultat cu feedback** → **Progresul meu** (`progres.html`): graficul este desenat din datele citite din baza de date (`GET /api/me/progress`).

| Rezolvare test | Rezultat cu feedback | Progres |
|---|---|---|
| ![Rezolvare test](docs/screenshots/04-rezolvare-test.png) | ![Rezultat](docs/screenshots/05-rezultat.png) | ![Progres](docs/screenshots/02-student-progres.png) |

## 6. Tehnologii utilizate

| Strat | Tehnologie |
|-------|------------|
| Frontend | HTML5 semantic, CSS responsiv (fără framework), JavaScript vanilla cu module ES, Chart.js 4 (servit local) |
| Backend | Node.js 20+, Express 5, express-session + connect-pg-simple, bcrypt, helmet, express-rate-limit, multer, csv-parse / csv-stringify |
| Persistență | PostgreSQL 14+ (driver `pg`, interogări parametrizate) |
| Testare | Jest + Supertest (API) și Playwright (interfață, browser Chromium real), pe o bază de date de test separată |

## 7. Instalare și rulare

**Cerințe:** Node.js 20 sau mai nou, PostgreSQL 14 sau mai nou.

1. **Clonați repository-ul și instalați dependențele**
   ```bash
   git clone <url-repository>
   cd studyhub
   npm install
   ```
2. **Creați utilizatorul și bazele de date PostgreSQL** (o singură dată; înlocuiți `PAROLA_LOCALA`):
   ```bash
   psql -U postgres -c "CREATE USER studyhub WITH PASSWORD 'PAROLA_LOCALA';"
   psql -U postgres -c "CREATE DATABASE studyhub OWNER studyhub;"
   psql -U postgres -c "CREATE DATABASE studyhub_test OWNER studyhub;"
   ```
   Pe Windows, comenzile se rulează din *SQL Shell (psql)* sau pgAdmin.
3. **Configurați variabilele de mediu**
   ```bash
   cp .env.example .env
   ```
   În `.env` completați parola din pasul 2 și un `SESSION_SECRET` generat cu:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   Fișierul `.env` este exclus din repository (`.gitignore`).
4. **Creați schema și datele de demonstrație** (atenție: șterge datele existente)
   ```bash
   npm run db:init
   ```
5. **Porniți aplicația**
   ```bash
   npm start
   ```
   Aplicația rulează la <http://localhost:3000>; verificare rapidă: <http://localhost:3000/api/health>.

**Conturi de demonstrație** (temporare, create doar local de `npm run db:init`; parola pentru toate: `Demo12345`):

| Rol | Email |
|-----|-------|
| Administrator | `admin@studyhub.test` |
| Profesor | `profesor@studyhub.test` |
| Student (are 3 teste rezolvate, pentru grafice) | `student@studyhub.test` |
| Student (fără istoric) | `student2@studyhub.test` |

**Teste automate** (rulează pe baza `studyhub_test`, nu ating datele de dezvoltare):
```bash
npm test                         # 53 de teste ale API-ului
npx playwright install chromium  # o singură dată, descarcă browserul pentru testele de interfață
npm run test:e2e                 # 16 teste ale interfeței într-un browser real
```

**Demonstrație backend din terminal:** cu serverul pornit, `bash scripts/demo-flow.sh` parcurge fluxul de rezolvare a unui test și afișează progresul salvat.

## 8. Structura proiectului

```
studyhub/
├── src/
│   ├── app.js / server.js     # configurare Express, pornire
│   ├── config/                # variabile de mediu
│   ├── middleware/            # autentificare, roluri, CSRF, upload, erori
│   ├── routes/                # auth, subjects, chapters, questions, tests, me, admin
│   ├── services/              # logica de business (întrebări, teste, statistici, CSV, acces)
│   ├── utils/                 # validare, erori HTTP, hash text
│   └── db/                    # pool, schema.sql, seed.js
├── public/                    # frontend
│   ├── *.html                 # câte o pagină per ecran
│   ├── css/style.css          # stiluri comune, mobile-first
│   └── js/
│       ├── api.js             # toate apelurile către /api, tratarea erorilor
│       ├── layout.js          # antet, meniu pe roluri, verificarea sesiunii
│       ├── ui.js              # construire DOM sigură, erori pe câmp, notificări
│       └── pages/*.js         # logica fiecărei pagini
├── scripts/                   # db-init.js, demo-flow.sh, screenshots.js
├── tests/                     # teste API (Jest + Supertest), fișiere CSV de probă
│   └── e2e/                   # teste de interfață (Playwright)
├── docs/
├── .env.example
└── package.json
```

## 9. Documentație

| Document | Conținut |
|----------|----------|
| [docs/architecture.md](docs/architecture.md) | Arhitectura implementată, componente, comunicare, securitate |
| [docs/data-model.md](docs/data-model.md) | Model de date, persistență, format CSV, API |
| [docs/testing.md](docs/testing.md) | Scenarii de testare, date de probă, rezultate, limitări |
| [docs/requirements.md](docs/requirements.md) | Cerințe funcționale și nefuncționale |
| [docs/use-cases.md](docs/use-cases.md) | Scenarii de utilizare |
| [docs/screenshots/](docs/screenshots/) | Capturi de ecran ale prototipului (desktop și mobil) |
| [docs/wireframes/](docs/wireframes/README.md) | Wireframe-uri și fluxuri de navigare |
| [docs/implementation-plan.md](docs/implementation-plan.md) | Plan, versionare, responsabilități |

## 10. Limitări cunoscute (Etapa 3)

- Testele fixe create de profesor (FR-10), cronometrul (FR-14) și statisticile pentru profesor (FR-19) au structura în baza de date, dar endpoint-urile vor fi implementate în Etapa 4.
- Limitarea încercărilor de autentificare este păstrată în memoria serverului (se resetează la repornire).
- Administratorul nu poate crea conturi direct din panou: utilizatorii se înregistrează singuri, iar administratorul le schimbă rolul.
- Lista completă și rezultatele testelor: [docs/testing.md](docs/testing.md#5-limitări-și-probleme-identificate).
