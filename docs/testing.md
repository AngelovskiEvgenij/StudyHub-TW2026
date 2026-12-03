# Testare – StudyHub (Etapa 3)

Acest document descrie testele inițiale ale prototipului: ce se testează, cu ce date, cum se rulează, ce rezultate s-au obținut și ce limitări au fost identificate.

| Parte | Responsabil | Secțiuni |
|-------|-------------|----------|
| Backend: API, persistență, CSV, securitate | Student 1 | 1–5 |
| Frontend: interfață, accesibilitate, responsive (teste în browser) | Student 2 | 6 |

## 1. Strategia de testare (backend)

| Nivel | Instrument | Ce verifică |
|-------|-----------|-------------|
| Integrare API | **Jest + Supertest** | cereri HTTP reale către aplicația Express, cu sesiuni reale, pe o bază PostgreSQL reală |
| Verificare în baza de date | interogări SQL directe în teste | că datele sunt efectiv salvate / nemodificate după fiecare operație |
| Demonstrație manuală | `scripts/demo-flow.sh` (curl) | fluxul de rezolvare a unui test și persistența, fără interfață |

Fiecare test verifică **și cazul normal, și cazurile de eroare** (cod HTTP, mesaj, faptul că nimic nu s-a salvat).

**Izolare:** testele rulează pe baza separată `studyhub_test` (`TEST_DATABASE_URL`). Fiecare fișier de test recreează schema și încarcă datele de demonstrație înainte să înceapă, deci testele nu depind de ordinea rulării și nu ating datele de dezvoltare.

### Rulare
```bash
npm test                 # toate testele
npx jest tests/csv.test.js   # o singură suită
npx jest --coverage      # cu raport de acoperire
```

## 2. Date de probă

### 2.1 Date de demonstrație (`src/db/seed.js`)
| Date | Conținut |
|------|----------|
| Utilizatori | 1 admin, 1 profesor, 2 studenți (parola `Demo12345`, doar local) |
| Materii | „Baze de date” (4 capitole, 12 întrebări) și „Tehnologii Web” (2 capitole, 3 întrebări); profesorul este asociat ambelor |
| Istoric | `student@studyhub.test` are 3 teste rezolvate la „Baze de date”, cu scoruri 40% → 60% → 80%; capitolul „SQL – JOIN-uri” rămâne sub 60%, ca graficul să arate un capitol de recapitulat |

### 2.2 Fișiere CSV de probă (`tests/fixtures/`)
| Fișier | Conținut | Rezultat așteptat |
|--------|----------|-------------------|
| `intrebari-valide-si-invalide.csv` | 20 de rânduri de date: rândul 7 are `correct = 9` la 4 variante, rândul 15 are dificultatea „dificil”, rândul 12 este duplicatul rândului 11, rândul 4 conține virgule și ghilimele în text | 17 importate, 1 omis, 2 respinse cu numărul rândului |
| `antet-gresit.csv` | antet cu coloane necunoscute | 400, cu lista coloanelor așteptate |
| `ghilimele-neinchise.csv` | ghilimele neînchise | 400, nu eroare internă |

Testele generează în plus: un fișier de 2 MB + 10 octeți, un fișier `.txt` și un CSV obținut prin export (pentru reimport).

## 3. Scenarii de testare și rezultate

Rezultatele de mai jos sunt din rularea `npm test` pe Node.js 22 și PostgreSQL 16: **53 de teste, 53 trecute, 0 eșuate** (5 suite, ~2,5 s).

### 3.1 Autentificare și roluri – `tests/auth.test.js`
| ID | Scenariu | Rezultat așteptat | Rezultat |
|----|----------|-------------------|----------|
| T-A1 | înregistrare validă | 201, rol `student`, parola în baza de date este hash bcrypt (`$2b$…`) | ✅ |
| T-A2 | email deja folosit | 409 | ✅ |
| T-A3 | email invalid, nume gol, parolă scurtă | 400 cu erori pe `email`, `fullName`, `password` | ✅ |
| T-A4 | parolă greșită | 401, mesaj generic | ✅ |
| T-A5 | login valid | cookie `HttpOnly` și `SameSite=Lax`; `/me` returnează rolul | ✅ |
| T-A6 | rută protejată fără sesiune | 401 | ✅ |
| T-A7 | logout | 204; următoarea cerere primește 401 | ✅ |
| T-A8 | student pe rute de profesor / admin | 403 | ✅ |
| T-A9 | POST cu antet `Origin` străin | 403 (CSRF) | ✅ |
| T-A10 | JSON malformat | 400 „JSON invalid”, nu 500 | ✅ |
| T-A11 | login cu cont dezactivat | 403 „Cont dezactivat” | ✅ |
| T-A12 | antetele de securitate la rulare locală (HTTP) | fără `upgrade-insecure-requests` și fără HSTS | ✅ |

