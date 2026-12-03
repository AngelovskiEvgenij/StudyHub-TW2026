// UC-05 – Panoul de administrare: utilizatori (rol, activare), materii și profesori, jurnal importuri.
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { h, $, fmtDate, ROLE, emptyState, pagination, toast, showAlert, showFormErrors, clearFormErrors, busy } from '../ui.js';

const me = await initPage(['admin']);

// ---------- Tab-uri accesibile (săgeți stânga/dreapta, Home/End) ----------
const tabs = [...document.querySelectorAll('[role="tab"]')];
const loaders = { users: loadUsers, subjects: loadSubjects, logs: loadLogs };
const loaded = new Set();

function selectTab(tab, focus = true) {
  for (const t of tabs) {
    const selected = t === tab;
    t.setAttribute('aria-selected', String(selected));
    t.tabIndex = selected ? 0 : -1;
    $(`#${t.getAttribute('aria-controls')}`).hidden = !selected;
  }
  if (focus) tab.focus();
  const name = tab.dataset.tab;
  window.history.replaceState(null, '', `#${name}`);
  if (!loaded.has(name)) { loaded.add(name); loaders[name](); }
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (e) => {
    const moves = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in moves)) return;
    e.preventDefault();
    selectTab(tabs[(moves[e.key] + tabs.length) % tabs.length]);
  });
});

// ---------- Utilizatori ----------
const userState = { page: 1 };
const usersBox = $('#users-list');
let searchTimer;
$('#user-search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { userState.page = 1; loadUsers(); }, 300); });
$('#user-role').addEventListener('change', () => { userState.page = 1; loadUsers(); });

async function loadUsers() {
  const query = new URLSearchParams({ page: userState.page, search: $('#user-search').value.trim() });
  if ($('#user-role').value) query.set('role', $('#user-role').value);
  try {
    const data = await api(`/admin/users?${query}`);
    if (!data.items.length) { usersBox.replaceChildren(emptyState('Niciun utilizator găsit.')); return; }
    usersBox.replaceChildren(
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('caption', { class: 'visually-hidden' }, 'Utilizatori'),
        h('thead', {}, h('tr', {}, h('th', {}, 'Email'), h('th', {}, 'Nume'), h('th', {}, 'Rol'), h('th', {}, 'Stare'), h('th', {}, h('span', { class: 'visually-hidden' }, 'Acțiuni')))),
        h('tbody', {}, data.items.map(userRow)))),
      pagination(data, (page) => { userState.page = page; loadUsers(); }));
  } catch (err) {
    const box = h('div'); showAlert(box, err.message); usersBox.replaceChildren(box);
  }
}

function userRow(u) {
  const self = u.id === me.id;
  const role = h('select', { 'aria-label': `Rolul pentru ${u.email}`, disabled: self },
    Object.entries(ROLE).map(([value, label]) => h('option', { value, selected: value === u.role }, label)));
  const active = h('input', { type: 'checkbox', checked: u.isActive, disabled: self, 'aria-label': `Cont activ: ${u.email}` });
  const save = h('button', { type: 'button', class: 'btn btn-secondary btn-small', disabled: self }, 'Salvează',
    h('span', { class: 'visually-hidden' }, ` ${u.email}`));
  save.addEventListener('click', () => busy(save, async () => {
    if (!active.checked && u.isActive && !window.confirm(`Dezactivați contul ${u.email}? Utilizatorul va fi deconectat imediat.`)) return;
    try {
      const updated = await api(`/admin/users/${u.id}`, { method: 'PUT', body: { role: role.value, isActive: active.checked } });
      Object.assign(u, updated);
      status.replaceChildren(statusBadge(u));
      toast(`Contul ${u.email} a fost actualizat.`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }));
  const status = h('span', {}, statusBadge(u));
  return h('tr', {},
    h('td', { 'data-label': 'Email' }, u.email),
    h('td', { 'data-label': 'Nume' }, u.fullName),
    h('td', { 'data-label': 'Rol' }, role),
    h('td', { 'data-label': 'Stare' }, h('label', { class: 'check' }, active, status)),
    h('td', { 'data-label': '' }, self ? h('span', { class: 'muted small' }, 'contul dvs.') : save));
}

function statusBadge(u) {
  return h('span', { class: `badge ${u.isActive ? 'badge-easy' : 'badge-off'}` }, u.isActive ? 'activ' : 'dezactivat');
}

// ---------- Materii ----------
const subjectsBox = $('#subjects-list');
const subjectForm = $('#subject-form');

subjectForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFormErrors(subjectForm);
  await busy(subjectForm.querySelector('button[type=submit]'), async () => {
    try {
      const s = await api('/subjects', { method: 'POST', body: { name: subjectForm.elements.name.value, description: subjectForm.elements.description.value } });
      toast(`Materia „${s.name}” a fost creată.`);
      subjectForm.reset();
      loadSubjects();
    } catch (err) {
      if (err.status === 409) err.details = [{ field: 'name', message: 'Există deja o materie cu acest nume' }];
      showFormErrors(subjectForm, err);
    }
  });
});

