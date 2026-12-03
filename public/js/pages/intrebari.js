// UC-01 – Banca de întrebări a profesorului: listare cu filtre și paginare, ștergere, capitole.
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { h, $, params, fillSelect, difficultyBadge, emptyState, pagination, toast, showAlert, showFlash, showFormErrors, clearFormErrors } from '../ui.js';

const user = await initPage(['teacher', 'admin']);
showFlash();

const subject = $('#subject');
const chapterFilter = $('#chapter-filter');
const difficulty = $('#difficulty');
const search = $('#search');
const listBox = $('#question-list');
const newLink = $('#new-question');
const importLink = $('#import-link');
const state = { page: 1 };
let chapters = [];

const subjects = (await api('/subjects')).filter((s) => s.canManage);
if (!subjects.length) {
  $('#bank').replaceChildren(h('div', { class: 'card' }, emptyState('Nu sunteți asociat încă niciunei materii. Administratorul vă poate asocia din panoul de administrare.')));
} else {
  fillSelect(subject, subjects.map((s) => ({ value: s.id, label: s.name })), params().get('subject'));
  subject.addEventListener('change', () => { state.page = 1; changeSubject(); });
  chapterFilter.addEventListener('change', () => { state.page = 1; loadQuestions(); });
  difficulty.addEventListener('change', () => { state.page = 1; loadQuestions(); });
  let timer;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.page = 1; loadQuestions(); }, 300); });
  $('#chapter-form').addEventListener('submit', addChapter);
  await changeSubject();
}

async function changeSubject() {
  window.history.replaceState(null, '', `?subject=${subject.value}`);
  newLink.href = `/intrebare.html?subject=${subject.value}`;
  importLink.href = `/import.html?subject=${subject.value}`;
  await loadChapters();
  await loadQuestions();
}

async function loadChapters() {
  chapters = await api(`/subjects/${subject.value}/chapters`);
  fillSelect(chapterFilter, [{ value: '', label: 'Toate capitolele' }, ...chapters.map((c) => ({ value: c.id, label: c.name }))], '');
  newLink.setAttribute('aria-disabled', String(!chapters.length));
  $('#chapter-list').replaceChildren(...(chapters.length ? chapters.map((c) => h('li', {},
    h('span', {}, c.name, h('span', { class: 'muted small' }, ` · ${c.questionCount} întrebări`)),
    c.questionCount === 0 ? h('button', { type: 'button', class: 'btn-link btn-small', onclick: () => removeChapter(c) }, 'Șterge',
      h('span', { class: 'visually-hidden' }, ` capitolul ${c.name}`)) : '')) : [h('li', { class: 'muted' }, 'Niciun capitol. Adăugați primul capitol mai jos.')]));
}

async function loadQuestions() {
  const query = new URLSearchParams({ page: state.page, pageSize: 15 });
  if (chapterFilter.value) query.set('chapter', chapterFilter.value);
  if (difficulty.value) query.set('difficulty', difficulty.value);
  if (search.value.trim()) query.set('search', search.value.trim());
  listBox.setAttribute('aria-busy', 'true');
  try {
    const data = await api(`/subjects/${subject.value}/questions?${query}`);
    renderList(data);
  } catch (err) {
    const box = h('div');
    showAlert(box, err.message);
    listBox.replaceChildren(box);
  } finally {
    listBox.removeAttribute('aria-busy');
  }
}

function renderList(data) {
  if (!data.items.length) {
    const filtered = chapterFilter.value || difficulty.value || search.value.trim();
    listBox.replaceChildren(emptyState(filtered ? 'Nicio întrebare nu corespunde filtrelor.' : 'Banca acestei materii este goală. Adăugați o întrebare sau importați un fișier CSV.'));
    return;
  }
  const canEdit = (q) => user.role === 'admin' || q.authorId === user.id;
  listBox.replaceChildren(
    h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
      h('caption', { class: 'visually-hidden' }, `Întrebările materiei ${subject.selectedOptions[0].textContent}`),
      h('thead', {}, h('tr', {}, h('th', {}, 'Întrebare'), h('th', {}, 'Capitol'), h('th', {}, 'Dificultate'), h('th', {}, 'Acțiuni'))),
      h('tbody', {}, data.items.map((q) => h('tr', {},
        h('td', { 'data-label': 'Întrebare' }, q.text),
        h('td', { 'data-label': 'Capitol' }, q.chapterName),
        h('td', { 'data-label': 'Dificultate' }, difficultyBadge(q.difficulty)),
        h('td', { 'data-label': 'Acțiuni' }, canEdit(q) ? [
          h('a', { class: 'btn-link btn-small', href: `/intrebare.html?subject=${subject.value}&id=${q.id}` }, 'Editează',
            h('span', { class: 'visually-hidden' }, `: ${q.text}`)),
          h('button', { type: 'button', class: 'btn-link btn-small', onclick: () => remove(q) }, 'Șterge',
            h('span', { class: 'visually-hidden' }, `: ${q.text}`)),
        ] : h('span', { class: 'muted small' }, 'creată de alt profesor'))))))),
    pagination(data, (page) => { state.page = page; loadQuestions(); }));
}

async function remove(q) {
  if (!window.confirm(`Ștergeți întrebarea „${q.text}”?\nRezultatele testelor deja rezolvate rămân neschimbate.`)) return;
  try {
    await api(`/questions/${q.id}`, { method: 'DELETE' });
    toast('Întrebarea a fost ștearsă.');
    await Promise.all([loadQuestions(), loadChapters()]);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function addChapter(event) {
  event.preventDefault();
  const form = event.currentTarget;
  clearFormErrors(form);
  try {
    await api(`/subjects/${subject.value}/chapters`, { method: 'POST', body: { name: form.elements.name.value } });
    toast(`Capitolul „${form.elements.name.value.trim()}” a fost adăugat.`);
    form.reset();
    await loadChapters();
  } catch (err) {
    if (err.status === 409) err.details = [{ field: 'name', message: 'Există deja un capitol cu acest nume' }];
    showFormErrors(form, err);
  }
}

async function removeChapter(c) {
  if (!window.confirm(`Ștergeți capitolul „${c.name}”?`)) return;
  try {
    await api(`/chapters/${c.id}`, { method: 'DELETE' });
    toast('Capitolul a fost șters.');
    await loadChapters();
  } catch (err) {
    toast(err.message, 'error');
  }
}
