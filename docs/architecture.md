# Arhitectura aplicației – StudyHub

> Actualizat la **Etapa 3 – Prototip funcțional**. Componentele marcate ✅ sunt implementate și acoperite de teste automate (API: Jest + Supertest; interfață: Playwright); cele marcate ⏳ sunt planificate pentru Etapa 4.

## 1. Vedere de ansamblu

StudyHub este o aplicație web pe **trei straturi** (client – server – bază de date), rulată ca **un singur proces Node.js**: serverul Express expune API-ul REST sub `/api` și servește static paginile din `public/`. Clientul și API-ul au aceeași origine, deci cookie-ul de sesiune funcționează fără configurare CORS. Nu se folosesc servicii externe.

```mermaid
flowchart LR
    subgraph Client["Browser (Frontend – public/)"]
        UI["10 pagini HTML5 + CSS responsiv"]
        JS["Module ES: api.js · layout.js · ui.js<br/>+ pages/*.js (câte unul per pagină)"]
        CH["Chart.js 4<br/>graficul evoluției scorurilor"]
        UI --- JS --- CH
    end

    subgraph Server["Proces Node.js + Express 5 (src/)"]
        direction TB
        MW["Middleware global<br/>helmet (CSP) · express.json (100 kB)<br/>express-session · sameOrigin (CSRF)"]
        AU["requireAuth · requireRole<br/>rate limit pe /api/auth"]
        RT["Rute (src/routes)<br/>auth · subjects · chapters · questions<br/>tests · attempts · me · admin"]
        SV["Servicii (src/services)<br/>questionService · testService<br/>statsService · csvService · accessService"]
        DA["Acces la date (src/db/pool.js)<br/>pg Pool · withTransaction · SQL parametrizat"]
        EH["errorHandler<br/>{ error, details }"]
        MW --> AU --> RT --> SV --> DA
        RT -. erori .-> EH
        SV -. erori .-> EH
    end

    DB[("PostgreSQL<br/>11 tabele de date<br/>+ tabela session")]

    JS -- "HTTP/JSON, multipart (CSV)<br/>cookie studyhub.sid" --> MW
    DA -- "SQL parametrizat ($1, $2…)" --> DB
    Server -- "pagini statice, CSS, JS,<br/>/vendor/chart.umd.js" --> UI
```

## 2. Componente implementate

### 2.1 Backend (responsabil: Student 1)

| Strat | Fișiere | Rol | Stadiu |
|-------|---------|-----|--------|
| Configurare | `src/config/index.js`, `.env` | citește variabilele de mediu; oprește pornirea dacă lipsesc (`DATABASE_URL`, `SESSION_SECRET`) | ✅ |
| Aplicație | `src/app.js`, `src/server.js` | ordinea middleware-urilor, montarea rutelor, servirea `public/` | ✅ |
| Middleware | `src/middleware/auth.js` | `requireAuth` – încarcă utilizatorul din sesiune și verifică dacă e activ; `requireRole(...)` – 403 pentru rol nepermis | ✅ |
| | `src/middleware/sameOrigin.js` | protecție CSRF: respinge `POST/PUT/DELETE` cu antet `Origin` străin | ✅ |
| | `src/middleware/upload.js` | `multer` în memorie, maxim 2 MB, un singur fișier | ✅ |
| | `src/middleware/errorHandler.js` | răspuns unitar de eroare; 404 pentru endpoint-uri inexistente | ✅ |
| Rute | `src/routes/*.js` | validează intrarea (`utils/validate.js`), apelează serviciile, alege codul HTTP | ✅ |
| Servicii | `accessService` | materia există și este activă; profesorul este asociat materiei | ✅ |
| | `questionService` | validarea întrebării (comună API și CSV), CRUD, detecție duplicate, versionare la editare | ✅ |
| | `testService` | generare test aleatoriu, încărcare rezolvare, **corectare pe server**, blocare a dublei trimiteri | ✅ |
| | `statsService` | istoric, evoluție scor, procent pe capitol, marcarea capitolelor slabe (< 60%) | ✅ |
| | `csvService` | parsare RFC 4180, validare antet și rânduri, import cu raport, export, protecție CSV injection | ✅ |
| Acces la date | `src/db/pool.js` | pool de conexiuni `pg`; `withTransaction()` cu `BEGIN/COMMIT/ROLLBACK` | ✅ |
| Schemă și date | `src/db/schema.sql`, `src/db/seed.js`, `scripts/db-init.js` | creare schemă, date de demonstrație | ✅ |
| Teste fixe create de profesor, cronometru, statistici profesor | — | FR-10, FR-14, FR-19 | ⏳ Etapa 4 |

