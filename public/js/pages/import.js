// UC-04 – Import CSV cu raport de erori pe rânduri și export CSV.
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { h, $, params, fillSelect, showFormErrors, clearFormErrors, clearAlert, busy, emptyState, toast } from '../ui.js';

await initPage(['teacher', 'admin']);

const MAX_BYTES = 2 * 1024 * 1024;
const TEMPLATE = 'chapter,text,difficulty,option_1,option_2,option_3,option_4,correct,explanation\n'
  + '"SQL – JOIN-uri","Ce returnează un INNER JOIN?",medium,"Toate rândurile","Doar rândurile cu potrivire","Doar tabelul stâng","Produsul cartezian",2,"Păstrează doar potrivirile."\n';

const subject = $('#subject');
const form = $('#import-form');
const summary = $('#form-alert');
const report = $('#report');
const exportLink = $('#export-link');

const subjects = (await api('/subjects')).filter((s) => s.canManage);
if (!subjects.length) {
  $('#csv-page').replaceChildren(h('div', { class: 'card' }, emptyState('Nu sunteți asociat încă niciunei materii.')));
} else {
  fillSelect(subject, subjects.map((s) => ({ value: s.id, label: s.name })), params().get('subject'));
  subject.addEventListener('change', updateLinks);
  updateLinks();
}

function updateLinks() {
  window.history.replaceState(null, '', `?subject=${subject.value}`);
  exportLink.href = `/api/subjects/${subject.value}/questions/export`;
  $('#bank-link').href = `/intrebari.html?subject=${subject.value}`;
  report.replaceChildren();
}

// Model de fișier generat în browser (Blob), cu BOM ca Excel să afișeze corect diacriticele.
$('#template-link').href = URL.createObjectURL(new Blob(['﻿', TEMPLATE], { type: 'text/csv;charset=utf-8' }));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFormErrors(form);
  clearAlert(summary);
  report.replaceChildren();

  const file = form.elements.file.files[0];
  const problem = !file ? 'Selectați un fișier CSV'
    : !/\.csv$/i.test(file.name) ? 'Sunt acceptate doar fișiere .csv'
      : file.size > MAX_BYTES ? 'Fișierul depășește 2 MB' : null;
  if (problem) return showFormErrors(form, { message: 'Fișierul nu poate fi importat.', details: [{ field: 'file', message: problem }] }, summary);

  const data = new FormData();
  data.append('file', file);
  await busy(form.querySelector('button[type=submit]'), async () => {
    try {
      const result = await api(`/subjects/${subject.value}/questions/import`, { method: 'POST', form: data });
      renderReport(result);
      form.reset();
    } catch (err) {
      showFormErrors(form, err, summary);
    }
  });
});

function renderReport(r) {
  const type = r.rejected ? 'warn' : 'ok';
  const heading = h('h2', { tabindex: '-1' }, 'Raport import');
  report.replaceChildren(h('section', { class: 'card', 'aria-labelledby': 'report-title' },
    heading,
    h('div', { class: `alert alert-${type}`, role: 'status' },
      h('strong', {}, `${r.imported} importate · ${r.skipped} omise (duplicat) · ${r.rejected} respinse`),
      r.createdChapters.length ? h('p', { class: 'small' }, `Capitole noi create: ${r.createdChapters.join(', ')}`) : ''),
    r.errors.length ? rowsTable('Rânduri respinse', r.errors) : '',
    r.skippedRows.length ? h('details', {}, h('summary', {}, `Rânduri omise (${r.skippedRows.length})`), rowsTable('Rânduri omise', r.skippedRows)) : '',
    h('div', { class: 'btn-row' }, h('a', { class: 'btn btn-secondary', href: `/intrebari.html?subject=${subject.value}` }, 'Vezi banca de întrebări'))));
  heading.id = 'report-title';
  heading.focus();
  if (r.imported) toast(`${r.imported} întrebări importate.`);
}

function rowsTable(caption, rows) {
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
    h('caption', { class: 'visually-hidden' }, caption),
    h('thead', {}, h('tr', {}, h('th', { class: 'num' }, 'Rând'), h('th', {}, 'Motiv'))),
    h('tbody', {}, rows.map((e) => h('tr', {},
      h('td', { 'data-label': 'Rând', class: 'num' }, String(e.row)),
      h('td', { 'data-label': 'Motiv' }, e.reason))))));
}