### 3.2 Bancă de întrebări (UC-01) – `tests/questions.test.js`
| ID | Scenariu | Rezultat așteptat | Rezultat |
|----|----------|-------------------|----------|
| T-Q1 | profesor creează întrebare validă | 201, apare în listă la capitolul ales | ✅ |
| T-Q2 | nicio variantă corectă | 400 pe `options`; numărul de întrebări din baza de date nu se schimbă | ✅ |
| T-Q3 | text prea scurt și dificultate invalidă | 400 cu ambele erori | ✅ |
| T-Q4 | același text, cu alte majuscule și spații | 409 (duplicat) | ✅ |
| T-Q5 | capitol din altă materie | 400 | ✅ |
| T-Q6 | text cu `<script>` | salvat ca text; răspuns JSON; antet CSP prezent | ✅ |
| T-Q7 | editare | modificarea se vede | ✅ |
| T-Q8 | filtru `difficulty=easy` + paginare | doar întrebări ușoare, cel mult `pageSize` | ✅ |
| T-Q9 | ștergere | 204; dispare din API, rămâne în baza de date cu `is_active = false` | ✅ |
| T-Q10 | student creează întrebare | 403 | ✅ |
| T-Q11 | profesor pe o materie la care nu e asociat | 403 | ✅ |
| T-Q12 | ID `abc` / inexistent | 404, nu 500 | ✅ |

### 3.3 Rezolvare test – flux end-to-end (UC-02) și progres (UC-03) – `tests/practice.test.js`
| ID | Scenariu | Rezultat așteptat | Rezultat |
|----|----------|-------------------|----------|
| T-T1 | generare test cu 10 întrebări | 10 întrebări distincte; răspunsul corect și explicația **nu** apar în răspuns; rezolvarea există în baza de date, neterminată | ✅ |
| T-T2 | 10 întrebări dintr-un capitol cu 3 | 400 „Sunt disponibile doar 3 întrebări” | ✅ |
| T-T3 | capitol din altă materie / `count = 0` / materie inexistentă | 400 / 400 / 404 | ✅ |
| T-T4 | varianta altei întrebări | 400; niciun răspuns salvat | ✅ |
| T-T5 | alt student accesează sau trimite rezolvarea | 404 | ✅ |
| T-T6 | 7 corecte, 2 greșite, 1 fără răspuns | scor 7/10 = 70%; feedback cu răspunsul corect și explicația; întrebarea fără răspuns e marcată greșită | ✅ |
| T-T7 | a doua trimitere | 409; scorul salvat rămâne 7 | ✅ |
| T-T8 | istoric și progres după trimitere | rezolvarea apare cu 70% (date citite din baza de date) | ✅ |
| T-P1 | procentul pe capitol | egal cu calculul manual SQL; `weak` corect față de pragul de 60% | ✅ |
| T-P2 | student fără teste | 200 cu liste goale | ✅ |
| T-P3 | lipsește `?subject=` | 400 | ✅ |

### 3.4 Import/export CSV (UC-04) – `tests/csv.test.js`
| ID | Scenariu | Rezultat așteptat | Rezultat |
|----|----------|-------------------|----------|
| T-C1 | fișierul cu 20 de rânduri | 17 importate, 1 omis (rândul 12), 2 respinse (rândurile 7 și 15) cu motivul; capitolul „Normalizare” creat | ✅ |
| T-C2 | text cu virgule și ghilimele | salvat exact | ✅ |
| T-C3 | reimportul aceluiași fișier | 0 importate, 18 omise; numărul de întrebări neschimbat | ✅ |
| T-C4 | jurnal de importuri | două intrări cu cifrele corecte | ✅ |
| T-C5 | antet greșit | 400 cu coloanele lipsă și cele așteptate | ✅ |
| T-C6 | ghilimele neînchise | 400 | ✅ |
| T-C7 | `.txt` / fără fișier / peste 2 MB | 400 / 400 / 413 | ✅ |
| T-C8 | student importă sau exportă | 403 | ✅ |
| T-C9 | export → reimport în materie nouă | toate întrebările active importate, 0 erori | ✅ |
| T-C10 | celule care încep cu `=` sau `+` | prefixate cu `'` în fișierul exportat | ✅ |

