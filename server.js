const express = require('express');
const path = require('path');
const chatbot = require('./chatbot');

require('dotenv').config();

const app = express();
const publicDir = path.join(__dirname, 'public');

app.use(express.static(publicDir));

app.get('/', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.post('/api/chatbot/completions', express.json({ limit: '64kb' }), chatbot);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', mode: 'local', timestamp: new Date().toISOString() });
});

module.exports = app;

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log('Note Tasks listening on port ' + port);
  });
}
