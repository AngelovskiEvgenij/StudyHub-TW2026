// Contul meu: date de cont și schimbarea parolei.
import { api } from '../api.js';
import { initPage } from '../layout.js';
import { $, ROLE, showFormErrors, clearFormErrors, clearAlert, showAlert, busy } from '../ui.js';

const user = await initPage();
$('#account-name').textContent = user.fullName;
$('#account-email').textContent = user.email;
$('#account-role').textContent = ROLE[user.role];

const form = $('#password-form');
const summary = $('#form-alert');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFormErrors(form);
  clearAlert(summary);
  const { currentPassword, newPassword, confirmPassword } = form.elements;
  if (newPassword.value !== confirmPassword.value) {
    return showFormErrors(form, { message: 'Verificați câmpurile marcate.', details: [{ field: 'confirmPassword', message: 'Parolele nu coincid' }] }, summary);
  }
  await busy(form.querySelector('button[type=submit]'), async () => {
    try {
      await api('/auth/password', { method: 'PUT', body: { currentPassword: currentPassword.value, newPassword: newPassword.value } });
      form.reset();
      showAlert(summary, 'Parola a fost schimbată.', 'ok');
    } catch (err) {
      showFormErrors(form, err, summary);
    }
  });
});
