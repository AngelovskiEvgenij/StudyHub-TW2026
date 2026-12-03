// UC-01 – Formularul de creare / editare a unei întrebări (2–6 variante, exact una corectă).
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { h, $, params, fillSelect, showFormErrors, clearFormErrors, clearAlert, showAlert, busy, setFlash } from '../ui.js';

await initPage(['teacher', 'admin']);

const MIN = 2;
const MAX = 6;
const form = $('#question-form');
const summary = $('#form-alert');
const optionsBox = $('#options');
const addButton = $('#add-option');
const subjectId = Number(params().get('subject'));
const questionId = params().get('id') ? Number(params().get('id')) : null;
const backUrl = `/intrebari.html?subject=${subjectId}`;
$('#cancel').href = backUrl;

let options = [{ text: '', isCorrect: true }, { text: '', isCorrect: false }];

try {
  const chapters = await api(`/subjects/${subjectId}/chapters`);
  if (!chapters.length) throw new Error('Materia nu are capitole. Adăugați mai întâi un capitol din banca de întrebări.');
  fillSelect(form.elements.chapterId, chapters.map((c) => ({ value: c.id, label: c.name })));

  if (questionId) {
    const q = await api(`/questions/${questionId}`);
    $('#page-title').textContent = 'Editează întrebarea';
    document.title = 'Editează întrebarea – StudyHub';
    form.elements.chapterId.value = q.chapterId;
    form.elements.text.value = q.text;
    form.elements.difficulty.value = q.difficulty;
    form.elements.explanation.value = q.explanation || '';
    options = q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect }));
  }
  renderOptions();
} catch (err) {
  showAlert(summary, err.message);
  form.querySelector('button[type=submit]').disabled = true;
}

function renderOptions(focusIndex) {
  optionsBox.replaceChildren(...options.map((o, i) => {
    const n = i + 1;
    const text = h('input', {
      type: 'text', id: `option-${n}`, value: o.text, maxlength: 300, required: true,
      'aria-label': `Textul variantei ${n}`,
      oninput: (e) => { options[i].text = e.target.value; },
    });
    return h('div', { class: 'option-edit' },
      h('input', {
        type: 'radio', name: 'correct', value: i, checked: o.isCorrect,
        'aria-label': `Varianta ${n} este cea corectă`,
        onchange: () => options.forEach((x, j) => { x.isCorrect = j === i; }),
      }),
      text,
      h('button', {
        type: 'button', class: 'btn-link btn-small', disabled: options.length <= MIN,
        onclick: () => {
          const wasCorrect = options[i].isCorrect;
          options.splice(i, 1);
          if (wasCorrect) options[0].isCorrect = true;
          renderOptions(Math.max(0, i - 1));
        },
      }, 'Elimină', h('span', { class: 'visually-hidden' }, ` varianta ${n}`)));
  }));
  addButton.disabled = options.length >= MAX;
  $('#options-count').textContent = `${options.length} din maxim ${MAX} variante`;
  if (focusIndex !== undefined) $(`#option-${focusIndex + 1}`)?.focus();
}

addButton.addEventListener('click', () => {
  options.push({ text: '', isCorrect: false });
  renderOptions(options.length - 1);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFormErrors(form);
  clearAlert(summary);

  const body = {
    chapterId: Number(form.elements.chapterId.value),
    text: form.elements.text.value,
    difficulty: form.elements.difficulty.value,
    explanation: form.elements.explanation.value,
    options: options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
  };

  const local = [];
  if (body.text.trim().length < 5) local.push({ field: 'text', message: 'Textul trebuie să aibă cel puțin 5 caractere' });
  if (options.some((o) => !o.text.trim())) local.push({ field: 'options', message: 'Completați textul tuturor variantelor sau eliminați variantele goale' });
  if (local.length) return showFormErrors(form, { message: 'Verificați câmpurile marcate.', details: local }, summary);

  await busy(form.querySelector('button[type=submit]'), async () => {
    try {
      await api(questionId ? `/questions/${questionId}` : `/subjects/${subjectId}/questions`, { method: questionId ? 'PUT' : 'POST', body });
      setFlash(questionId ? 'Întrebarea a fost actualizată.' : 'Întrebarea a fost salvată.');
      location.href = backUrl;
    } catch (err) {
      if (err.status === 409) err.details = [{ field: 'text', message: err.message }];
      showFormErrors(form, err, summary);
    }
  });
});
