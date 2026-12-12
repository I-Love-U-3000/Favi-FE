const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { createTranslator } = require('next-intl');

function load(file, mocks) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, process: { env: {} }, require: id => {
    assert.ok(mocks[id], `Unexpected import: ${id}`);
    return mocks[id];
  } });
  return exports;
}

async function main() {
  for (const locale of ['vi', 'en']) {
    const messages = JSON.parse(fs.readFileSync(`messages/${locale}.json`, 'utf8'));
    const t = createTranslator({ locale, messages, namespace: 'HomePage.FeedReason' });
    const Chip = load('src/components/FeedReasonChip.tsx', {
      'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
      'next-intl': { useTranslations: () => t },
      '@/i18n/routing': { Link: 'LocalizedLink' },
    }).default;
    assert.equal(Chip({}), null);
    assert.equal(Chip({ reason: null }), null);
    assert.equal(Chip({ reason: { code: 'unknown' } }), null);
    for (const code of ['taste', 'social', 'explore', 'new']) {
      const node = Chip({ reason: { code, clusterId: 'abc', clusterLabel: 'Biển xanh' } }).props.children;
      assert.equal(node.props.children, code === 'taste' ? t(code, { label: 'Biển xanh' }) : t(code));
      if (code === 'taste') {
        assert.equal(node.type, 'LocalizedLink');
        assert.equal(node.props.href, '/taste#cluster-abc');
        assert.ok(node.props.children.includes("'Biển xanh'"));
      } else assert.equal(node.type, 'span');
    }
    const fallback = Chip({ reason: { code: 'taste', clusterLabel: '' } }).props.children;
    assert.equal(fallback.type, 'span');
    assert.equal(fallback.props.children, t('tasteFallback'));
  }
  for (const key of ['data', 'items']) {
    const posts = [{ id: 'post', reason: { code: 'taste', clusterId: 'abc' } }];
    const api = load('src/lib/api/postAPI.ts', {
      '../fetchWrapper': { fetchWrapper: { get: async url => {
        assert.ok(url.includes('size=24'));
        assert.ok(url.includes('pageSize=24'));
        return { [key]: posts, page: 1, size: 24, totalCount: 1 };
      } } },
    }).postAPI;
    const result = await api.getFeed(1, 24);
    assert.equal(result.items[0].reason.clusterId, 'abc');
    assert.equal(result.pageSize, 24);
  }
  console.log('PASS: reason chips VI/EN, null/unknown/fallback, taste anchor, feed data/items');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
