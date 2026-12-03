const path = require('path');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const config = require('./config');
const { pool } = require('./db/pool');
const { requireAuth } = require('./middleware/auth');
const sameOrigin = require('./middleware/sameOrigin');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
if (config.env === 'production') app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"], // toate scripturile, inclusiv Chart.js, sunt servite local
      styleSrc: ["'self'"],
      formAction: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      // Doar în producție (cu HTTPS). Local, Safari ar cere CSS-ul și JS-ul prin https://localhost și pagina nu s-ar încărca.
      upgradeInsecureRequests: config.env === 'production' ? [] : null,
    },
  },
  hsts: config.env === 'production', // HSTS are sens doar când aplicația rulează pe HTTPS
}));
app.use(express.json({ limit: '100kb' }));

app.use(session({
  name: 'studyhub.sid',
  store: new PgSession({ pool, tableName: 'session', pruneSessionInterval: config.env === 'test' ? false : 60 * 15 }),
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.env === 'production',
    maxAge: 2 * 60 * 60 * 1000, // 2 ore de inactivitate
  },
}));

app.use('/api', sameOrigin);
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', require('./routes/auth'));

// Toate rutele de mai jos cer autentificare.
app.use('/api', requireAuth);
app.use('/api/subjects', require('./routes/subjects'));
app.use('/api/chapters', require('./routes/chapters'));
app.use('/api/questions', require('./routes/questions'));
const { tests, attempts } = require('./routes/tests');
app.use('/api/tests', tests);
app.use('/api/attempts', attempts);
app.use('/api/me', require('./routes/me'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', notFound);

// Chart.js este servit local din node_modules (fără CDN: aplicația funcționează și offline).
const chartJsFile = path.join(path.dirname(require.resolve('chart.js')), 'chart.umd.js');
app.get('/vendor/chart.umd.js', (req, res) => res.sendFile(chartJsFile, { maxAge: '7d' }));

// Frontend-ul (pagini statice) este servit din public/.
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html')));

app.use(errorHandler);

module.exports = app;