async function loadSubjects() {
  try {
    const [subjects, teachers] = await Promise.all([api('/subjects'), api('/admin/users?role=teacher')]);
    if (!subjects.length) { subjectsBox.replaceChildren(emptyState('Nu există materii.')); return; }
    subjectsBox.replaceChildren(...subjects.map((s) => subjectCard(s, teachers.items.filter((t) => t.isActive))));
  } catch (err) {
    const box = h('div'); showAlert(box, err.message); subjectsBox.replaceChildren(box);
  }
}

function subjectCard(s, teachers) {
  const list = h('span', { class: 'muted small' }, 'se încarcă…');
  const editor = h('fieldset', { hidden: true });
  const card = h('article', { class: 'card' },
    h('div', { class: 'page-head' },
      h('div', {}, h('h3', {}, s.name), h('p', { class: 'muted small' }, s.description || 'Fără descriere', ` · ${s.questionCount} întrebări`)),
      h('div', { class: 'btn-row' },
        h('button', { type: 'button', class: 'btn btn-secondary btn-small', 'aria-expanded': 'false', onclick: (e) => toggleEditor(e.currentTarget) }, 'Profesori',
          h('span', { class: 'visually-hidden' }, ` – ${s.name}`)),
        h('button', { type: 'button', class: 'btn btn-danger btn-small', onclick: () => deactivate(s) }, 'Dezactivează',
          h('span', { class: 'visually-hidden' }, ` ${s.name}`)))),
    h('p', { class: 'small' }, h('strong', {}, 'Profesori asociați: '), list),
    editor);

  let assigned = [];
  const refresh = async () => {
    assigned = (await api(`/subjects/${s.id}/teachers`)).map((t) => t.id);
    const names = teachers.filter((t) => assigned.includes(t.id)).map((t) => t.fullName);
    list.textContent = names.length ? names.join(', ') : 'niciunul';
  };
  refresh();

  function toggleEditor(button) {
    const open = editor.hidden;
    editor.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    const save = h('button', { type: 'button', class: 'btn btn-small' }, 'Salvează asocierile');
    editor.replaceChildren(
      h('legend', {}, `Profesorii materiei ${s.name}`),
      teachers.length ? teachers.map((t) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', value: t.id, checked: assigned.includes(t.id) }), `${t.fullName} (${t.email})`))
        : h('p', { class: 'muted' }, 'Nu există profesori activi. Schimbați rolul unui utilizator în „profesor” din tab-ul Utilizatori.'),
      teachers.length ? h('div', { class: 'btn-row' }, save) : '');
    save.addEventListener('click', () => busy(save, async () => {
      const ids = [...editor.querySelectorAll('input:checked')].map((i) => Number(i.value));
      try {
        await api(`/subjects/${s.id}/teachers`, { method: 'PUT', body: { teacherIds: ids } });
        await refresh();
        toast('Asocierile au fost salvate.');
        editor.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        button.focus();
      } catch (err) {
        toast(err.message, 'error');
      }
    }));
    editor.querySelector('input')?.focus();
  }
  return card;
}

async function deactivate(s) {
  if (!window.confirm(`Dezactivați materia „${s.name}”? Nu va mai apărea pentru studenți și profesori; istoricul rezultatelor se păstrează.`)) return;
  try {
    await api(`/subjects/${s.id}`, { method: 'DELETE' });
    toast(`Materia „${s.name}” a fost dezactivată.`);
    loadSubjects();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ---------- Jurnal importuri ----------
async function loadLogs() {
  const box = $('#logs-list');
  try {
    const logs = await api('/admin/import-logs');
    if (!logs.length) { box.replaceChildren(emptyState('Nu s-a făcut încă niciun import.')); return; }
    box.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
      h('caption', { class: 'visually-hidden' }, 'Jurnalul importurilor CSV'),
      h('thead', {}, h('tr', {}, ...['Data', 'Utilizator', 'Materie', 'Fișier'].map((t) => h('th', {}, t)),
        ...['Importate', 'Omise', 'Respinse'].map((t) => h('th', { class: 'num' }, t)))),
      h('tbody', {}, logs.map((l) => h('tr', {},
        h('td', { 'data-label': 'Data' }, fmtDate(l.createdAt)),
        h('td', { 'data-label': 'Utilizator' }, l.userEmail),
        h('td', { 'data-label': 'Materie' }, l.subjectName),
        h('td', { 'data-label': 'Fișier' }, l.filename),
        h('td', { 'data-label': 'Importate', class: 'num' }, String(l.imported)),
        h('td', { 'data-label': 'Omise', class: 'num' }, String(l.skipped)),
        h('td', { 'data-label': 'Respinse', class: 'num' }, String(l.rejected))))))));
  } catch (err) {
    const alert = h('div'); showAlert(alert, err.message); box.replaceChildren(alert);
  }
}

// Pornire: tab-ul din adresă (#users, #subjects, #logs) sau primul.
selectTab(tabs.find((t) => `#${t.dataset.tab}` === location.hash) || tabs[0], false);
window.addEventListener('hashchange', () => {
  const tab = tabs.find((t) => `#${t.dataset.tab}` === location.hash);
  if (tab) selectTab(tab, false);
});