### 3.5 Administrare (UC-05, backend) – `tests/admin.test.js`
| ID | Scenariu | Rezultat așteptat | Rezultat |
|----|----------|-------------------|----------|
| T-D1 | căutare utilizatori | doar potriviri; fără hash-uri de parolă | ✅ |
| T-D2 | student → profesor | rol schimbat | ✅ |
| T-D3 | adminul se dezactivează singur | 409 | ✅ |
| T-D4 | cont dezactivat în timpul sesiunii | următoarea cerere a acelui cont primește 401 | ✅ |
| T-D5 | materie: creare, nume duplicat, dezactivare | 201, 409, 204; dispare din listă | ✅ |
| T-D6 | endpoint inexistent | 404 JSON | ✅ |
| T-D7 | filtrare utilizatori după rol (folosită la asocierea profesorilor) | doar profesori; rol invalid → 400 | ✅ |
| T-D8 | profesorii unei materii: citire și modificare | lista reflectă modificarea | ✅ |

### 3.6 Acoperire de cod
`npx jest --coverage` pe codul din `src/`:

| Instrucțiuni | Ramuri | Funcții | Linii |
|--------------|--------|---------|-------|
| 87,4% | 76,2% | 91,9% | 91,5% |

### 3.7 Verificarea testelor
Pentru a confirma că testele detectează erori reale, în calculul scorului a fost introdusă intenționat o greșeală (orice răspuns dat era considerat corect). Testele T-T6, T-T7 și T-T8 au eșuat, iar după restaurarea codului au trecut din nou.

## 4. Demonstrație manuală (backend)

Cu serverul pornit (`npm start`) și datele de demonstrație încărcate:

```bash
bash scripts/demo-flow.sh
```

Rezultat obținut (întrebările sunt alese aleatoriu, deci diferă la fiecare rulare):
```
1) Autentificare ca student
student@studyhub.test (student)
2) Generare test de exersare (Baze de date, 5 întrebări) – fără răspunsurile corecte
   - Ce returnează un LEFT JOIN pentru rândurile fără potrivire în dreapta?
   - Ce face GROUP BY?
   - Ce identifică în mod unic un rând dintr-un tabel?
   - Ce clauză filtrează grupurile după agregare?
   - Ce returnează COUNT(*)?
3) Trimitere răspunsuri (prima variantă la fiecare întrebare)
   Scor: 2/5 (40%)
   ✘ Ce returnează un LEFT JOIN pentru rândurile fără potrivire în dreapta?
   ✘ Ce face GROUP BY?
   ✔ Ce identifică în mod unic un rând dintr-un tabel?
   ✘ Ce clauză filtrează grupurile după agregare?
   ✔ Ce returnează COUNT(*)?
4) A doua trimitere este respinsă
   HTTP 409 (așteptat 409)
5) Progres citit din baza de date
   2026-11-18: 40%
   2026-11-25: 60%
   2026-11-30: 80%
   2026-12-02: 40%
   Modelare: 70%
   SQL – JOIN-uri: 10%  ← de recapitulat
   Agregare: 75%
   Tranzacții: 100%
```
Persistența se poate verifica și direct: `psql -d studyhub -c "SELECT id, correct_count, total_count, finished_at FROM attempts ORDER BY id DESC LIMIT 3;"`. Datele rămân după repornirea serverului.

## 5. Limitări și probleme identificate

