// UC-02 (pasul 1) – Generarea unui test de exersare.
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { h, $, params, fillSelect, showFormErrors, clearFormErrors, clearAlert, busy, emptyState } from '../ui.js';

await initPage(['student']);

const form = $('#new-test-form');
const subject = $('#subject');
const chaptersBox = $('#chapters');
const count = $('#count');
const available = $('#available');
const summary = $('#form-alert');
let chapters = [];
const preselected = new Set((params().get('chapters') || '').split(',').filter(Boolean));

const subjects = (await api('/subjects')).filter((s) => s.questionCount > 0);
if (!subjects.length) {
  form.replaceWith(h('div', { class: 'card' }, emptyState('Nu există încă materii cu întrebări.')));
} else {
  fillSelect(subject, subjects.map((s) => ({ value: s.id, label: `${s.name} (${s.questionCount} întrebări)` })), params().get('subject'));
  subject.addEventListener('change', () => { preselected.clear(); loadChapters(); });
  chaptersBox.addEventListener('change', updateAvailable);
  await loadChapters();
}

async function loadChapters() {
  chapters = (await api(`/subjects/${subject.value}/chapters`)).filter((c) => c.questionCount > 0);
  chaptersBox.replaceChildren(...chapters.map((c, i) =>
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', value: c.id, name: i === 0 ? 'chapterIds' : null, checked: preselected.has(String(c.id)) }),
      `${c.name} `, h('span', { class: 'muted small' }, `(${c.questionCount})`))));
  updateAvailable();
}

// Numărul maxim de întrebări depinde de capitolele bifate (niciun capitol bifat = toate).
function updateAvailable() {
  const checked = selectedChapters();
  const total = chapters.filter((c) => !checked.length || checked.includes(c.id)).reduce((n, c) => n + c.questionCount, 0);
  const max = Math.min(total, 50);
  count.max = String(max);
  if (Number(count.value) > max) count.value = String(max);
  available.textContent = `Disponibile: ${total} întrebări${total > 50 ? ' (maxim 50 pe test)' : ''}.`;
}

function selectedChapters() {
  return [...chaptersBox.querySelectorAll('input:checked')].map((i) => Number(i.value));
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFormErrors(form);
  clearAlert(summary);
  const n = Number(count.value);
  if (!Number.isInteger(n) || n < 1 || n > Number(count.max)) {
    return showFormErrors(form, { message: 'Verificați numărul de întrebări.', details: [{ field: 'count', message: `Alegeți un număr între 1 și ${count.max}` }] }, summary);
  }
  await busy(form.querySelector('button[type=submit]'), async () => {
    try {
      const attempt = await api('/tests/practice', {
        method: 'POST',
        body: { subjectId: Number(subject.value), chapterIds: selectedChapters(), count: n },
      });
      location.href = `/test.html?id=${attempt.id}`;
    } catch (err) {
      showFormErrors(form, err, summary);
    }
  });
});
