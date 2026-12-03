import { api, safeNext } from '../api.js';
import { $, params, showFormErrors, clearFormErrors, clearAlert, busy } from '../ui.js';
import { getCurrentUser, HOME } from '../layout.js';

const next = safeNext(params().get('next'));
const goHome = (user) => location.replace(next || HOME[user.role]);

const existing = await getCurrentUser();
if (existing) goHome(existing);

const loginForm = $('#login-form');
const registerForm = $('#register-form');
const loginPanel = $('#login-panel');
const registerPanel = $('#register-panel');

function show(panel) {
  const isLogin = panel === 'login';
  loginPanel.hidden = !isLogin;
  registerPanel.hidden = isLogin;
  $(isLogin ? '#login-email' : '#reg-name').focus();
}
$('#show-register').addEventListener('click', () => show('register'));
$('#show-login').addEventListener('click', () => show('login'));

// Validare în browser pentru mesaje rapide; serverul validează oricum aceleași reguli.
function clientErrors(form, rules) {
  const details = [];
  for (const [name, check] of Object.entries(rules)) {
    const message = check(form.elements[name].value.trim());
    if (message) details.push({ field: name, message });
  }
  return details.length ? { message: 'Verificați câmpurile marcate.', details } : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emailRule = (v) => (!v ? 'Emailul este obligatoriu' : !EMAIL.test(v) ? 'Emailul nu are un format valid' : null);

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const summary = $('#login-alert');
  clearFormErrors(loginForm);
  clearAlert(summary);
  const invalid = clientErrors(loginForm, { email: emailRule, password: (v) => (!v ? 'Parola este obligatorie' : null) });
  if (invalid) return showFormErrors(loginForm, invalid, summary);

  await busy(loginForm.querySelector('button[type=submit]'), async () => {
    try {
      const { user } = await api('/auth/login', {
        method: 'POST',
        body: { email: loginForm.elements.email.value.trim(), password: loginForm.elements.password.value },
      });
      goHome(user);
    } catch (err) {
      showFormErrors(loginForm, err, summary);
    }
  });
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const summary = $('#register-alert');
  clearFormErrors(registerForm);
  clearAlert(summary);
  const invalid = clientErrors(registerForm, {
    fullName: (v) => (v.length < 2 ? 'Numele trebuie să aibă cel puțin 2 caractere' : null),
    email: emailRule,
    password: (v) => (v.length < 8 ? 'Parola trebuie să aibă cel puțin 8 caractere'
      : !(/[A-Za-z]/.test(v) && /\d/.test(v)) ? 'Parola trebuie să conțină cel puțin o literă și o cifră' : null),
  });
  if (invalid) return showFormErrors(registerForm, invalid, summary);

  await busy(registerForm.querySelector('button[type=submit]'), async () => {
    try {
      const { user } = await api('/auth/register', {
        method: 'POST',
        body: {
          fullName: registerForm.elements.fullName.value.trim(),
          email: registerForm.elements.email.value.trim(),
          password: registerForm.elements.password.value,
        },
      });
      goHome(user);
    } catch (err) {
      showFormErrors(registerForm, err, summary);
    }
  });
});
