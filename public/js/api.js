// Modul unic pentru comunicarea cu backend-ul: toate paginile apelează API-ul prin api().

export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.error) || `Eroare ${status}`);
    this.status = status;
    this.details = (body && body.details) || [];
  }
}

// Acceptă doar căi relative din aplicație (protecție împotriva redirecționărilor către alte site-uri).
export function safeNext(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : null;
}

export function goToLogin() {
  const next = encodeURIComponent(location.pathname + location.search);
  location.href = `/login.html?next=${next}`;
}

/**
 * Trimite o cerere către /api.
 * @param {string} path  ex. '/subjects'
 * @param {{method?: string, body?: object, form?: FormData}} options
 * @returns datele JSON (sau text pentru CSV); null pentru 204
 * @throws ApiError cu status, mesaj și details[] (erorile pe câmp de la server)
 */
export async function api(path, { method = 'GET', body, form } = {}) {
  const options = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (form) options.body = form;
  else if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`/api${path}`, options);
  } catch {
    throw new ApiError(0, { error: 'Serverul nu poate fi contactat. Verificați conexiunea și încercați din nou.' });
  }
  if (res.status === 204) return null;

  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : await res.text();

  if (!res.ok) {
    // Sesiune expirată: trimitem utilizatorul la autentificare, apoi înapoi pe pagina curentă.
    if (res.status === 401 && !path.startsWith('/auth/')) goToLogin();
    throw new ApiError(res.status, isJson ? data : { error: `Eroare ${res.status}` });
  }
  return data;
}
