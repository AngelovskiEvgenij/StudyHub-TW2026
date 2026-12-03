const HttpError = require('./httpError');

// Validator minimal, fără dependențe: adună toate erorile și aruncă 400 cu detalii pe câmp.
class Validator {
  constructor(source) {
    this.source = source || {};
    this.errors = [];
    this.values = {};
  }

  add(field, message) {
    this.errors.push({ field, message });
  }

  string(field, { min = 1, max = 255, optional = false, label = field } = {}) {
    const raw = this.source[field];
    if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
      if (!optional) this.add(field, `${label} este obligatoriu`);
      else this.values[field] = null;
      return this;
    }
    if (typeof raw !== 'string') {
      this.add(field, `${label} trebuie să fie text`);
      return this;
    }
    const value = raw.trim();
    if (value.length < min) this.add(field, `${label} trebuie să aibă cel puțin ${min} caractere`);
    else if (value.length > max) this.add(field, `${label} poate avea cel mult ${max} caractere`);
    else this.values[field] = value;
    return this;
  }

  email(field) {
    this.string(field, { max: 254, label: 'Emailul' });
    const v = this.values[field];
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      delete this.values[field];
      this.add(field, 'Emailul nu are un format valid');
    } else if (v) this.values[field] = v.toLowerCase();
    return this;
  }

  int(field, { min = 1, max = 2147483647, optional = false, label = field } = {}) {
    const raw = this.source[field];
    if (raw === undefined || raw === null || raw === '') {
      if (!optional) this.add(field, `${label} este obligatoriu`);
      else this.values[field] = null;
      return this;
    }
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) this.add(field, `${label} trebuie să fie un număr întreg între ${min} și ${max}`);
    else this.values[field] = n;
    return this;
  }

  oneOf(field, allowed, { optional = false, label = field } = {}) {
    const raw = this.source[field];
    if (raw === undefined || raw === null || raw === '') {
      if (!optional) this.add(field, `${label} este obligatoriu`);
      else this.values[field] = null;
      return this;
    }
    if (!allowed.includes(raw)) this.add(field, `${label} trebuie să fie una dintre: ${allowed.join(', ')}`);
    else this.values[field] = raw;
    return this;
  }

  intArray(field, { optional = false, maxItems = 100, label = field } = {}) {
    const raw = this.source[field];
    if (raw === undefined || raw === null) {
      if (!optional) this.add(field, `${label} este obligatoriu`);
      else this.values[field] = [];
      return this;
    }
    if (!Array.isArray(raw) || raw.length > maxItems || !raw.every((x) => Number.isInteger(x) && x > 0)) {
      this.add(field, `${label} trebuie să fie o listă de cel mult ${maxItems} ID-uri valide`);
    } else this.values[field] = [...new Set(raw)];
    return this;
  }

  done() {
    if (this.errors.length) throw new HttpError(400, 'Date invalide', this.errors);
    return this.values;
  }
}

const validate = (source) => new Validator(source);

// Parametru de rută numeric (ex. :id); un ID invalid înseamnă resursă inexistentă.
function idParam(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw new HttpError(404, 'Resursa nu există');
  return n;
}

module.exports = { validate, idParam };
