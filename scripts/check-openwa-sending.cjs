// Regression checks use an in-memory transport; no WhatsApp or database calls.
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { buildSync } = require('esbuild');
const root = path.resolve(__dirname, '..');
const output = buildSync({
  stdin: {
    contents: `export * from './src/services/openwaConnection'; export * from './src/services/whatsappAutomate'; export * from './src/utils/reminderDispatch';`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  define: { 'import.meta.env.DEV': 'true' },
}).outputFiles[0].text;
const compiled = new Module(path.join(root, 'openwa-regression.cjs'));
compiled.filename = path.join(root, 'openwa-regression.cjs');
compiled.paths = module.paths;
compiled._compile(output, compiled.filename);
const api = compiled.exports;
const originalFetch = global.fetch;
const originalWindow = global.window;
global.window = { location: { hostname: 'localhost' } };
const session = { id: 'full-session-uuid', name: 'shreenath-app', status: 'ready' };
const config = { enabled: true, url: 'http://localhost:2785', sessionId: 'shreenath-app', apiKey: 'test-only-key' };
const checks = [];
async function check(name, fn) {
  await fn();
  checks.push(name);
  console.log('PASS ' + name);
}
function transport(responses) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    assert.ok(responses.length, 'Unexpected request');
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return new Response(JSON.stringify(response.body), { status: response.status || 200 });
  };
  return calls;
}
(async () => {
  await check('local development uses same-origin API without a browser credential', async () => {
    const calls = transport([{ body: [session] }]);
    assert.equal((await api.getOpenWAConnection(config)).ready, true);
    assert.equal(calls[0].url, '/__openwa/api/sessions');
    assert.equal(calls[0].init.headers.has('X-API-Key'), false);
  });
  await check('remote server preserves configured authentication', async () => {
    const calls = transport([{ body: [session] }]);
    await api.getOpenWAConnection({ ...config, url: 'https://wa.example.test' });
    assert.equal(calls[0].url, 'https://wa.example.test/api/sessions');
    assert.equal(calls[0].init.headers.get('X-API-Key'), 'test-only-key');
  });
  await check('session ID, name and default select the same ready session', () => {
    for (const id of [session.id, session.name, 'default'])
      assert.equal(api.selectOpenWASession([session], id), session);
    assert.equal(api.selectOpenWASession([session], 'different-account'), undefined);
  });
  await check('send uses canonical WhatsApp contact ID and sends exactly once', async () => {
    const calls = transport([
      { body: [session] },
      { body: { exists: true, whatsappId: 'canonical@c.us' } },
      { body: { id: 'message-id' } },
    ]);
    assert.equal((await api.sendAutomatedWhatsApp('919824566262', 'Synthetic test', config)).success, true);
    assert.equal(calls.filter((c) => c.init.method === 'POST').length, 1);
    assert.equal(JSON.parse(calls[2].init.body).chatId, 'canonical@c.us');
  });
  await check('a recreated single local session recovers a stale saved ID', async () => {
    const replacement = { ...session, id: 'replacement-uuid', name: 'shreenath-test' };
    const calls = transport([
      { body: [replacement] },
      { body: { exists: true, whatsappId: 'canonical@c.us' } },
      { body: { id: 'message-id' } },
    ]);
    const result = await api.sendAutomatedWhatsApp('919824566262', 'Synthetic test', config);
    assert.equal(result.success, true);
    assert.equal(calls[2].url, '/__openwa/api/sessions/replacement-uuid/messages/send-text');
  });
  await check('stale selection never switches remote accounts or chooses between local accounts', async () => {
    transport([{ body: [session] }]);
    assert.equal(
      (await api.getOpenWAConnection({ ...config, url: 'https://wa.example.test', sessionId: 'missing' })).ready,
      false,
    );
    transport([{ body: [session, { ...session, id: 'another', name: 'another' }] }]);
    assert.equal((await api.getOpenWAConnection({ ...config, sessionId: 'missing' })).ready, false);
  });
  await check('unlinked session blocks contact lookup and sending', async () => {
    const calls = transport([{ body: [{ ...session, status: 'qr_ready' }] }]);
    const result = await api.sendAutomatedWhatsApp('919824566262', 'Synthetic test', config);
    assert.equal(result.status, 'failed_error');
    assert.equal(calls.length, 1);
  });
  await check('missing WhatsApp account is calling-list only', async () => {
    const calls = transport([{ body: [session] }, { body: { exists: false } }]);
    const result = await api.sendAutomatedWhatsApp('919824566262', 'Synthetic test', config);
    assert.equal(result.status, 'failed_no_whatsapp');
    assert.equal(calls.length, 2);
  });
  await check('authentication and contact-check network errors remain retryable', async () => {
    for (const replies of [[{ status: 401, body: {} }], [{ body: [session] }, new Error('Network unavailable')]]) {
      transport(replies);
      const result = await api.sendAutomatedWhatsApp('919824566262', 'Synthetic test', config);
      assert.equal(result.status, 'failed_error');
      assert.equal(result.deliveryUncertain, false);
    }
  });
  await check('lost send response is held instead of automatically repeated', async () => {
    transport([{ body: [session] }, { body: { exists: true } }, new Error('Connection lost')]);
    const result = await api.sendAutomatedWhatsApp('919824566262', 'Synthetic test', config);
    assert.equal(result.deliveryUncertain, true);
  });
  await check('force and retry exclude completed, missing-account and uncertain reminders', () => {
    const item = {
      record: { id: 'record-1', vehicleNumber: 'GJ03TEST', insurance: {} },
      type: 'insurance',
      expiryDate: '2026-10-20',
      daysUntilExpiry: 2,
    };
    const entry = {
      id: 'entry',
      vehicleNumber: 'GJ03TEST',
      recordType: 'insurance',
      expiryDateISO: item.expiryDate,
      sentAt: Date.now(),
      channel: 'whatsapp',
    };
    assert.equal(api.dispatchCandidates([item, item], [], 'pending').length, 1);
    for (const deliveryStatus of ['success', 'failed_no_whatsapp']) {
      const history = [{ ...entry, deliveryStatus }];
      assert.equal(api.dispatchCandidates([item], history, 'pending').length, 0);
      assert.equal(api.dispatchCandidates([item], history, 'retry').length, 0);
    }
    assert.equal(api.dispatchCandidates([item], [{ ...entry, deliveryStatus: 'failed_error' }], 'retry').length, 1);
    assert.equal(
      api.dispatchCandidates([item], [{ ...entry, deliveryStatus: 'failed_error', deliveryUncertain: true }], 'retry')
        .length,
      0,
    );
    const totals = api.dispatchSummary([{ ...entry, deliveryStatus: 'failed_no_whatsapp' }]);
    assert.equal(totals.failedError, 0);
    assert.equal(totals.total, 0);
    assert.equal(totals.failedNoWA, 1);
  });
  console.log(`${checks.length} regression checks passed. No real messages sent.`);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    global.fetch = originalFetch;
    global.window = originalWindow;
  });
