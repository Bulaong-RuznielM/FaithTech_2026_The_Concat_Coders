// Vercel serverless entrypoint for the repo-root project. All traffic is
// rewritten here (see vercel.json); the app itself lives in church-admin/.
module.exports = require('../church-admin/server/app');
