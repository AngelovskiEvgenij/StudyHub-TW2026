// UC-02 (pașii 2–6) – Rezolvarea testului și afișarea rezultatului cu feedback.
// Răspunsul corect nu este cunoscut de browser până la trimitere: îl calculează și îl trimite serverul.
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { h, $, params, fmtDate, difficultyBadge, showAlert, toast, busy } from '../ui.js';

await initPage(['student', 'admin']);

const root = $('#test-root');
const id = Number(params().get('id'));
const storageKey = `studyhub.attempt.${id}`;

let attempt;
try {
  attempt = await api(`/attempts/${id}`);
} catch (err) {
  const box = h('div');
  showAlert(box, err.status === 404 ? 'Testul nu există sau nu îți aparține.' : err.message);
  root.replaceChildren(box, h('a', { class: 'btn', href: '/test-nou.html' }, 'Test nou'));
}

if (attempt) {
  if (attempt.finishedAt) renderResult(attempt);
  else startSolving(attempt);
}

// ---------- Rezolvare ----------

function startSolving(test) {
  document.title = `${test.title} – StudyHub`;
  const answers = loadDraft();
  let index = 0;

  const heading = h('h2', { id: 'q-heading', tabindex: '-1', class: 'muted small' });
  const bar = h('span');
  const card = h('div', { class: 'card' });
  const dots = h('nav', { class: 'question-dots', 'aria-label': 'Salt la întrebare' });
  const prev = h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => go(index - 1) }, '‹ Înapoi');
  const next = h('button', { type: 'button', class: 'btn btn-secondary', onclick: () => go(index + 1) }, 'Următoarea ›');
  const submit = h('button', { type: 'button', class: 'btn', id: 'submit-test', onclick: () => send(submit) }, 'Trimite testul');
  const alertBox = h('div', { class: 'alert', tabindex: '-1' });

  root.replaceChildren(
    h('div', { class: 'page-head' }, h('h1', {}, test.title)),
    alertBox,
    heading, h('div', { class: 'progress-bar', role: 'presentation' }, bar),
    card,
    h('div', { class: 'btn-row' }, prev, next, h('span', { class: 'actions' }), submit),
    dots);

  function go(i) {
    index = Math.max(0, Math.min(test.questions.length - 1, i));
    render();
    heading.focus();
  }

  function render() {
    const q = test.questions[index];
    const total = test.questions.length;
    heading.textContent = `Întrebarea ${index + 1} din ${total}`;
    bar.style.width = `${((index + 1) / total) * 100}%`;
    prev.disabled = index === 0;
    next.disabled = index === total - 1;

    const name = `q-${q.id}`;
    card.replaceChildren(h('fieldset', {},
      h('legend', { class: 'question-text' }, q.text),
      h('p', { class: 'muted small' }, q.chapterName, ' · ', difficultyBadge(q.difficulty)),
      h('div', { class: 'options' }, q.options.map((o) => h('label', { class: 'option' },
        h('input', {
          type: 'radio', name, value: o.id, checked: answers[q.id] === o.id,
          onchange: () => { answers[q.id] = o.id; saveDraft(answers); renderDots(); },
        }),
        h('span', {}, o.text))))));

    renderDots();
  }

  function renderDots() {
    dots.replaceChildren(...test.questions.map((q, i) => h('button', {
      type: 'button',
      class: answers[q.id] ? 'answered' : '',
      'aria-current': i === index ? 'step' : null,
      'aria-label': `Întrebarea ${i + 1}${answers[q.id] ? ', cu răspuns' : ', fără răspuns'}`,
      onclick: () => go(i),
    }, String(i + 1))));
  }

  async function send(button) {
    const unanswered = test.questions.filter((q) => !answers[q.id]).length;
    if (unanswered && !window.confirm(`Ai ${unanswered} ${unanswered === 1 ? 'întrebare' : 'întrebări'} fără răspuns, care vor fi considerate greșite. Trimiți testul?`)) return;
    await busy(button, async () => {
      try {
        const result = await api(`/attempts/${test.id}/submit`, {
          method: 'POST',
          body: { answers: test.questions.map((q) => ({ questionId: q.id, optionId: answers[q.id] || null })) },
        });
        clearDraft();
        renderResult(result);
        window.scrollTo(0, 0);
      } catch (err) {
        if (err.status === 409) { // trimis deja (de ex. din alt tab): afișăm rezultatul salvat
          clearDraft();
          toast('Testul fusese deja trimis. Se afișează rezultatul salvat.');
          renderResult(await api(`/attempts/${test.id}`));
          return;
        }
        showAlert(alertBox, err.message);
        alertBox.focus();
      }
    });
  }

  render();
}

