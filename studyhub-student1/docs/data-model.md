# Model de date, persistență și API – StudyHub

> Actualizat la **Etapa 3**. Schema descrisă aici este cea implementată în [`src/db/schema.sql`](../src/db/schema.sql).

## 1. Diagrama entitate–relație (implementată)

```mermaid
erDiagram
    USERS ||--o{ SUBJECT_TEACHERS : "predă"
    SUBJECTS ||--o{ SUBJECT_TEACHERS : "are profesori"
    SUBJECTS ||--o{ CHAPTERS : "conține"
    CHAPTERS ||--o{ QUESTIONS : "grupează"
    USERS ||--o{ QUESTIONS : "creează"
    QUESTIONS ||--|{ ANSWER_OPTIONS : "are 2–6 variante"
    SUBJECTS ||--o{ TESTS : "aparține"
    USERS ||--o{ TESTS : "creează"
    TESTS ||--|{ TEST_QUESTIONS : "include"
    QUESTIONS ||--o{ TEST_QUESTIONS : "apare în"
    TESTS ||--o{ ATTEMPTS : "rezolvat prin"
    USERS ||--o{ ATTEMPTS : "rezolvă"
    ATTEMPTS ||--o{ ATTEMPT_ANSWERS : "conține"
    QUESTIONS ||--o{ ATTEMPT_ANSWERS : "primește"
    ANSWER_OPTIONS ||--o{ ATTEMPT_ANSWERS : "aleasă"
    USERS ||--o{ IMPORT_LOGS : "execută"
    SUBJECTS ||--o{ IMPORT_LOGS : "țintă"

    USERS {
        serial id PK
        varchar email UK "254"
        varchar full_name "100"
        varchar password_hash "bcrypt"
        user_role role "student|teacher|admin"
        boolean is_active
        timestamptz created_at
    }
    SUBJECTS {
        serial id PK
        varchar name UK "100"
        varchar description "500, opțional"
        boolean is_active
    }
    SUBJECT_TEACHERS {
        int subject_id PK,FK
        int user_id PK,FK
    }
    CHAPTERS {
        serial id PK
        int subject_id FK
        varchar name "unic în materie"
        int position
    }
    QUESTIONS {
        serial id PK
        int chapter_id FK
        int author_id FK
        varchar text "5–1000"
        difficulty_level difficulty "easy|medium|hard"
        varchar explanation "opțional"
        char text_hash "SHA-256"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    ANSWER_OPTIONS {
        serial id PK
        int question_id FK
        varchar text "1–300"
        boolean is_correct
        int position
    }
    TESTS {
        serial id PK
        int subject_id FK
        int created_by FK
        varchar title
        test_type type "teacher|practice"
        int time_limit_seconds "null = fără limită"
        timestamptz created_at
    }
    TEST_QUESTIONS {
        int test_id PK,FK
        int question_id PK,FK
        int position
    }
    ATTEMPTS {
        serial id PK
        int test_id FK
        int student_id FK
        timestamptz started_at
        timestamptz finished_at "null = în curs"
        int correct_count
        int total_count
    }
    ATTEMPT_ANSWERS {
        int attempt_id PK,FK
        int question_id PK,FK
        int selected_option_id FK "null = fără răspuns"
        boolean is_correct
    }
    IMPORT_LOGS {
        serial id PK
        int user_id FK
        int subject_id FK
        varchar filename
        int imported
        int skipped
        int rejected
        timestamptz created_at
    }
```

## 2. Modificări față de Etapa 2

| Modificare | Motiv |
|------------|-------|
| Tipuri `ENUM` în PostgreSQL pentru `role`, `difficulty`, `type` | valorile invalide sunt respinse chiar de baza de date, nu doar de aplicație |
| `questions.updated_at` | evidența modificărilor întrebărilor |
| Unicitatea `text_hash` este **pe capitol și doar pentru întrebări active** (index parțial) | aceeași întrebare poate exista în capitole diferite; o întrebare ștearsă logic poate fi recreată |
| Index parțial `one_correct_option` | baza de date garantează cel mult o variantă corectă per întrebare |
| Tabela `session` | sesiunile sunt persistate în PostgreSQL (supraviețuiesc repornirii serverului) |
| Editarea unei întrebări deja folosite în teste creează o **versiune nouă** | rezultatele istorice rămân corecte (feedbackul vechi nu se schimbă retroactiv) |

