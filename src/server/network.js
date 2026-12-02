import os from 'node:os';

/** Private IPv4 addresses of this machine, the ones phones on the same Wi-Fi / hotspot can reach. */
export function lanAddresses(ifaces = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(a.address)) out.push({ name, address: a.address });
    }
  }
  return out;
}
