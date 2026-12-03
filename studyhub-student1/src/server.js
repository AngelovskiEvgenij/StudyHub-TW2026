const app = require('./app');
const config = require('./config');

app.listen(config.port, () => {
  console.log(`StudyHub rulează pe http://localhost:${config.port}`);
});