// Răspunsurile date sunt păstrate în sessionStorage, ca o reîncărcare a paginii să nu le piardă.
function loadDraft() {
  try { return JSON.parse(sessionStorage.getItem(storageKey)) || {}; } catch { return {}; }
}
function saveDraft(answers) {
  try { sessionStorage.setItem(storageKey, JSON.stringify(answers)); } catch { /* stocare indisponibilă */ }
}
function clearDraft() {
  try { sessionStorage.removeItem(storageKey); } catch { /* stocare indisponibilă */ }
}

// ---------- Rezultat ----------

function renderResult(result) {
  document.title = `Rezultat: ${result.percent}% – StudyHub`;
  const level = result.percent >= 80 ? 'ok' : result.percent >= 60 ? 'mid' : 'bad';
  const onlyWrong = h('input', { type: 'checkbox', id: 'only-wrong' });
  const list = h('div');

  const renderList = () => list.replaceChildren(...result.questions
    .filter((q) => !onlyWrong.checked || !q.isCorrect)
    .map(feedbackCard));
  onlyWrong.addEventListener('change', renderList);

  const heading = h('h1', { tabindex: '-1' }, 'Rezultat');
  root.replaceChildren(
    h('div', { class: 'page-head' }, heading, h('span', { class: 'muted small' }, `${result.title} · ${fmtDate(result.finishedAt)}`)),
    h('section', { class: `card score score-${level}`, 'aria-live': 'polite' },
      h('strong', {}, `${result.percent}%`),
      h('span', {}, `${result.correct} din ${result.total} răspunsuri corecte`)),
    h('div', { class: 'btn-row' },
      h('a', { class: 'btn', href: `/test-nou.html?subject=${result.subjectId}` }, 'Test nou'),
      h('a', { class: 'btn btn-secondary', href: `/progres.html?subject=${result.subjectId}` }, 'Progresul meu')),
    h('h2', { class: 'visually-hidden' }, 'Feedback pe întrebări'),
    h('label', { class: 'check', for: 'only-wrong' }, onlyWrong, 'Arată doar întrebările greșite'),
    list);
  renderList();
  heading.focus();
}

function feedbackCard(q) {
  const answered = q.selectedOptionId !== null && q.selectedOptionId !== undefined;
  const verdict = q.isCorrect ? '✔ Corect' : answered ? '✘ Greșit' : '✘ Fără răspuns';
  return h('article', { class: `card feedback ${q.isCorrect ? 'correct' : 'wrong'}` },
    h('p', { class: 'verdict' }, verdict, h('span', { class: 'muted small' }, ` · întrebarea ${q.position}`)),
    h('h3', {}, q.text),
    h('ul', { class: 'answer-list' }, q.options.map((o) => {
      const isCorrect = o.id === q.correctOptionId;
      const isChosen = o.id === q.selectedOptionId;
      const labels = [isChosen ? 'răspunsul tău' : null, isCorrect ? 'răspuns corect' : null].filter(Boolean);
      return h('li', { class: isCorrect ? 'is-correct' : isChosen ? 'is-wrong' : '' },
        isCorrect ? '✔ ' : isChosen ? '✘ ' : '', o.text,
        labels.length ? h('strong', {}, ` (${labels.join(', ')})`) : '');
    })),
    q.explanation ? h('p', { class: 'explanation' }, h('strong', {}, 'Explicație: '), q.explanation) : '');
}
