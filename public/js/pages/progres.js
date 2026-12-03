// UC-03 – Progresul studentului: evoluția scorurilor (Chart.js), reușita pe capitole, istoric.
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { h, $, params, fmtDate, fmtShortDate, fillSelect, emptyState, showAlert, showFlash } from '../ui.js';

await initPage(['student']);
showFlash();

const select = $('#subject');
const content = $('#progress-content');
let chart = null;

const [subjects, history] = await Promise.all([api('/subjects'), api('/me/attempts')]);

if (!subjects.length) {
  content.replaceChildren(emptyState('Nu există încă materii disponibile.'));
} else {
  // Implicit: materia din URL, altfel cea la care studentul a lucrat ultima dată.
  const fromUrl = params().get('subject');
  const initial = subjects.some((s) => String(s.id) === fromUrl) ? fromUrl
    : (history[0] && subjects.some((s) => s.id === history[0].subjectId) ? history[0].subjectId : subjects[0].id);
  fillSelect(select, subjects.map((s) => ({ value: s.id, label: s.name })), initial);
  select.addEventListener('change', () => load(select.value));
  await load(initial);
}

async function load(subjectId) {
  window.history.replaceState(null, '', `?subject=${subjectId}`);
  try {
    const [progress, attempts] = await Promise.all([
      api(`/me/progress?subject=${subjectId}`),
      api(`/me/attempts?subject=${subjectId}`),
    ]);
    render(subjectId, progress, attempts);
  } catch (err) {
    const box = h('div');
    showAlert(box, err.message);
    content.replaceChildren(box, h('button', { class: 'btn btn-secondary', type: 'button', onclick: () => load(subjectId) }, 'Reîncarcă'));
  }
}

function render(subjectId, progress, attempts) {
  if (chart) { chart.destroy(); chart = null; }
  if (!attempts.length) {
    content.replaceChildren(h('div', { class: 'card' }, emptyState('Nu ai încă teste rezolvate la această materie.',
      h('a', { class: 'btn', href: `/test-nou.html?subject=${subjectId}` }, 'Începe un test'))));
    return;
  }

  const percents = progress.timeline.map((t) => t.percent);
  const average = Math.round(percents.reduce((a, b) => a + b, 0) / percents.length);
  const weak = progress.chapters.filter((c) => c.weak);

  const stats = h('div', { class: 'stats' },
    stat(attempts.length, 'teste rezolvate'),
    stat(`${average}%`, 'scor mediu'),
    stat(`${percents.at(-1)}%`, 'ultimul scor'),
    stat(weak.length, weak.length === 1 ? 'capitol de recapitulat' : 'capitole de recapitulat'));

  const canvas = h('canvas', { id: 'score-chart', role: 'img',
    'aria-label': `Evoluția scorurilor: ${progress.timeline.map((t) => `${fmtShortDate(t.finishedAt)} ${t.percent}%`).join(', ')}` });

  const chartCard = h('section', { class: 'card', 'aria-labelledby': 'chart-title' },
    h('h2', { id: 'chart-title' }, 'Evoluția scorurilor'),
    h('div', { class: 'chart-box' }, canvas),
    h('details', {}, h('summary', { class: 'small' }, 'Datele graficului (tabel)'),
      h('table', { class: 'table small' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', { class: 'num' }, 'Scor'))),
        h('tbody', {}, progress.timeline.map((t) => h('tr', {}, h('td', {}, fmtDate(t.finishedAt)), h('td', { class: 'num' }, `${t.percent}%`)))))));

  const chapterCard = h('section', { class: 'card', 'aria-labelledby': 'chapters-title' },
    h('h2', { id: 'chapters-title' }, 'Reușită pe capitole'),
    h('ul', { class: 'chapter-list' }, progress.chapters.map((c) =>
      h('li', { class: `chapter-row${c.weak ? ' weak' : ''}` },
        h('div', { class: 'top' },
          h('span', {}, c.chapterName),
          h('strong', {}, `${c.percent}%`, c.weak ? ' · de recapitulat' : '')),
        h('div', { class: 'meter', role: 'presentation' }, bar(c.percent)),
        h('span', { class: 'muted small' }, `${c.correct} din ${c.answered} răspunsuri corecte`)))),
    h('p', { class: 'muted small' }, `Capitolele sub ${progress.weakThreshold}% sunt marcate „de recapitulat”.`),
    weak.length ? h('a', { class: 'btn btn-small', href: `/test-nou.html?subject=${subjectId}&chapters=${weak.map((c) => c.chapterId).join(',')}` },
      'Exersează capitolele slabe') : '');

  const historyCard = h('section', { class: 'card', 'aria-labelledby': 'history-title' },
    h('h2', { id: 'history-title' }, 'Istoric teste'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', {}, 'Test'), h('th', { class: 'num' }, 'Scor'), h('th', {}, h('span', { class: 'visually-hidden' }, 'Acțiuni')))),
      h('tbody', {}, attempts.map((a) => h('tr', {},
        h('td', { 'data-label': 'Data' }, fmtDate(a.finishedAt)),
        h('td', { 'data-label': 'Test' }, a.title),
        h('td', { 'data-label': 'Scor', class: 'num' }, h('span', {}, h('strong', {}, `${a.percent}%`), ` (${a.correct}/${a.total})`)),
        h('td', { 'data-label': '' }, h('a', { href: `/test.html?id=${a.id}` }, 'Detalii', h('span', { class: 'visually-hidden' }, ` pentru testul din ${fmtDate(a.finishedAt)}`)))))))));

  content.replaceChildren(stats, h('div', { class: 'grid grid-2' }, chartCard, chapterCard), historyCard);
  drawChart(canvas, progress.timeline);
}

function stat(value, label) {
  return h('div', { class: 'stat' }, h('span', { class: 'value' }, String(value)), h('p', { class: 'label' }, label));
}

function bar(percent) {
  const span = h('span');
  span.style.width = `${percent}%`; // stil setat din JS: permis de politica CSP (fără atribute style inline)
  return span;
}

function drawChart(canvas, timeline) {
  if (!window.Chart) return; // dacă Chart.js nu s-a încărcat, tabelul de date rămâne disponibil
  chart = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: timeline.map((t) => fmtShortDate(t.finishedAt)),
      datasets: [{
        label: 'Scor (%)',
        data: timeline.map((t) => t.percent),
        borderColor: '#2b5fb3',
        backgroundColor: 'rgba(43, 95, 179, .12)',
        fill: true,
        tension: .25,
        pointRadius: 5,
        pointHoverRadius: 7,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { min: 0, max: 100, ticks: { stepSize: 20, callback: (v) => `${v}%` } },
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => ` Scor: ${ctx.parsed.y}%` } },
      },
    },
  });
}
