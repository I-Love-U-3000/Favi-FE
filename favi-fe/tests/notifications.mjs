import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync('src/lib/api/notificationAPI.ts', 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const api = { exports: {} };
new Function('require', 'exports', compiled)(() => ({ fetchWrapper: {} }), api.exports);
const { normalizeNotification, normalizeNotificationPage } = api.exports;
assert.equal(normalizeNotification(null), null);
assert.equal(normalizeNotification({}), null);
const notification = { id: 'n1', message: 'liked', isRead: false };
assert.deepEqual(normalizeNotification({ Id: 'n1', Message: 'liked', IsRead: false }), notification);
assert.deepEqual(normalizeNotification(notification), notification);
assert.deepEqual(normalizeNotificationPage({ data: [notification], page: 2, size: 10, totalCount: 25 }),
  { items: [notification], page: 2, pageSize: 10, totalCount: 25 });
assert.deepEqual(normalizeNotificationPage({ items: [notification] }).items, [notification]);
assert.deepEqual(normalizeNotificationPage(undefined).items, []);
assert.deepEqual(normalizeNotificationPage({ data: null }).items, []);
console.log('Notification normalization checks passed');
