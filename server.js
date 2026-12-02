#!/usr/bin/env node
import qr from 'qrcode-generator';
import { createServer } from './src/server/index.js';
import { lanAddresses } from './src/server/network.js';

const s = createServer();
const port = await s.listen();
const scheme = s.config.tlsKey ? 'https' : 'http';
const lan = lanAddresses();

console.log(`\nPartyTable is running.\n`);
console.log(`  this computer   ${scheme}://localhost:${port}`);
for (const { name, address } of lan) console.log(`  phones (${name.padEnd(6)}) ${scheme}://${address}:${port}`);
if (lan[0]) {
  // A QR in the terminal: at a venue you start the server, show this, and everyone is in.
  const code = qr(0, 'L'); code.addData(`${scheme}://${lan[0].address}:${port}`); code.make();
  console.log('\n' + code.createASCII(1, 2));
} else {
  console.log('\n  No local network found. Connect this machine to Wi-Fi or enable a phone hotspot, then restart.');
}
console.log('  Health: /healthz   Stats: /stats\n');

let stopping = false;
const stop = async (sig) => {
  if (stopping) return; stopping = true;
  console.log(`\n${sig}: shutting down...`);
  const t = setTimeout(() => process.exit(1), 5000); t.unref();
  await s.close(); process.exit(0);
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
// An exception nobody caught means state we can't trust: log it and let the supervisor (Docker/Fly/systemd) restart us.
process.on('uncaughtException', (e) => { console.error(JSON.stringify({ level: 'fatal', msg: 'uncaughtException', err: String(e.stack) })); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error(JSON.stringify({ level: 'fatal', msg: 'unhandledRejection', err: String(e?.stack || e) })); process.exit(1); });
