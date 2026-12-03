// Funcții comune de interfață. Tot textul primit de la server se inserează cu textContent
// (niciodată cu innerHTML), ca un text de întrebare de tipul <script> să fie afișat, nu executat.

/** Creează un element: h('a', { href: '/x', class: 'btn' }, 'Text', copil2) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export const $ = (selector, root = document) => root.querySelector(selector);

export function params() {
  return new URLSearchParams(location.search);
}

const DATE_FMT = new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const SHORT_FMT = new Intl.DateTimeFormat('ro-RO', { day: '2-digit', month: 'short' });

// Serverul trimite date în UTC (ISO 8601); afișarea se face în ora locală a utilizatorului.
export const fmtDate = (iso) => (iso ? DATE_FMT.format(new Date(iso)) : '–');
export const fmtShortDate = (iso) => (iso ? SHORT_FMT.format(new Date(iso)) : '–');

export const DIFFICULTY = { easy: 'ușor', medium: 'mediu', hard: 'greu' };
export const ROLE = { student: 'student', teacher: 'profesor', admin: 'administrator' };

export function difficultyBadge(d) {
  return h('span', { class: `badge badge-${d}` }, DIFFICULTY[d] || d);
}

/** Mesaj scurt, anunțat și de cititoarele de ecran (regiune aria-live). */
export function toast(message, type = 'info') {
  let region = $('#toast-region');
  if (!region) {
    region = h('div', { id: 'toast-region', class: 'toast-region', role: 'status', 'aria-live': 'polite' });
    document.body.append(region);
  }
  const item = h('div', { class: `toast ${type}` }, message);
  region.append(item);
  setTimeout(() => item.remove(), 4500);
}

/** Afișează o eroare într-un container .alert (role="alert"). */
export function showAlert(container, message, type = 'error', items = []) {
  container.className = `alert alert-${type}`;
  container.replaceChildren(message, items.length ? h('ul', {}, items.map((i) => h('li', {}, i))) : '');
  if (type === 'error') container.setAttribute('role', 'alert');
}

export function clearAlert(container) {
  container.replaceChildren();
  container.className = 'alert';
}

/**
 * Afișează erorile de validare de la server lângă câmpurile formularului.
 * details[].field = atributul name al câmpului. Erorile fără câmp corespunzător apar în rezumat.
 */
export function showFormErrors(form, error, summary) {
  clearFormErrors(form);
  const unmatched = [];
  let first = null;
  for (const d of error.details || []) {
    const input = d.field && form.querySelector(`[name="${CSS.escape(d.field)}"]`);
    if (!input) { unmatched.push(d.message); continue; }
    const id = `${input.id || input.name}-error`;
    const existing = form.querySelector(`#${CSS.escape(id)}`);
    if (existing) { existing.textContent += ` ${d.message}`; continue; }
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    (input.closest('.field') || input.parentElement).append(h('span', { id, class: 'field-error' }, d.message));
    first = first || input;
  }
  if (summary) showAlert(summary, error.message, 'error', unmatched);
  if (first) first.focus();
  else if (summary) summary.focus();
}

export function clearFormErrors(form) {
  form.querySelectorAll('.field-error').forEach((e) => e.remove());
  form.querySelectorAll('[aria-invalid]').forEach((input) => {
    input.removeAttribute('aria-invalid');
    const rest = (input.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && !id.endsWith('-error'));
    if (rest.length) input.setAttribute('aria-describedby', rest.join(' '));
    else input.removeAttribute('aria-describedby');
  });
}

/** Dezactivează butonul cât timp rulează acțiunea; previne trimiterile duble. */
export async function busy(button, fn) {
  if (!button) return fn();
  const label = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    return await fn();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = label;
  }
}

export function emptyState(text, action) {
  return h('div', { class: 'empty' }, h('p', {}, text), action || '');
}

/** Paginare simplă: « Anterior  Pagina x / y  Următor » */
export function pagination({ page, pageSize, total }, onChange) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return h('p', { class: 'muted small pagination' }, `${total} rezultate`);
  return h('nav', { class: 'pagination', 'aria-label': 'Paginare' },
    h('span', { class: 'muted small' }, `${total} rezultate · pagina ${page} din ${pages}`),
    h('button', { class: 'btn btn-secondary btn-small', type: 'button', disabled: page <= 1, onclick: () => onChange(page - 1) }, '‹ Anterior'),
    h('button', { class: 'btn btn-secondary btn-small', type: 'button', disabled: page >= pages, onclick: () => onChange(page + 1) }, 'Următor ›'));
}

// Mesaj care supraviețuiește unei redirecționări (ex. „Întrebare salvată” după revenirea în listă).
export function setFlash(message) {
  try { sessionStorage.setItem('studyhub.flash', message); } catch { /* stocare indisponibilă */ }
}

export function showFlash() {
  let message = null;
  try {
    message = sessionStorage.getItem('studyhub.flash');
    sessionStorage.removeItem('studyhub.flash');
  } catch { /* stocare indisponibilă */ }
  if (message) toast(message);
}

/** Opțiuni pentru un <select>: items = [{ value, label }] */
export function fillSelect(select, items, selected) {
  select.replaceChildren(...items.map((i) => h('option', { value: i.value, selected: String(i.value) === String(selected) }, i.label)));
}
