/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS regression test. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}, globals = {}, extra = '') {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8') + extra, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  vm.runInNewContext(code, {
    exports, process: { env: { NEXT_PUBLIC_API_URL: 'http://localhost/api' } },
    require: id => {
      assert.ok(mocks[id], `Unexpected import: ${id}`);
      return mocks[id];
    }, ...globals,
  });
  return exports;
}

async function main() {
  let calls = 0;
  let logs = 0;
  let status = 200;
  const wrapper = load('src/lib/fetchWrapper.ts', {}, {
    Headers,
    console: { error: () => logs++, warn: () => {} },
    fetch: async () => {
      calls++;
      return { ok: status === 200, status, json: async () => ({ Id: 'author' }) };
    },
  }).fetchWrapper;
  const api = load('src/lib/api/profileAPI.ts', {
    '@/lib/fetchWrapper': { fetchWrapper: wrapper },
  }).default;
  const { lookupAuthor } = load('src/lib/hooks/useProfile.ts', {
    react: {},
    '@/lib/api/profileAPI': { default: api },
    '@/lib/profileCache': { normalizeProfile: value => value },
  }, {}, '\nexport { lookupAuthor };');

  for (const nextStatus of [200, 404, 403]) {
    status = nextStatus;
    const before = calls;
    const id = `author-${status}`;
    const pending = lookupAuthor(id);
    assert.equal(lookupAuthor(id), pending, 'concurrent requests share one promise');
    const results = await Promise.all(Array.from({ length: 40 }, () => lookupAuthor(id)));
    assert.equal(calls - before, 1);
    assert.equal(results[0]?.id ?? null, status === 200 ? 'author' : null);
    await lookupAuthor(id);
    assert.equal(calls - before, 1, 'settled results stay cached');
    assert.equal(logs, 0, 'expected author failures are quiet');
  }

  status = 500;
  const before = calls;
  await assert.rejects(lookupAuthor('retry'), error => error.status === 500);
  await assert.rejects(lookupAuthor('retry'), error => error.status === 500);
  assert.equal(calls - before, 2, 'unexpected failures remain retryable');
  assert.equal(logs, 2, 'unexpected failures are logged');
  status = 404;
  await assert.rejects(api.getById('ordinary-profile'), error => error.status === 404);
  assert.equal(logs, 3, 'ordinary profile requests retain error logging');
  console.log('PASS: author dedupe, positive/negative session cache, retry and scoped logging');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