| # | Limitare / problemă | Impact | Plan |
|---|---------------------|--------|------|
| L0 | Pe macOS, în Safari, pagina rămânea la „Se încarcă…” fără stiluri: politica CSP implicită a `helmet` conținea `upgrade-insecure-requests`, iar Safari (spre deosebire de Chrome) cerea CSS-ul și JS-ul prin `https://localhost`. | aplicația nu funcționa în Safari la rulare locală | **rezolvat**: directiva și HSTS sunt activate doar în producție; testul T-A12 previne revenirea |
| L1 | Datele de demonstrație inițiale nu aveau niciun capitol sub 60%, deci graficul nu arăta „capitole de recapitulat”. | demonstrație mai puțin relevantă | **rezolvat**: istoricul de demonstrație a fost refăcut (40% → 60% → 80%) |
| L2 | Verificarea CSRF acceptă cererile fără antet `Origin` (necesar pentru curl și teste). Browserele moderne trimit `Origin` la `POST/PUT/DELETE`, iar cookie-ul `SameSite=Lax` blochează oricum trimiterea lui de pe alte site-uri. | risc redus | Etapa 4: token CSRF explicit |
| L3 | Limitarea încercărilor de autentificare este ținută în memoria procesului. | se resetează la repornire; nu funcționează pe mai multe instanțe | acceptabil pentru prototip |
| L4 | Selecția aleatorie folosește `ORDER BY random()`. | lent la zeci de mii de întrebări per materie | suficient pentru dimensiunea proiectului |
| L5 | Datele calendaristice sunt returnate în UTC (ISO 8601). | o rezolvare făcută după miezul nopții în România apare cu data zilei anterioare dacă interfața nu convertește | frontend-ul afișează datele în ora locală |
| L6 | Testele fixe create de profesor (FR-10), cronometrul (FR-14) și statisticile pentru profesor (FR-19) nu au încă endpoint-uri. | funcționalități neincluse în prototip | Etapa 4 |
| L7 | La 360 px, pagina de import avea scroll orizontal (inputul de fișier împingea cardul din grilă). | afișare greșită pe telefon | **rezolvat**, detectat de testul E-15 (vezi §6.4) |
| L8 | Administratorul nu poate crea conturi direct din panou. | utilizatorii se înregistrează singuri, apoi adminul le schimbă rolul | Etapa 4: formular de creare cont |
| L9 | Testele de interfață necesită descărcarea browserului Chromium (`npx playwright install chromium`, ~150 MB). | pas suplimentar la prima rulare | documentat în README |

## 6. Testarea interfeței (Student 2)

### 6.1 Strategie
| Nivel | Instrument | Ce verifică |
|-------|-----------|-------------|
| End-to-end în browser | **Playwright** (Chromium real) rulat din Jest | utilizatorul completează formulare și apasă butoane; se verifică ce apare pe ecran **și** ce s-a salvat în PostgreSQL |
| Accesibilitate automată | Playwright | fiecare câmp are etichetă, un singur `h1`, `lang="ro"`, navigare cu tastatura |
| Responsive automat | Playwright la 360 px | nicio pagină nu are scroll orizontal; meniul mobil funcționează |
| Verificare vizuală | `scripts/screenshots.js` | capturi la 1280 px și 375 px, în [docs/screenshots](screenshots/) |

Testele pornesc aplicația pe un port liber, folosesc aceeași bază de test separată (`studyhub_test`) și o recreează înainte de rulare.

```bash
npx playwright install chromium   # o singură dată
npm run test:e2e
```

### 6.2 Scenarii și rezultate – `tests/e2e/ui.test.js`
Rezultat: **16 teste, 16 trecute, 0 eșuate** (~23 s). Suita a fost rulată de două ori consecutiv cu același rezultat.

