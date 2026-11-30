/*
 * Starts the app on the local network and prints the URLs to share.
 * Usage: npm run host
 */
const os = require('node:os');
const net = require('node:net');
const app = require('../server/app');
const config = require('../server/config');

function lanAddresses() {
  const out = [];
  const interfaces = os.networkInterfaces();
  Object.entries(interfaces).forEach(([name, list]) => {
    (list || []).forEach((entry) => {
      if (entry.family !== 'IPv4' || entry.internal) return;
      if (/vethernet|virtualbox|vmware|hyper-v|loopback|wsl|bluetooth/i.test(name)) return;
      out.push({ name, address: entry.address });
    });
  });
  return out;
}

function checkPort(port, host) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => tester.close(() => resolve(true)));
    tester.listen(port, host);
  });
}

(async () => {
  const free = await checkPort(config.port, config.host);
  if (!free) {
    console.error(`Port ${config.port} is already in use. Stop the other process or set PORT to something else.`);
    process.exit(1);
  }

  app.ensureDemoData();
  app.ensureSeries();

  app.listen(config.port, config.host, () => {
    const addresses = lanAddresses();
    console.log('');
    console.log(`Bayanihan Church Admin is listening on ${config.host}:${config.port}`);
    console.log('');
    console.log(`  This laptop     http://localhost:${config.port}`);
    addresses.forEach((entry) => {
      console.log(`  ${entry.name.padEnd(14)} http://${entry.address}:${config.port}`);
    });
    if (!addresses.length) {
      console.log('  No LAN IPv4 address found. Connect to WiFi and run this again.');
    }
    console.log('');
    console.log(`  Demo login      ${config.demoEmail} / ${config.demoPassword}`);
    console.log('');
    console.log('Share the WiFi address with the judges. Both devices must be on the same network.');
    console.log('If the page does not load, allow Node on Private networks (Windows firewall) or run:');
    console.log(`  New-NetFirewallRule -DisplayName "Church Admin ${config.port}" -Direction Inbound -Protocol TCP -LocalPort ${config.port} -Action Allow -Profile Private`);
    console.log('');
  });
})();