## 3. Entități – reguli implementate

| Entitate | Reguli și constrângeri |
|----------|------------------------|
| `users` | email unic, salvat cu litere mici; parola minim 8 caractere, cu literă și cifră, stocată doar ca hash bcrypt (cost 12); conturile se **dezactivează**, nu se șterg |
| `subjects` | nume unic; ștergerea = dezactivare (`is_active = false`) |
| `subject_teachers` | asociere M:N; un profesor gestionează doar materiile la care este asociat; la schimbarea rolului din „profesor” asocierile se șterg |
| `chapters` | nume unic în cadrul materiei; nu se poate șterge un capitol care conține întrebări (409) |
| `questions` | `chapter_id` cu `ON DELETE RESTRICT`; ștergere logică (`is_active`); `text_hash` = SHA-256 al textului normalizat (fără spații în plus, litere mici) |
| `answer_options` | 2–6 variante, texte distincte, **exact una** corectă (verificat în serviciu; „cel mult una” garantat și de index) |
| `tests` | `practice` = generat pentru un student; `teacher` = set fix creat de profesor (endpoint-uri în Etapa 4) |
| `attempts` | o rezolvare se trimite o singură dată (`finished_at` nenul → 409); scor = `correct_count / total_count` |
| `attempt_answers` | cheie primară (`attempt_id`, `question_id`): un singur răspuns per întrebare |
| `import_logs` | doar cifre agregate și numele fișierului; conținutul CSV nu se păstrează |

**Statistici** – nu sunt stocate, ci calculate la cerere prin interogări de agregare:
- *evoluția scorului*: `ROUND(100 * correct_count / total_count)` pentru fiecare rezolvare terminată, în ordine cronologică;
- *reușita pe capitol*: `COUNT(*) FILTER (WHERE is_correct) / COUNT(*)` din `attempt_answers`, grupat după capitolul întrebării; capitolele sub **60%** primesc `weak: true`.

**Indexuri:** `questions(chapter_id)`, `questions(chapter_id, text_hash) WHERE is_active` (unic), `answer_options(question_id) WHERE is_correct` (unic), `attempts(student_id, finished_at)`, `attempt_answers(question_id)`, `session(expire)`.

## 4. Mecanismul de persistență

- **SGBD:** PostgreSQL, accesat prin driverul `pg` cu un **pool de conexiuni** (`src/db/pool.js`). Conexiunea se configurează din `DATABASE_URL` (fișierul `.env`).
- **Interogări:** exclusiv **parametrizate** (`$1, $2…`); nicio valoare primită de la utilizator nu este concatenată în SQL.
- **Tranzacții:** operațiile care scriu în mai multe tabele rulează în `withTransaction()` (`BEGIN` … `COMMIT`, cu `ROLLBACK` automat la eroare):
  - crearea / editarea unei întrebări (întrebare + variante);
  - generarea unui test (test + întrebări + rezolvare);
  - trimiterea unui test (răspunsuri + scor), cu `SELECT … FOR UPDATE` pe rezolvare;
  - importul CSV, cu un `SAVEPOINT` per rând: o eroare neașteptată pe un rând anulează doar acel rând.
- **Integritate:** chei străine, `UNIQUE`, `CHECK`, tipuri `ENUM` și indexuri parțiale; regulile care nu pot fi exprimate în schemă (exact o variantă corectă, variante fără goluri) sunt validate în servicii.
- **Sesiuni:** stocate în tabela `session` prin `connect-pg-simple`; sesiunile expirate sunt șterse periodic (la 15 minute).
- **Inițializare:** `npm run db:init` rulează `schema.sql` (recreează tabelele) și `seed.js` (date de demonstrație cu parole hash-uite). `npm run db:init -- --empty` creează doar schema.
- **Ștergeri:** utilizatorii, materiile și întrebările se dezactivează în loc să fie șterse, ca istoricul rezultatelor să rămână consistent.

