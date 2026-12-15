/*
 * Print the effective configuration (secrets redacted) and, in production
 * mode, verify the production invariants. Exit 1 when production problems
 * exist — the same checks app.js enforces before listening.
 * Usage: npm run check:config
 */
const config = require('../server/config');

const problems = config.production ? config.productionProblems() : [];
// eslint-disable-next-line no-console
console.log(JSON.stringify({
  appEnv: config.appEnv,
  production: config.production,
  demoMode: config.demoMode,
  churchName: config.churchName,
  host: config.host,
  port: config.port,
  dbFile: config.dbFile,
  onVercel: config.onVercel,
  sessionSecret: config.sessionSecret ? `[set, ${config.sessionSecret.length} chars]` : '[not set]',
  productionProblems: problems
}, null, 2));
process.exit(problems.length ? 1 : 0);