### 2.2 Frontend (responsabil: Student 2)

Interfața este un set de **pagini HTML statice** servite de Express din `public/`, fără framework și fără pas de build. Fiecare pagină încarcă un singur modul ES (`js/pages/<pagină>.js`), care își construiește conținutul pe baza datelor primite de la API.

| Componentă | Fișiere | Rol | Stadiu |
|------------|---------|-----|--------|
| Pagini | `public/*.html` | structura semantică a fiecărui ecran (antet, `main`, formulare cu etichete, regiuni `aria-live`) | ✅ |
| Stiluri | `public/css/style.css` | variabile CSS, layout mobile-first, tabele care devin carduri sub 720 px, focus vizibil, `prefers-reduced-motion` | ✅ |
| Client API | `public/js/api.js` | **singurul loc** din care se apelează serverul: `fetch('/api/...')` cu cookie de sesiune, JSON sau `FormData`, transformă răspunsurile de eroare în `ApiError {status, message, details}`; la `401` redirecționează la autentificare cu `?next=` (doar căi interne) | ✅ |
| Antet și acces | `public/js/layout.js` | `initPage(roles)`: verifică sesiunea (`GET /api/auth/me`), trimite utilizatorul pe pagina rolului său dacă nu are acces, construiește meniul în funcție de rol, butonul „Meniu” pe mobil, deconectare | ✅ |
| Utilitare UI | `public/js/ui.js` | `h()` – construiește elemente DOM doar cu `textContent` (fără `innerHTML`); `showFormErrors()` – pune `details[]` lângă câmpuri cu `aria-invalid` și `aria-describedby`; notificări; formatarea datelor în ora locală; paginare | ✅ |
| Logica paginilor | `public/js/pages/*.js` | câte un modul per pagină (vezi tabelul de mai jos) | ✅ |
| Grafice | ruta `/vendor/chart.umd.js` din `src/app.js` | Chart.js este servit local de Express la `/vendor/chart.umd.js` (fără CDN, deci funcționează offline și respectă politica CSP `script-src 'self'`) | ✅ |

| Pagină | Modul | Roluri | Funcționalitate |
|--------|-------|--------|-----------------|
| `login.html` | `login.js` | public | autentificare / înregistrare, validare în browser |
| `progres.html` | `progres.js` | student | grafic, reușită pe capitole, statistici, istoric (UC-03) |
| `test-nou.html` | `test-nou.js` | student | generare test (UC-02) |
| `test.html` | `test.js` | student | rezolvare și rezultat cu feedback (UC-02) |
| `intrebari.html` | `intrebari.js` | profesor, admin | bancă cu filtre, paginare, capitole (UC-01) |
| `intrebare.html` | `intrebare.js` | profesor, admin | formular întrebare (UC-01) |
| `import.html` | `import.js` | profesor, admin | import / export CSV (UC-04) |
| `admin.html` | `admin.js` | admin | utilizatori, materii, jurnal importuri (UC-05) |
| `cont.html` | `cont.js` | toți | schimbare parolă |

**Reguli de comunicare cu backend-ul** (respectate de toate paginile):
- cererile pleacă doar prin `api()`, cu `credentials: 'same-origin'`; corpul este JSON, cu excepția importului CSV (`FormData`);
- o eroare `400` cu `details[]` este afișată lângă câmpul cu `name` egal cu `details[].field`; erorile fără câmp apar în rezumatul formularului (`role="alert"`);
- `401` → pagina de autentificare, apoi revenire la pagina cerută; `403` / `404` / `409` → mesajul serverului, fără a pierde ce a completat utilizatorul;
- verificarea rolului din `layout.js` este doar pentru navigare; **drepturile reale le verifică serverul** la fiecare cerere;
- butoanele se dezactivează cât timp cererea rulează (fără trimiteri duble);
- validarea din browser (câmpuri obligatorii, email, lungimea parolei, fișier `.csv` sub 2 MB) dă un răspuns rapid, dar serverul validează oricum aceleași reguli.

