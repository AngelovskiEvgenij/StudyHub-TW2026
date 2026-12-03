// Testele rulează pe o bază de date separată (TEST_DATABASE_URL), niciodată pe cea de dezvoltare.
process.env.NODE_ENV = 'test';
process.env.BCRYPT_COST = '4'; // hash rapid în teste; în aplicație costul este 12
