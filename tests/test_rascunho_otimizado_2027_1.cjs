/**
 * Regressões locais para o recibo de rascunho 2027.1.
 * Executar na raiz: node --test tests/test_rascunho_otimizado_2027_1.cjs
 * Não usa rede, não altera Google Sheets nem credenciais.
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const backend = fs.readFileSync(path.join(root, 'APPS_SCRIPT_2027_1.gs'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function contextForBackend() {
  let flushes = 0;
  const ctx = vm.createContext({
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_algorithm, value) => Array.from(
        crypto.createHash('sha256').update(String(value), 'utf8').digest()
      ).map(byte => byte > 127 ? byte - 256 : byte),
    },
    SpreadsheetApp: { flush() { flushes++; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'aberta' }) },
    Logger: { log() {} }
  });
  vm.runInContext(backend, ctx, { filename: 'APPS_SCRIPT_2027_1.gs' });
  // O teste isola o persistidor; o controle de abertura é coberto pelo contrato operacional.
  vm.runInContext('assertCollectionOpen2027_1_ = function() {};', ctx);
  return { ctx, getFlushes: () => flushes };
}

function sheetWithRows(rows) {
  const records = rows.map(row => Array.from(row));
  const reads = [];
  let tamper = null;
  return {
    records, reads,
    setTamper(fn) { tamper = fn; },
    getLastRow() { return records.length; },
    appendRow(values) {
      const item = Array.from(values);
      records.push(tamper ? tamper(item) : item);
    },
    getRange(row, col, nrows = 1, ncols = 1) {
      const read = () => {
        reads.push({ row, col, nrows, ncols });
        return Array.from({ length: nrows }, (_, i) =>
          Array.from({ length: ncols }, (_, j) =>
            records[row - 1 + i]?.[col - 1 + j] ?? ''
          )
        );
      };
      return {
        getValue: () => read()[0][0],
        getValues: read,
        setValues(values) {
          for (let i = 0; i < nrows; i++) {
            for (let j = 0; j < ncols; j++) {
              records[row - 1 + i][col - 1 + j] = values[i][j];
            }
          }
        }
      };
    }
  };
}

const headers = ['timestamp', 'avaliador', 'state', 'rodada'];
const ssFor = sheet => ({ getSheetByName: name => name === 'Rascunho' ? sheet : null });

test('localiza por nome normalizado e rodada sem ler o JSON de toda a aba', () => {
  const { ctx } = contextForBackend();
  const sheet = sheetWithRows([
    headers,
    [new Date(), 'Maria', '{"v":1}', '2027_1'],
    [new Date(), 'JOÃO', '{"v":2}', '2026_2'],
    [new Date(), 'João', '{"v":3}', '2027_1']
  ]);
  assert.equal(ctx.findDraftRow_(sheet, 'joao'), 4);
  assert.ok(sheet.reads.every(read => read.ncols === 1));
  assert.ok(sheet.reads.every(read => read.col !== 3));
});

test('atualização existente preserva outros avaliadores e verifica a célula gravada', () => {
  const { ctx, getFlushes } = contextForBackend();
  const previous = '{"nota":4}';
  const sheet = sheetWithRows([
    headers,
    [new Date(), 'Maria', previous, '2027_1'],
    [new Date(), 'João', '{"nota":5}', '2027_1']
  ]);
  const state = { Ana: { nota: 9, vel: 4, mov: 3 } };
  const receipt = ctx.saveDraft_(ssFor(sheet), 'João', 'joao', state);
  assert.equal(receipt.status, 'sucesso');
  assert.equal(receipt.readbackVerified, true);
  assert.equal(receipt.stateDigest, crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex'));
  assert.equal(getFlushes(), 1);
  assert.equal(sheet.records[1][2], previous);
  assert.equal(JSON.parse(sheet.records[2][2]).Ana.nota, 9);
  assert.equal(sheet.records.length, 3);
  const draft = ctx.getDraft_('João', ssFor(sheet));
  assert.equal(draft.draft.Ana.nota, 9);
});

test('novo rascunho é criado, relido e devolve recibo verificado', () => {
  const { ctx } = contextForBackend();
  const sheet = sheetWithRows([headers]);
  const receipt = ctx.saveDraft_(ssFor(sheet), 'Ana', 'ana', { Bia: { nota: 7 } });
  assert.equal(receipt.readbackVerified, true);
  assert.equal(sheet.records.length, 2);
  assert.equal(JSON.parse(sheet.records[1][2]).Bia.nota, 7);
});

test('leitura concorrente nunca devolve rascunho de outro avaliador', () => {
  const { ctx } = contextForBackend();
  const sheet = sheetWithRows([
    headers,
    [new Date(), 'Maria', '{"nota":4}', '2027_1'],
    [new Date(), 'João', '{"nota":8}', '2027_1']
  ]);
  const original = sheet.getRange.bind(sheet);
  sheet.getRange = function(row, col, nrows = 1, ncols = 1) {
    const range = original(row, col, nrows, ncols);
    if (row === 3 && col === 1 && ncols === 4) {
      return {
        ...range,
        getValues: () => [[new Date(), 'Maria', '{"nota":4}', '2027_1']]
      };
    }
    return range;
  };
  assert.throws(
    () => ctx.getDraft_('João', ssFor(sheet)),
    /Rascunho alterado durante a consulta/
  );
});

test('divergência do conteúdo persistido rejeita recibo e não declara sucesso', () => {
  const { ctx } = contextForBackend();
  const sheet = sheetWithRows([headers]);
  sheet.setTamper(row => [row[0], row[1], '{}', row[3]]);
  assert.throws(
    () => ctx.saveDraft_(ssFor(sheet), 'Ana', 'ana', { Bia: { nota: 7 } }),
    /Falha ao confirmar a gravação/
  );
});

test('divergência da rodada persistida também rejeita recibo', () => {
  const { ctx } = contextForBackend();
  const sheet = sheetWithRows([headers]);
  sheet.setTamper(row => [row[0], row[1], row[2], '2026_2']);
  assert.throws(
    () => ctx.saveDraft_(ssFor(sheet), 'Ana', 'ana', { Bia: { nota: 7 } }),
    /Falha ao confirmar a gravação/
  );
});

function frontHarness({ verified, browserDigest, serverDigest, manual = true }) {
  const start = html.indexOf('  async function saveDraftWithVerification(');
  const end = html.indexOf('\n  async function saveDraft(', start);
  assert.ok(start > 0 && end > start, 'função de salvamento não encontrada');
  const fn = html.slice(start, end);
  const state = { Ana: { nota: 9, vel: 4, mov: 3 } };
  const expectedDigest = crypto.createHash('sha256').update(JSON.stringify(state)).digest('hex');
  let writes = 0;
  let readbacks = 0;
  const ctx = vm.createContext({
    apiPost: async () => {
      writes++;
      return {
        status: 'sucesso',
        savedAt: '2026-11-19T20:00:00.000Z',
        stateDigest: serverDigest ?? expectedDigest,
        readbackVerified: verified
      };
    },
    draftReceiptDigest: async () => browserDigest ?? expectedDigest,
    verifyDraftSaved: async () => {
      readbacks++;
      return { confirmed: true, savedAt: '2026-11-19T20:00:00.000Z' };
    },
    document: { getElementById: () => ({ innerText: '' }) },
    showToast() {},
    wait: async () => {},
    isSessionInvalidError: () => false,
    pauseDraftAutoSave() {}
  });
  vm.runInContext(
    [
      "let currentEvaluator = 'Joao', sessionToken = 'teste';",
      "let lastDraftHash = '', lastDraftSavedAt = null;",
      'let draftConsecutiveFailures = 0, hasUnsavedChanges = true;',
      'function collectState() { return { Ana: { nota: 9, vel: 4, mov: 3 } }; }',
      'function draftStateHash(x) { return JSON.stringify(x); }',
      'function resetDraftRetryState() {}',
      'function scheduleDraftSave() {}',
      'function showDraftBar() {}',
      fn,
      'globalThis.__testRun = async options => saveDraftWithVerification(1, options);'
    ].join('\n'),
    ctx
  );
  return {
    run: () => ctx.__testRun({ requireReadback: manual, silent: false }),
    counters: () => ({ writes, readbacks })
  };
}

test('frontend: recibo verificado elimina segundo POST do salvamento manual', async () => {
  const h = frontHarness({ verified: true });
  assert.equal(await h.run(), true);
  assert.deepEqual(h.counters(), { writes: 1, readbacks: 0 });
});

test('frontend: servidor anterior preserva a verificação remota', async () => {
  const h = frontHarness({ verified: false });
  assert.equal(await h.run(), true);
  assert.deepEqual(h.counters(), { writes: 1, readbacks: 1 });
});

test('frontend: divergência do SHA-256 exige verificação remota', async () => {
  const h = frontHarness({ verified: true, browserDigest: '0'.repeat(64) });
  assert.equal(await h.run(), true);
  assert.deepEqual(h.counters(), { writes: 1, readbacks: 1 });
});

test('frontend: navegador sem WebCrypto usa verificação remota', async () => {
  const h = frontHarness({ verified: true, browserDigest: '' });
  assert.equal(await h.run(), true);
  assert.deepEqual(h.counters(), { writes: 1, readbacks: 1 });
});

test('frontend: modo automático antigo permanece compatível', async () => {
  const h = frontHarness({ verified: false, manual: false });
  assert.equal(await h.run(), true);
  assert.deepEqual(h.counters(), { writes: 1, readbacks: 0 });
});
