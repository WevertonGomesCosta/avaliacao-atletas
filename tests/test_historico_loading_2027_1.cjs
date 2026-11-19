/**
 * Regressão da seleção histórica com indicador de carregamento.
 * Na raiz: node --test tests/test_historico_loading_2027_1.cjs
 * Testes simulados, sem rede ou gravação de planilhas.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mirror = fs.readFileSync(path.join(root, 'pagina_avaliacao.html'), 'utf8');
const collector = fs.readFileSync(path.join(root, 'scripts/perf.py'), 'utf8');
const begin = html.indexOf('  window.selectHistoricalEdition = async edition => {');
const end = html.indexOf('\n  function metricLabels(', begin);
assert.ok(begin > 0 && end > begin, 'seletor histórico não encontrado');
const selection = html.slice(begin, end);

function classList(initial = []) {
  const values = new Set(initial);
  return {
    add(key) { values.add(key); },
    remove(key) { values.delete(key); },
    contains(key) { return values.has(key); }
  };
}

function historyButton(edition) {
  const attributes = new Map([['aria-pressed', 'false']]);
  return {
    dataset: { historyEdition: edition },
    disabled: false,
    textContent: edition,
    innerHTML: edition,
    getAttribute(key) { return attributes.get(key); },
    setAttribute(key, value) { attributes.set(key, String(value)); },
    removeAttribute(key) { attributes.delete(key); }
  };
}

function harness({ accept = true } = {}) {
  const buttons = [historyButton('2026_2'), historyButton('2026_1')];
  const attributes = new Map();
  const chooser = {
    getAttribute: key => attributes.get(key),
    setAttribute: (key, value) => attributes.set(key, String(value)),
    removeAttribute: key => attributes.delete(key)
  };
  const indicator = { classList: classList(['hidden']) };
  const text = { textContent: '' };
  const status = { textContent: 'Notas iniciais' };
  const banner = { textContent: '', classList: classList(['hidden']) };
  const ids = {
    historyChooser: chooser,
    historyLoadingIndicator: indicator,
    historyLoadingText: text,
    historySelectionStatus: status,
    searchAthlete: { value: '' },
    defaultBanner: banner
  };
  const document = {
    getElementById: key => ids[key],
    querySelectorAll: key => key === '.history-edition-btn' ? buttons : []
  };
  const calls = { posts: [], applied: [], toasts: [], saves: 0 };
  let resolveRequest;
  let rejectRequest;
  const request = new Promise((resolve, reject) => {
    resolveRequest = resolve;
    rejectRequest = reject;
  });
  const sandbox = {
    window: { confirm: () => accept },
    document,
    apiPost: async payload => { calls.posts.push(payload); return request; },
    clearTimeout() {},
    clearDraftRetryTimer() {},
    resetDraftRetryState() {},
    scheduleDraftSave() { calls.saves++; },
    renderAthletesList() {},
    applyState(...args) { calls.applied.push(args); },
    showToast(...args) { calls.toasts.push(args); }
  };
  vm.createContext(sandbox);
  vm.runInContext(
    [
      "let currentEvaluator = 'Ana', sessionToken = 'token-falso';",
      'let finalSubmissionInProgress = false, historicalSelectionInFlight = false;',
      'let draftSaveInFlight = null, draftSaveTimer = null;',
      "let currentFilter = 'TODOS', lastDraftHash = 'old';",
      "let lastDraftSavedAt = 'old', hasUnsavedChanges = false;",
      selection,
      'globalThis.__busy = () => historicalSelectionInFlight;'
    ].join('\n'),
    sandbox
  );
  return {
    select: sandbox.window.selectHistoricalEdition,
    busy: sandbox.__busy,
    buttons,
    chooser,
    indicator,
    text,
    status,
    calls,
    resolveRequest,
    rejectRequest
  };
}

test('as duas páginas estão sincronizadas e o carregamento é acessível', () => {
  assert.equal(html, mirror);
  assert.match(html, /id="historyLoadingIndicator"/);
  assert.match(html, /id="historySelectionStatus"[^>]+aria-live="polite"/);
  assert.match(html, /aria-busy/);
});

test('confirmar seleção mostra carregando imediatamente e restaura botões ao finalizar', async () => {
  const x = harness();
  const operation = x.select('2026_1');
  assert.equal(x.busy(), true);
  assert.equal(x.indicator.classList.contains('hidden'), false);
  assert.match(x.text.textContent, /Carregando notas antigas de 2026_1/);
  assert.match(x.buttons[1].innerHTML, /Carregando 2026_1/);
  assert.ok(x.buttons.every(button => button.disabled));
  assert.equal(x.chooser.getAttribute('aria-busy'), 'true');

  x.resolveRequest({
    status: 'ok', historico: '2026_1',
    defaults: { Bruno: { pos: 'M', nota: 8, vel: 4, mov: 3 } }
  });
  await operation;
  assert.equal(x.busy(), false);
  assert.equal(x.indicator.classList.contains('hidden'), true);
  assert.ok(x.buttons.every(button => !button.disabled && !button.getAttribute('aria-busy')));
  assert.equal(x.buttons[1].getAttribute('aria-pressed'), 'true');
  assert.match(x.status.textContent, /2026_1 carregadas/);
  assert.equal(x.calls.applied.length, 1);
  assert.equal(x.calls.saves, 1);
});

test('cancelamento não consulta histórico e não altera notas', async () => {
  const x = harness({ accept: false });
  await x.select('2026_2');
  assert.equal(x.calls.posts.length, 0);
  assert.equal(x.calls.applied.length, 0);
  assert.equal(x.indicator.classList.contains('hidden'), true);
});

test('histórico ausente mantém notas e informa ausência', async () => {
  const x = harness();
  const operation = x.select('2026_2');
  x.resolveRequest({ status: 'ok', historico: '2026_2', defaults: {} });
  await operation;
  assert.equal(x.calls.applied.length, 0);
  assert.match(x.status.textContent, /Nenhuma nota encontrada/);
  assert.equal(x.indicator.classList.contains('hidden'), true);
  assert.ok(x.buttons.every(button => !button.disabled));
});

test('erro de consulta mantém estado dos botões e explica a falha', async () => {
  const x = harness();
  const operation = x.select('2026_1');
  x.rejectRequest(new Error('Falha de comunicação'));
  await operation;
  assert.equal(x.calls.applied.length, 0);
  assert.match(x.status.textContent, /Não foi possível carregar/);
  assert.equal(x.indicator.classList.contains('hidden'), true);
  assert.ok(x.buttons.every(button => !button.disabled));
  assert.ok(x.calls.toasts.some(call => call[1] === 'error'));
});

test('cliques repetidos não produzem requisições concorrentes', async () => {
  const x = harness();
  const operation = x.select('2026_1');
  await x.select('2026_2');
  assert.equal(x.calls.posts.length, 1);
  x.resolveRequest({ status: 'ok', historico: '2026_1', defaults: { Bruno: { nota: 8 } } });
  await operation;
  assert.equal(x.calls.posts.length, 1);
});

test('auditor interativo não cancela o histórico sem a opção antiga', () => {
  assert.match(collector, /if historical_confirmation:\s*\n/);
  assert.doesNotMatch(collector, /historical_confirmation and allow_history/);
  assert.match(collector, /MODO DE AUDITORIA: clicar em 2026_1/);
});
