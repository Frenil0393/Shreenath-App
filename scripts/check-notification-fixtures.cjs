// Scoped, in-memory notification checks. No browser, network, storage, or message sending.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  });
  module._compile(output.outputText, filename);
};
const { createNotificationFixtures, fixturePhones, fixtureCategories } = require('../src/data/notificationFixtures.ts');
const { collectExpiringNotifications, notificationStatus } = require('../src/utils/notifications.ts');
const { dismissHandledReminders, dismissReminderKeys, reminderKey } = require('../src/utils/reminderState.ts');
const fixture = createNotificationFixtures();
const untouched = JSON.stringify(fixture);
const key = (item) => reminderKey(item.record.vehicleNumber, item.type, item.expiryDate);
const due = (years) =>
  collectExpiringNotifications(years).filter((item) => notificationStatus(item.type, item.daysUntilExpiry));
const years = dismissHandledReminders(fixture.years, fixture.sent);
const active = due(years);
assert.equal(fixture.years[0].records.length, 120);
assert.equal(fixture.years[1].records.length, 5);
for (const record of fixture.years.flatMap((year) => year.records))
  assert.ok(fixturePhones.includes(record.phoneNumber));
for (const entry of fixture.sent) assert.ok(fixturePhones.includes(entry.phoneNumber));
for (const type of fixtureCategories) {
  assert.equal(fixture.years[0].records.filter((record) => record[type]).length, 24);
  const category = active.filter((item) => item.type === type);
  assert.deepEqual(
    new Set(category.map((item) => notificationStatus(type, item.daysUntilExpiry))),
    new Set(['expired', 'today', 'tomorrow', 'in2days', 'inweek']),
    `${type}: all due groups`,
  );
  for (const index of [17, 18, 21, 23])
    assert.ok(!category.some((item) => item.record.id === `sample-${type}-${index}`));
  for (const index of [19, 20, 22])
    assert.ok(
      category.some((item) => item.record.id === `sample-${type}-${index}`),
      `${type}: failures and renewed expiries remain due`,
    );
}
assert.equal(new Set(active.map(key)).size, active.length, 'duplicates normalized across years');
assert.equal(active.length, 84);
assert.equal(notificationStatus('pending', -23), null);
assert.equal(notificationStatus('pending', -24), 'inweek');
assert.equal(notificationStatus('insurance', 7), 'inweek');
assert.equal(notificationStatus('insurance', 8), null);
assert.equal(dismissHandledReminders(years, fixture.sent), years, 'idempotent processing preserves state identity');
const first = active.find((item) => item.record.id === 'sample-insurance-0');
const sentEntry = {
  ...fixture.sent[0],
  id: 'new-send',
  vehicleNumber: first.record.vehicleNumber,
  recordType: first.type,
  expiryDateISO: first.expiryDate,
};
for (const status of ['success', 'opened', 'failed_error', 'failed_no_whatsapp']) {
  const updated = dismissHandledReminders(years, [{ ...sentEntry, deliveryStatus: status }]);
  const remains = due(updated).some((item) => key(item) === key(first));
  assert.equal(remains, status.startsWith('failed'), `${status}: due-to-sent behavior`);
}
const expired = active.filter((item) => notificationStatus(item.type, item.daysUntilExpiry) === 'expired');
const clearedSection = dismissReminderKeys(years, new Set(expired.map(key)));
assert.equal(due(clearedSection).length, active.length - expired.length, 'clear only selected section');
const clearedAll = dismissReminderKeys(years, new Set(active.map(key)));
assert.equal(due(clearedAll).length, 0, 'clear all due reminders');
assert.equal(clearedAll.flatMap((year) => year.records).length, 125, 'clearing keeps client records');
assert.equal(
  due(dismissHandledReminders(clearedAll, [])).length,
  0,
  'clearing history does not revive dismissed reminders',
);
assert.equal(JSON.stringify(fixture), untouched, 'fixtures and input data are immutable');
console.log(
  'Notification checks passed: 120 unique records, 5 duplicate cases, 25 history entries; all categories, due groups, send outcomes, renewals, section/all clears, and phone restrictions.',
);
