// Antetul comun: verifică sesiunea, restricționează pagina la rolurile permise și construiește meniul.
// Verificarea de aici este doar pentru navigare; drepturile reale sunt verificate de server la fiecare cerere.
import { api, goToLogin } from './api.js';
import { h, $, ROLE } from './ui.js';

const MENUS = {
  student: [
    { href: '/progres.html', label: 'Progresul meu' },
    { href: '/test-nou.html', label: 'Test nou' },
  ],
  teacher: [
    { href: '/intrebari.html', label: 'Bancă de întrebări' },
    { href: '/import.html', label: 'Import / export CSV' },
  ],
  admin: [
    { href: '/admin.html', label: 'Administrare' },
    { href: '/intrebari.html', label: 'Bancă de întrebări' },
    { href: '/import.html', label: 'Import / export CSV' },
  ],
};

export const HOME = { student: '/progres.html', teacher: '/intrebari.html', admin: '/admin.html' };

export async function getCurrentUser() {
  try {
    return (await api('/auth/me')).user;
  } catch {
    return null;
  }
}

/**
 * Inițializează o pagină protejată.
 * @param {string[]} roles rolurile care au acces la pagină
 * @returns utilizatorul curent
 */
export async function initPage(roles) {
  const user = await getCurrentUser();
  if (!user) { goToLogin(); return new Promise(() => {}); }
  if (roles && !roles.includes(user.role)) { location.replace(HOME[user.role]); return new Promise(() => {}); }
  renderHeader(user);
  return user;
}

function renderHeader(user) {
  const header = $('#site-header');
  const current = location.pathname;
  const nav = h('nav', { class: 'main-nav', id: 'main-nav', 'aria-label': 'Meniu principal' },
    h('ul', {}, [...MENUS[user.role], { href: '/cont.html', label: 'Contul meu' }].map((item) =>
      h('li', {}, h('a', { href: item.href, 'aria-current': current === item.href ? 'page' : null }, item.label)))),
    h('div', { class: 'user-box' },
      h('span', {}, `${user.fullName} · ${ROLE[user.role]}`),
      h('button', { type: 'button', class: 'btn btn-secondary btn-small', id: 'logout', onclick: logout }, 'Ieșire')));

  const toggle = h('button', {
    type: 'button', class: 'btn btn-secondary btn-small menu-toggle',
    'aria-expanded': 'false', 'aria-controls': 'main-nav',
    onclick: () => {
      const open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    },
  }, 'Meniu');

  header.replaceChildren(h('div', { class: 'header-inner' },
    h('a', { class: 'brand', href: HOME[user.role] }, 'StudyHub'), toggle, nav));
}

async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); } finally { location.href = '/login.html'; }
}