**Starea în browser:** nu se păstrează date importante în browser. Singurele lucruri stocate local sunt răspunsurile unui test în curs (`sessionStorage`, ca o reîncărcare a paginii să nu le piardă; se șterg la trimitere) și mesajul de confirmare afișat după o redirecționare. Totul este protejat cu `try/catch`, deci aplicația funcționează și dacă stocarea este blocată.

## 3. Comunicarea dintre componente

### 3.1 Ciclul unei cereri în backend

```mermaid
flowchart TB
    R["Cerere HTTP"] --> H["helmet: antete de securitate, CSP"]
    H --> J["express.json: parsează corpul (max. 100 kB)<br/>JSON invalid → 400"]
    J --> S["express-session: citește cookie-ul, încarcă sesiunea din tabela session"]
    S --> O{"sameOrigin<br/>metodă care modifică date?"}
    O -- "Origin străin" --> E403["403"]
    O -- ok --> A{"requireAuth<br/>(în afară de /api/auth)"}
    A -- "fără sesiune / cont inactiv" --> E401["401"]
    A -- ok --> RL{"requireRole"}
    RL -- "rol nepermis" --> E403b["403"]
    RL -- ok --> V["ruta: validare intrare → 400 cu details"]
    V --> SV["serviciu: reguli de business, acces la materie/proprietate"]
    SV --> DB[("PostgreSQL")]
    SV --> OK["2xx JSON / CSV"]
```

### 3.2 Autentificare și sesiune ✅
1. `POST /api/auth/login` – serverul caută utilizatorul după email și compară parola cu hash-ul bcrypt. Dacă emailul nu există, se compară totuși cu un hash fix, ca timpul de răspuns să nu dezvăluie ce conturi există; mesajul de eroare este același („Email sau parolă incorecte”).
2. La succes, sesiunea este **regenerată** (protecție *session fixation*) și se salvează doar `userId` în tabela `session` din PostgreSQL.
3. Browserul primește cookie-ul `studyhub.sid` cu `HttpOnly`, `SameSite=Lax` (și `Secure` în producție), valabil 2 ore de la ultima cerere.
4. La fiecare cerere, `requireAuth` reîncarcă utilizatorul din `users`: un cont dezactivat de administrator pierde accesul imediat, fără să aștepte expirarea sesiunii.

### 3.3 Flux end-to-end: rezolvarea unui test ✅

```mermaid
sequenceDiagram
    actor S as Student
    participant F as Frontend
    participant R as routes/tests.js
    participant T as testService
    participant D as PostgreSQL

    S->>F: alege materia, capitolele, 10 întrebări
    F->>R: POST /api/tests/practice {subjectId, chapterIds, count}
    R->>R: validare (count 1–50, ID-uri întregi)
    R->>T: generatePractice()
    T->>D: BEGIN · COUNT întrebări disponibile
    alt prea puține
        T-->>F: 400 „Sunt disponibile doar N întrebări”
    end
    T->>D: SELECT … ORDER BY random() LIMIT 10
    T->>D: INSERT tests, test_questions, attempts · COMMIT
    T-->>F: 201 {id, questions[] fără răspuns corect}
    S->>F: răspunde, apasă „Trimite”
    F->>R: POST /api/attempts/:id/submit {answers[]}
    R->>T: submit()
    T->>D: BEGIN · SELECT attempt FOR UPDATE
    alt deja trimis
        T-->>F: 409
    end
    T->>T: fiecare optionId aparține întrebării? (altfel 400)
    T->>D: INSERT attempt_answers · UPDATE attempts (scor, finished_at) · COMMIT
    T-->>F: 200 {correct, total, percent, feedback per întrebare}
    F->>R: GET /api/me/progress?subject=1
    R-->>F: evoluție scor + procent pe capitol (calculate din attempt_answers)
```

Decizii importante:
- **Răspunsul corect nu ajunge în browser înainte de trimitere** – serverul elimină `isCorrect`, `correctOptionId` și `explanation` din întrebările unei rezolvări neterminate.
- **Scorul se calculează doar pe server**; clientul trimite numai ID-urile variantelor alese. Întrebările fără răspuns se înregistrează ca greșite.
- `SELECT … FOR UPDATE` blochează rândul rezolvării pe durata tranzacției, deci două trimiteri simultane nu pot produce două scoruri.

### 3.4 Flux import CSV ✅