## 5. API REST implementat

Prefix `/api`. Răspunsuri JSON (excepție: exportul CSV). Rol: **S** = student, **P** = profesor (doar materiile asociate), **A** = administrator, **public** = fără autentificare. Erorile au formatul `{error, details?}` ([architecture.md §5](architecture.md#5-gestionarea-erorilor)).

### 5.1 Autentificare
| Metodă | Endpoint | Rol | Corp / parametri | Răspuns |
|--------|----------|-----|------------------|---------|
| POST | `/auth/register` | public | `{email, fullName, password}` | 201 `{user}` · 400 · 409 |
| POST | `/auth/login` | public | `{email, password}` | 200 `{user}` · 401 · 403 (cont dezactivat) · 429 |
| POST | `/auth/logout` | – | – | 204 |
| GET | `/auth/me` | autentificat | – | 200 `{user}` · 401 |
| PUT | `/auth/password` | autentificat | `{currentPassword, newPassword}` | 204 · 400 |

### 5.2 Materii și capitole
| Metodă | Endpoint | Rol | Răspuns |
|--------|----------|-----|---------|
| GET | `/subjects` | S, P, A | listă `{id, name, description, questionCount, canManage}` |
| POST | `/subjects` | A | 201 · 400 · 409 (nume existent) |
| PUT | `/subjects/:id` | A | 200 · 404 |
| DELETE | `/subjects/:id` | A | 204 (dezactivare) |
| GET | `/subjects/:id/teachers` | A | profesorii asociați `{id, email, fullName}[]` |
| PUT | `/subjects/:id/teachers` | A | `{teacherIds: [..]}` → 200 · 400 |
| GET | `/subjects/:id/chapters` | S, P, A | `{id, name, position, questionCount}[]` |
| POST | `/subjects/:id/chapters` | P, A | `{name}` → 201 · 409 (nume existent) |
| PUT / DELETE | `/chapters/:id` | P, A | 200 / 204 · 409 (capitol cu întrebări) |

### 5.3 Întrebări
| Metodă | Endpoint | Rol | Răspuns |
|--------|----------|-----|---------|
| GET | `/subjects/:id/questions?chapter=&difficulty=&search=&page=&pageSize=` | P, A | `{items[], page, pageSize, total}` |
| POST | `/subjects/:id/questions` | P, A | 201 întrebarea completă · 400 · 409 (duplicat) |
| GET | `/questions/:id` | P, A | întrebarea cu variante și `isCorrect` |
| PUT | `/questions/:id` | P (proprii), A | 200 · 403 · 409 |
| DELETE | `/questions/:id` | P (proprii), A | 204 (ștergere logică) |

### 5.4 Teste și rezolvări
| Metodă | Endpoint | Rol | Răspuns |
|--------|----------|-----|---------|
| POST | `/tests/practice` | S | `{subjectId, chapterIds?, count}` → 201 rezolvarea deschisă (fără răspunsuri corecte) · 400 |
| GET | `/attempts/:id` | S (proprii), A | rezolvarea; după trimitere include scorul și feedbackul · 404 |
| POST | `/attempts/:id/submit` | S (proprii) | `{answers: [{questionId, optionId|null}]}` → 200 scor + feedback · 400 · 404 · 409 |

### 5.5 Progres
| Metodă | Endpoint | Rol | Răspuns |
|--------|----------|-----|---------|
| GET | `/me/attempts?subject=` | autentificat | istoric `{id, title, subjectName, finishedAt, correct, total, percent}[]` |
| GET | `/me/progress?subject=` | autentificat | `{timeline[], chapters[{chapterName, percent, weak}], weakThreshold}` |

### 5.6 CSV
| Metodă | Endpoint | Rol | Răspuns |
|--------|----------|-----|---------|
| POST | `/subjects/:id/questions/import` | P, A | multipart, câmpul `file` → 200 raport · 400 · 413 |
| GET | `/subjects/:id/questions/export` | P, A | fișier `text/csv` (UTF-8 cu BOM, pentru Excel) |

### 5.7 Administrare
| Metodă | Endpoint | Rol | Răspuns |
|--------|----------|-----|---------|
| GET | `/admin/users?search=&role=&page=` | A | `{items[], page, pageSize, total}`; `role` opțional (student / teacher / admin) |
| PUT | `/admin/users/:id` | A | `{role?, isActive?}` → 200 · 409 (propriul cont) |
| GET | `/admin/import-logs` | A | ultimele 100 de importuri |

### 5.8 Exemple

`POST /api/tests/practice` → `201`
```json
{
  "id": 4, "title": "Exersare – Baze de date", "subjectId": 1, "total": 2, "finishedAt": null,
  "questions": [
    { "id": 4, "position": 1, "text": "Ce returnează un INNER JOIN?", "difficulty": "medium", "chapterName": "SQL – JOIN-uri",
      "options": [ {"id": 13, "text": "Toate rândurile din ambele tabele"}, {"id": 14, "text": "Doar rândurile cu potrivire în ambele tabele"} ] }
  ]
}
```

`POST /api/attempts/4/submit` cu `{"answers":[{"questionId":4,"optionId":13}]}` → `200`
```json
{
  "id": 4, "correct": 0, "total": 2, "percent": 0,
  "questions": [
    { "id": 4, "selectedOptionId": 13, "correctOptionId": 14, "isCorrect": false,
      "explanation": "INNER JOIN păstrează doar rândurile care se potrivesc.", "...": "..." }
  ]
}
```

`POST /api/subjects/1/questions/import` → `200`
```json
{
  "imported": 17, "skipped": 1, "rejected": 2, "createdChapters": ["Normalizare"],
  "errors": [
    { "row": 7, "reason": "Variantă corectă invalidă (correct = 9, există 4 variante)" },
    { "row": 15, "reason": "Dificultate invalidă (permise: easy, medium, hard)" }
  ],
  "skippedRows": [ { "row": 12, "reason": "Duplicat (întrebarea există deja în capitol)" } ]
}
```

## 6. Formatul fișierului CSV

- UTF-8 (cu sau fără BOM), separator virgulă, câmpurile cu virgule, ghilimele sau linii noi între ghilimele (RFC 4180); maxim 2 MB și 2000 de rânduri.
- Rândul 1 este antetul; numerotarea rândurilor din raport corespunde liniilor din fișier.
- Ordinea coloanelor nu contează; coloanele necunoscute sau duplicate resping fișierul.

```csv
chapter,text,difficulty,option_1,option_2,option_3,option_4,correct,explanation
"SQL – JOIN-uri","Ce returnează un INNER JOIN?",medium,"Toate rândurile","Doar rândurile cu potrivire","Doar tabelul stâng","Produsul cartezian",2,"Păstrează doar potrivirile."
```

| Coloană | Obligatorie | Reguli |
|---------|-------------|--------|
| `chapter` | da | 1–100 caractere; dacă nu există în materie, capitolul se creează și apare în `createdChapters` |
| `text` | da | 5–1000 caractere |
| `difficulty` | da | `easy`, `medium` sau `hard` |
| `option_1`, `option_2` | da | 1–300 caractere |
| `option_3` … `option_6` | nu | completate fără goluri între ele |
| `correct` | da | număr de la 1 la numărul de variante completate |
| `explanation` | nu | maxim 1000 caractere |

| Situație | Rezultat |
|----------|----------|
| fișier lipsă, fără extensia `.csv`, gol, non-UTF-8, ghilimele neînchise, antet greșit | **400**, nimic importat |
| fișier peste 2 MB | **413** |
| rând invalid | rândul apare în `errors` cu numărul și motivul; celelalte rânduri se importă |
| rând duplicat (în bancă sau mai sus în același fișier) | apare în `skippedRows`, nu se importă |

Exportul folosește aceleași coloane, deci fișierul exportat se poate reimporta direct. Celulele care încep cu `=`, `+`, `-` sau `@` sunt prefixate cu `'` la export (protecție împotriva formulelor executate de Excel), iar prefixul este eliminat la reimport.
