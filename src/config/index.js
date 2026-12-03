require('dotenv').config({ quiet: true });

const env = process.env.NODE_ENV || 'development';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Variabila de mediu ${name} lipsește (vezi .env.example)`);
  return value;
}

module.exports = {
  env,
  port: Number(process.env.PORT) || 3000,
  databaseUrl: env === 'test' ? required('TEST_DATABASE_URL') : required('DATABASE_URL'),
  sessionSecret: required('SESSION_SECRET'),
  bcryptCost: Number(process.env.BCRYPT_COST) || 12,
  allowedOrigin: process.env.ALLOWED_ORIGIN || null,
  csvMaxBytes: 2 * 1024 * 1024,
};