| ID | Scenariu (ce face utilizatorul în browser) | Rezultat așteptat | Rezultat |
|----|---------------------------------------------|-------------------|----------|
| E-1 | **Flux complet (UC-02, UC-03):** student se autentifică → *Test nou* → bifează „SQL – JOIN-uri”, 3 întrebări → răspunde și navighează cu „Următoarea” → *Trimite* → *Progresul meu* | rezultat cu 3 carduri de feedback; scorul afișat = `correct_count` din `attempts`; istoricul are 4 teste | ✅ |
| E-2 | trimite testul fără să răspundă | dialog de confirmare „2 întrebări fără răspuns”; rezultatul le marchează „✘ Fără răspuns” | ✅ |
| E-3 | deschide un test nou | răspunsul serverului folosit de pagină nu conține `isCorrect`, `correctOptionId`, `explanation`; pagina nu afișează răspunsul corect | ✅ |
| E-4 | deschide `test-nou.html` fără sesiune | redirecționare la autentificare, apoi înapoi la pagina cerută | ✅ |
| E-5 | student deschide `admin.html` | redirecționat la `progres.html` | ✅ |
| E-6 | înregistrare cu email și parolă invalide | erori sub câmpuri, `aria-invalid="true"` | ✅ |
| E-7 | parolă greșită | mesaj „Email sau parolă incorecte”, rămâne pe pagină | ✅ |
| E-8 | **UC-01:** profesor trimite o întrebare cu text prea scurt, corectează, adaugă o a treia variantă, salvează | eroare lângă câmp; după salvare, notificare „salvată”, întrebarea apare la căutare; varianta corectă e cea marcată în baza de date | ✅ |
| E-9 | în bancă există textul `<img src=x onerror=...>` | textul apare ca text; niciun `<img>` în tabel; scriptul nu rulează (XSS) | ✅ |
| E-10 | **UC-04:** profesor importă fișierul de probă din interfață | raport „17 importate · 1 omise · 2 respinse”, cu rândurile 7 și 15 și motivele lor | ✅ |
| E-11 | încearcă să importe `note.txt` | eroare „doar fișiere .csv” afișată în browser, **fără** cerere către server | ✅ |
| E-12 | **UC-05:** admin debifează „activ” pentru `student2` și salvează | eticheta devine „dezactivat”; `student2` primește „Cont dezactivat” la autentificare | ✅ |
| E-13 | admin folosește săgeata dreapta pe tab-uri | tab-ul „Materii” se selectează și se încarcă | ✅ |
| E-14 | parcurge toate paginile cu fiecare rol | toate câmpurile au etichetă; exact un `h1`; `lang="ro"` | ✅ |
| E-15 | parcurge toate paginile la 360 px | lățimea documentului ≤ 360 px; butonul „Meniu” deschide meniul (`aria-expanded="true"`) | ✅ |
| E-16 | rezolvă o întrebare doar cu tastatura (Space, săgeți) | varianta se selectează; întrebarea apare ca „cu răspuns” | ✅ |

### 6.3 Verificarea testelor
Pentru a confirma că testul de securitate E-9 detectează o problemă reală, funcția `h()` din `ui.js` a fost modificată temporar să insereze textul ca HTML (`insertAdjacentHTML`). Testul a eșuat (3 elemente `<img>` injectate în pagină), iar după restaurarea codului a trecut din nou.

### 6.4 Probleme găsite și corectate în timpul testării
| Problemă | Cum a fost găsită | Corecție |
|----------|-------------------|----------|
| Pe desktop apărea butonul „Meniu” (destinat doar telefonului) și antetul se rupea pe două rânduri | verificare vizuală a capturilor | specificitate CSS corectată (`.site-header .menu-toggle`), meniul și contul pe același rând |
| Pagina de import avea 394 px lățime pe un ecran de 360 px | testul E-15 | `min-width: 0` pentru elementele grilei, inputul de fișier pe 100% |
| Pe mobil, scorul „80%” și „(8/10)” apăreau despărțite în istoric | verificare vizuală | conținutul celulei grupat într-un singur element |
| Panoul de administrare dădea eroare JavaScript la încărcare (variabilă folosită înainte de inițializare) | erori de consolă capturate de Playwright | inițializarea tab-urilor mutată la finalul modulului |
| Titlurile care primesc focus din cod (pentru cititoarele de ecran) afișau chenarul de focus | verificare vizuală | chenarul eliminat doar pentru elementele cu `tabindex="-1"` |

### 6.5 Accesibilitate și responsive – măsuri verificate
- **Etichete:** fiecare `input`, `select`, `textarea` are `<label>` sau `aria-label` (E-14); indicațiile sunt legate cu `aria-describedby`.
- **Erori:** apar lângă câmp, câmpul primește `aria-invalid`, rezumatul are `role="alert"`, focusul se mută pe primul câmp greșit (E-6, E-8).
- **Tastatură:** link „Sari la conținut”, focus vizibil, tab-uri cu săgeți (E-13), test rezolvabil doar cu tastatura (E-16).
- **Nu doar culoare:** răspunsurile corecte / greșite au simbolurile ✔ / ✘ și textul „răspunsul tău” / „răspuns corect”; capitolele slabe au textul „de recapitulat”.
- **Grafic:** canvasul are `role="img"` și o descriere cu toate valorile, plus un tabel cu datele graficului.
- **Responsive:** testat automat la 360 px (E-15) și vizual la 375 px și 1280 px ([capturi](screenshots/)); tabelele devin carduri pe telefon.

### 6.6 Limitări ale testării interfeței
- Testele rulează doar în Chromium; Firefox și Safari au fost lăsate pentru Etapa 4.
- Contrastul culorilor a fost ales după recomandările WCAG AA, dar nu a fost măsurat automat (de ex. cu Lighthouse sau axe).
- Nu s-a testat cu un cititor de ecran real (NVDA / VoiceOver).
