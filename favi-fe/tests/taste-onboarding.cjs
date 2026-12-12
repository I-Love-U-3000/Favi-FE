const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const images = Array.from({ length: 24 }, (_, i) => ({ postId: String(i), mediaUrl: `/seed-assets/${i}.jpg`, groupIndex: i % 8 }));
let states;
let cursor;
let posts = [];
let routes = [];
const jsx = (type, props) => ({ type, props });
const mocks = {
  react: {
    useEffect() {},
    useRef: () => ({ current: false }),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
  },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'next-intl': { useTranslations: () => key => key },
  'primereact/button': { Button: 'Button' },
  '@/components/AuthProvider': { useAuth: () => ({ isAuthenticated: true, isLoading: false }) },
  '@/components/LanguageSwitcher': { default: 'LanguageSwitcher' },
  '@/i18n/routing': { useRouter: () => ({ replace: route => routes.push(route) }) },
  '@/lib/api/tasteAPI': { tasteAPI: { submitOnboarding: async ids => posts.push(ids) } },
};
const source = fs.readFileSync('src/app/[locale]/onboarding/taste/page.tsx', 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const moduleExport = {};
vm.runInNewContext(compiled, { exports: moduleExport, require: id => {
  assert.ok(mocks[id], `Unexpected import ${id}`);
  return mocks[id];
} });
function render(count) {
  states = [images, images.slice(0, count).map(image => image.postId), false, false, null, 0];
  cursor = 0;
  return flatten(moduleExport.default());
}
function flatten(node) {
  if (!node || typeof node !== 'object') return [];
  return [node, ...[node.props?.children].flat(Infinity).flatMap(flatten)];
}
async function main() {
  for (const count of [0, 5, 6, 10]) {
    const nodes = render(count);
    assert.equal(nodes.find(node => node.props?.label === 'continue').props.disabled, count < 6);
    assert.equal(nodes.filter(node => node.type === 'button').length, 24);
  }
  let nodes = render(10);
  const buttons = nodes.filter(node => node.type === 'button');
  assert.equal(buttons[10].props.disabled, true);
  buttons[10].props.onClick();
  assert.equal(states[1].length, 10);
  buttons[0].props.onClick();
  assert.equal(states[1].length, 9);
  nodes = render(5);
  await nodes.find(node => node.props?.label === 'continue').props.onClick();
  assert.equal(posts.length, 0);
  nodes = render(6);
  await nodes.find(node => node.props?.label === 'continue').props.onClick();
  assert.equal(posts[0].length, 6);
  assert.equal(routes.pop(), '/home');
  nodes.find(node => node.props?.label === 'skip').props.onClick();
  assert.equal(routes.pop(), '/home');
  assert.equal(posts.length, 1);
  const en = JSON.parse(fs.readFileSync('messages/en.json', 'utf8')).TasteOnboarding;
  const vi = JSON.parse(fs.readFileSync('messages/vi.json', 'utf8')).TasteOnboarding;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(vi).sort());
  console.log('PASS: 24 images, selection limits, submit guard, submit, skip, VI/EN keys');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
