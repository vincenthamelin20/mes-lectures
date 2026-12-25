const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require.resolve('../cercle.js'), 'utf8');

function navigateur() {
  const localStorage = new Map();
  localStorage.getItem = localStorage.get;
  localStorage.setItem = localStorage.set;
  const window = { addEventListener() {} };
  window.top = window.self = window;
  const document = { addEventListener() {}, body: { classList: { remove() {} } },
    getElementById: () => ({ remove() {} }) };
  window.Sync = { creer: () => ({}) };
  vm.runInNewContext(source, { window, document, localStorage, URLSearchParams, location: { protocol: 'https:', hash: '' } });
  return id => {
    localStorage.set('mes-lectures.session', JSON.stringify(id ? { id } : null));
    if (id) localStorage.set('mes-lectures.compte', id);
    return window.Cercle.ouvrir();
  };
}

test('la déconnexion ferme le carnet et chaque membre retrouve sa propre copie', () => {
  const ouvrir = navigateur();
  assert.equal(ouvrir(null), null);
  assert.equal(ouvrir('a').suffixe, '');
  assert.equal(ouvrir(null), null);
  assert.equal(ouvrir('b').suffixe, '.b');
  assert.equal(ouvrir('a').suffixe, '');
  assert.equal(ouvrir('b').suffixe, '.b');
});