```mermaid
sequenceDiagram
    actor P as Profesor
    participant F as Frontend
    participant R as routes/subjects.js
    participant C as csvService
    participant D as PostgreSQL

    P->>F: selectează fișierul
    F->>R: POST /api/subjects/:id/questions/import (multipart, câmpul „file”)
    R->>R: multer: max. 2 MB (altfel 413), fișier ținut doar în memorie
    R->>C: importQuestions()
    C->>C: profesor asociat materiei? extensie .csv? UTF-8? CSV parsabil? antet corect?
    C->>D: BEGIN
    loop fiecare rând
        C->>C: validare (aceleași reguli ca la creare manuală)
        alt invalid
            C->>C: errors.push({row, reason})
        else valid
            C->>D: capitol nou, dacă e cazul
            C->>D: SAVEPOINT · INSERT … ON CONFLICT DO NOTHING
            Note right of D: conflict = duplicat → skippedRows
        end
    end
    C->>D: INSERT import_logs · COMMIT
    C-->>F: 200 {imported, skipped, rejected, createdChapters, errors[], skippedRows[]}
```

## 4. Securitate implementată

| Risc | Măsură | Unde | Test |
|------|--------|------|------|
| Parole expuse | bcrypt, cost 12; hash-ul nu apare în niciun răspuns | `routes/auth.js` | T-A1 |
| Ghicirea conturilor | mesaj de eroare identic + comparare cu hash fix; rate limit 20 cereri / 15 min pe `/api/auth` | `routes/auth.js` | T-A4 |
| Session fixation / furt cookie | `session.regenerate()` la login; cookie `HttpOnly`, `SameSite=Lax`, `Secure` în producție | `app.js`, `routes/auth.js` | T-A5, T-A7 |
| Acces neautorizat | `requireAuth`, `requireRole`, verificarea asocierii profesor–materie și a autorului întrebării; rezolvarea altui student răspunde 404 | `middleware/auth.js`, `accessService`, `testService` | T-A6, T-A8, T-Q10, T-Q11, T-T5 |
| SQL injection | exclusiv interogări parametrizate; valorile de paginare sunt numere validate | `src/db`, toate serviciile | T-Q12 |
| XSS | conținutul se stochează ca text; API-ul răspunde doar JSON; CSP `default-src 'self'`, `script-src 'self'` prin helmet; frontend-ul construiește DOM-ul doar cu `textContent` (`ui.js`) | `app.js`, `public/js/ui.js` | T-Q6, E-9 |
| CSRF | `SameSite=Lax` + verificarea antetului `Origin` pe cereri care modifică date | `middleware/sameOrigin.js` | T-A9 |
| Fișiere încărcate | doar `.csv`, max. 2 MB, procesare în memorie, nu se salvează pe disc | `middleware/upload.js`, `csvService` | T-C7 |
| CSV injection (formule Excel) | celulele care încep cu `= + - @` primesc prefixul `'` la export | `csvService` | T-C10 |
| Secrete | `.env` în `.gitignore`; aplicația nu pornește fără `SESSION_SECRET` | `config/index.js` | – |

## 5. Gestionarea erorilor

Toate erorile au formatul `{ "error": "mesaj", "details": [{ "field": "...", "message": "..." }] }` (câmpul `details` apare doar la erori de validare). Erorile neprevăzute devin `500` cu mesaj generic; detaliile se scriu doar în jurnalul serverului.

| Cod | Situație | Exemplu |
|-----|----------|---------|
| 400 | date invalide, JSON malformat, CSV invalid | întrebare fără variantă corectă |
| 401 | lipsă sesiune / parolă greșită / cont dezactivat în timpul sesiunii | acces la `/api/subjects` fără login |
| 403 | rol sau asociere insuficientă, origine străină, cont dezactivat la login | student pe `/api/admin/users` |
| 404 | resursă sau endpoint inexistent, ID nenumeric | `/api/questions/abc` |
| 409 | conflict | email existent, întrebare duplicat, test deja trimis |
| 413 | fișier sau corp de cerere prea mare | CSV de 3 MB |
| 429 | prea multe încercări de autentificare | 21 de login-uri în 15 minute |
| 500 | eroare internă | – |

## 6. Mediu de rulare

Local: `npm start` + PostgreSQL local (pașii sunt în [README](../README.md#7-instalare-și-rulare)). Testele automate folosesc o bază de date separată (`TEST_DATABASE_URL`) pe care o recreează la fiecare suită.
