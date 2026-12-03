// Configurație pentru testele de interfață (browser real prin Playwright). Rulare: npm run test:e2e
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/e2e'],
  setupFiles: ['<rootDir>/tests/setupEnv.js'],
  testTimeout: 30000,
};
