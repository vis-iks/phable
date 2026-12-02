const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

/** Tiny structured logger: one JSON object per line, easy to grep and to ship to any log service. */
export function createLogger(level = 'info', out = (s) => process.stdout.write(s + '\n')) {
  const min = LEVELS[level] ?? LEVELS.info;
  const log = (lvl, msg, extra) => {
    if (LEVELS[lvl] < min) return;
    const e = extra instanceof Error ? { err: e2o(extra) } : extra;
    out(JSON.stringify({ t: new Date().toISOString(), level: lvl, msg, ...e }));
  };
  return { debug: (m, x) => log('debug', m, x), info: (m, x) => log('info', m, x), warn: (m, x) => log('warn', m, x), error: (m, x) => log('error', m, x) };
}
const e2o = (e) => ({ name: e.name, message: e.message, stack: e.stack?.split('\n').slice(0, 6).join('\n') });
