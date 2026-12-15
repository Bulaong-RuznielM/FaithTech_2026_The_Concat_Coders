// Vercel serverless entrypoint (used when the project's Root Directory is
// church-admin/). The Express app seeds the demo workspace lazily on the
// first request of a cold start; the SQLite file lives in /tmp there.
const app = require('../server/app');

module.exports = app;
