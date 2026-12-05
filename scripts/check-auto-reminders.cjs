// Exercises the actual scheduler and dispatch queue with a fake clock and no network.
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const vm = require('node:vm');
const path = require('node:path');

(async () => {
  const bundled = await build({
    stdin: {
      contents:
        "export * from './src/utils/reminderScheduler'; export * from './src/services/reminderQueue'; export * from './src/utils/reminderDispatch';",
      resolveDir: path.resolve(__dirname, '..'),
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    plugins: [
      {
        name: 'offline-transport',
        setup(builder) {
          builder.onResolve({ filter: /^\.\/(whatsappAutomate|sentRemindersRemote)$/ }, (args) => ({
            path: args.path,
            namespace: 'offline',
          }));
          builder.onLoad({ filter: /.*/, namespace: 'offline' }, (args) => ({
            contents: args.path.includes('whatsappAutomate')
              ? 'export const sendAutomatedWhatsApp = (...args) => fakeSend(...args);'
              : 'export const claimReminderDispatch = async () => true; export const finishReminderDispatch = async () => {}; export const cancelReminderDispatch = async () => {};',
          }));
        },
      },
    ],
  });
  let now = 1000000,
    nextId = 0;
  const timers = new Map(),
    storage = new Map(),
    sends = [];
  const fakeMath = Object.create(Math);
  fakeMath.random = () => 0.5;
  const context = vm.createContext({
    module: { exports: {} },
    exports: {},
    require,
    console,
    Date: class extends Date {
      static now() {
        return now;
      }
    },
    Math: fakeMath,
    crypto: require('node:crypto').webcrypto,
    setTimeout: (fn, delay) => {
      const id = ++nextId;
      timers.set(id, { at: now + delay, fn });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
    },
    fakeSend: async () => {
      sends.push(now);
      return { success: true, status: 'success' };
    },
  });
  vm.runInContext(bundled.outputFiles[0].text, context);
  const api = context.module.exports;
  async function flush() {
    for (let i = 0; i < 30; i++) await Promise.resolve();
  }
  async function advance(ms) {
    const end = now + ms;
    await flush();
    while (true) {
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].fn();
      await flush();
    }
    now = end;
    await flush();
  }
  const item = (number) => ({
    record: {
      id: `testing-sample-${number}`,
      vehicleNumber: `GJ03TEST${number}`,
      clientName: 'Offline fixture',
      phoneNumber: '9824566262',
      insurance: {},
    },
    type: 'insurance',
    expiryDate: '2026-10-20',
    daysUntilExpiry: 2,
  });
  const history = [];
  const settings = { messageTemplates: { insurance: '[Client Name] [Expiry Date]', signature: '' } };
  const options = (number) => ({
    candidate: item(number),
    settings,
    history: () => history,
    save: (entry) => history.push(entry),
  });
  assert.equal(api.dispatchCandidates([item(1)], [], 'auto').length, 1);
  console.log('PASS imported saved records qualify for automatic sending');

  const first = api.dispatchReminder(options(1));
  const second = api.dispatchReminder(options(2));
  await advance(7499);
  assert.equal(sends.length, 0);
  await advance(1);
  assert.equal(sends.length, 1);
  await advance(7499);
  assert.equal(sends.length, 1);
  await advance(1);
  await Promise.all([first, second]);
  assert.equal(sends.length, 2);
  assert.equal(sends[1] - sends[0], 7500);
  console.log('PASS first send and consecutive sends obey the sampled 5–10-second delay');

  const duplicate = await api.dispatchReminder(options(1));
  assert.ok(duplicate.skipped);
  assert.equal(sends.length, 2);
  console.log('PASS completed renewals do not send again');
  let cancelled = false;
  const pending = api.dispatchReminder({ ...options(3), cancelled: () => cancelled });
  await flush();
  cancelled = true;
  await advance(7500);
  assert.ok((await pending).skipped);
  assert.equal(sends.length, 2);
  console.log('PASS disabling automation during the delay prevents the waiting send');

  let cycles = 0,
    release;
  const runner = api.createReminderScheduler(
    async () => {
      cycles++;
      await new Promise((resolve) => {
        release = resolve;
      });
    },
    (error) => {
      throw error;
    },
  );
  runner.wake();
  await advance(0);
  assert.equal(cycles, 1);
  runner.wake();
  runner.wake();
  await advance(0);
  assert.equal(cycles, 1);
  release();
  await advance(0);
  assert.equal(cycles, 2);
  runner.stop();
  release();
  await advance(30000);
  assert.equal(cycles, 2);
  console.log('PASS updates wake the running scheduler without concurrent cycles; stop cancels future cycles');

  let failures = 0;
  const recovering = api.createReminderScheduler(
    async () => {
      throw Error('Offline');
    },
    () => failures++,
  );
  recovering.wake();
  await advance(0);
  assert.equal(failures, 1);
  await advance(10000);
  assert.equal(failures, 2);
  recovering.stop();
  console.log('PASS a failed cycle does not permanently stop the scheduler');
  let manualCount = 0;
  storage.clear();
  const fastDispatch = api.dispatchReminder({
    ...options(4),
    settings: { ...settings, openwaSafeDelay: false },
  });
  await advance(0);
  assert.equal((await fastDispatch).entry?.deliveryStatus, 'success');
  assert.equal(sends.length, 3);
  console.log('PASS disabling anti-ban delay sends queued reminders without delay');

  const safeManualStart = now;
  const manualSafe1 = api.enqueueOpenWASend({
    safeDelay: true,
    task: async () => ++manualCount,
  });
  await advance(2899);
  assert.equal(manualCount, 0);
  await advance(1);
  assert.equal(await manualSafe1, 1);

  const manualSafe2 = api.enqueueOpenWASend({
    safeDelay: true,
    task: async () => ++manualCount,
  });
  await advance(7499);
  assert.equal(manualCount, 1);
  await advance(1);
  assert.equal(await manualSafe2, 2);

  const manualDirect = api.enqueueOpenWASend({
    safeDelay: false,
    task: async () => ++manualCount,
  });
  await advance(0);
  assert.equal(await manualDirect, 3);
  assert.ok(now - safeManualStart === 10400);
  console.log('PASS manual OpenWA sends honor randomized delay and switch off immediately');

  console.log('8 automatic-reminder checks passed. No real messages or database writes.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
