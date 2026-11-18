'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const backend = fs.readFileSync(path.join(root, 'APPS_SCRIPT_2027_1.gs'), 'utf8');
const preview = fs.readFileSync(path.join(root, 'pagina_avaliacao_2027_1.html'), 'utf8');
const readOnlyPage = fs.readFileSync(path.join(root, 'consulta_historico_2027_1.html'), 'utf8');

const IDS = Object.freeze({
  current: '1Z2ka_kuc1huKSiN7fTFDAJyIqPbMiqOZ9Ky6yGe4iEc',
  target: '16_y--j2Hz9qsUbNb1S3jRYgem84l3SKSifpF5DKSzn8',
  old1: '1C_E1trL849jJfosEDLSSmxjEQmMjZJZfOE4XyC2VSfw',
  old2: '1l1kXDCVGEc5eQxW-FzTZ3jzvLVBH5oNqIo89D6uY9DM'
});

const notesHeader = ['Nome', 'Posição', 'Nota', 'Velocidade', 'Movimentação'];
const responseHeaderOld = ['timestamp', 'avaliador', 'atleta_avaliado',
  'posicao', 'nota', 'velocidade', 'movimentacao'];
const responseHeaderNew = [...responseHeaderOld, 'rodada', 'submission_id'];
const tables = {
  [IDS.current]: { 'Notas pelada': [
    notesHeader,
    ['Ana', 'M', 7, 4, 4],
    ['João', 'A', 8, 5, 4],
    ['Bruno', 'D', 6, 3, 3],
    ['Clarice', 'G', 7, 4, 4],
    ['Eva', 'M', 7, 4, 4]
  ] },
  [IDS.old1]: { Respostas: [
    responseHeaderOld,
    ['2026-02-01', 'Ána', 'João', 'A', 7, 3, 2],
    ['2026-02-01', 'Ana', 'Bruno', 'D', 6, 3, 3],
    ['2026-02-01', 'Eva', 'João', 'A', 8, 4, 4]
  ] },
  [IDS.old2]: { Respostas: [
    responseHeaderNew,
    ['2026-07-01', 'Ana', 'Joao', 'A', 9, 4, 5, '2026_2', 's1'],
    ['2026-07-01', 'Ana', 'Bruno', 'D', 10, 5, 5, '2027_1', 's2'],
    ['2026-07-01', 'Bruno', 'João', 'A', 5, 3, 4, '2026_2', 's3'],
    ['2026-07-01', 'Ana', 'Clarice', 'G', 7, 4, 4, '2026_2', 's4']
  ] },
  [IDS.target]: {
    Controle: [
      ['timestamp', 'avaliador', 'status', 'rodada', 'submission_id'],
      ['2026-07-01', 'Ana', 'Finalizado', '2026_2', 'old-id']
    ],
    Credenciais: [
      ['timestamp', 'avaliador', 'avaliador_key', 'salt', 'codigo_hash', 'status', 'ultimo_login'],
      ['2026-07-01', 'Ana', 'ana', 'salt-ana',
        crypto.createHash('sha256').update('salt-ana|1234').digest('hex'), 'ativo', '2026-07-01'],
      ['2026-07-01', 'Bruno', 'bruno', 'salt-bruno',
        crypto.createHash('sha256').update('salt-bruno|9876').digest('hex'), 'inativo', '2026-07-01']
    ]
  }
};

function makeEnvironment() {
  const writes = [];
  const accessed = [];
  const values = new Map();
  const cache = new Map();
  const properties = {
    getProperty(k) { return values.has(k) ? values.get(k) : null; },
    setProperty(k, v) { values.set(k, String(v)); },
    deleteProperty(k) { values.delete(k); }
  };
  const env = {
    SpreadsheetApp: {
      openByUrl(url) {
        accessed.push(url);
        const id = Object.keys(tables).find(k => url.includes(k));
        if (!id) throw new Error('Planilha inesperada: ' + url);
        return {
          getSheetByName(tab) {
            const rows = tables[id][tab];
            if (!rows) return null;
            return {
              getLastRow() { return rows.length; },
              getDataRange() {
                return { getValues() { return rows.map(r => [...r]); } };
              },
              getRange(first, col, number = 1, width = 1) {
                return {
                  getValues() {
                    return rows.slice(first - 1, first - 1 + number)
                      .map(r => r.slice(col - 1, col - 1 + width));
                  },
                  setValues() { writes.push({ id, tab }); }
                };
              },
              appendRow() { writes.push({ id, tab }); }
            };
          }
        };
      }
    },
    PropertiesService: { getScriptProperties() { return properties; } },
    CacheService: { getScriptCache() {
      return {
        put(k, v) { cache.set(k, v); },
        get(k) { return cache.get(k) || null; }
      };
    } },
    LockService: { getScriptLock() { return {
      waitLock() {}, releaseLock() {}
    }; } },
    ContentService: {
      MimeType: { JSON: 'application/json', JAVASCRIPT: 'text/javascript' },
      createTextOutput(s) { return {
        text: s, setMimeType() { return this; }
      }; }
    },
    Logger: { log() {} },
    Utilities: {
      getUuid() { return crypto.randomUUID(); },
      Charset: { UTF_8: 'UTF_8' },
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      computeDigest(_algorithm, source) {
        return [...crypto.createHash('sha256').update(String(source), 'utf8').digest()]
          .map(x => x > 127 ? x - 256 : x);
      }
    }
  };
  const ctx = vm.createContext(env);
  vm.runInContext(backend, ctx, { filename: 'APPS_SCRIPT_2027_1.gs' });
  return { ctx, accessed, writes, values };
}

test('backend e JavaScript da página compilam', () => {
  assert.doesNotThrow(() => new vm.Script(backend));
  for (const file of ['DIAGNOSTICO_2027_1.gs', 'PRE_ENCERRAMENTO_2027_1.gs']) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert.doesNotThrow(() => new vm.Script(source), file);
    assert.match(source, /CONFIG_2027_1/);
  }
  const inline = [...preview.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).filter(Boolean);
  assert.equal(inline.length, 1);
  assert.doesNotThrow(() => new vm.Script(inline[0]));
  const readOnlyInline = [...readOnlyPage.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).filter(Boolean);
  assert.equal(readOnlyInline.length, 1);
  assert.doesNotThrow(() => new vm.Script(readOnlyInline[0]));
});

test('versão 2027_1 está isolada do backend legado e não publica rota', () => {
  assert.ok(fs.existsSync(path.join(root, 'APPS_SCRIPT_2026_2.gs')));
  assert.ok(fs.existsSync(path.join(root, 'index.html')));
  assert.match(backend, /RODADA:\s*'2027_1'/);
  assert.match(backend, /URL_AVALIACAO_2027_1:.*16_y--j2Hz9qsUbNb1S3jRYgem84l3SKSifpF5DKSzn8/);
  assert.match(backend, /URL_NOTAS_ATUAIS:.*1Z2ka_kuc1huKSiN7fTFDAJyIqPbMiqOZ9Ky6yGe4iEc/);
  assert.match(preview, /COLE_AQUI_URL_NOVA_IMPLANTACAO_2027_1/);
  assert.doesNotMatch(preview, /AKfycbxftw_r_sSRHhdUebWZ/);
  assert.match(preview, /Versão do backend incompatível/);
});

test('estado inicial é preparação e bloqueia qualquer POST antes de escrever', () => {
  const { ctx, writes, accessed } = makeEnvironment();
  const state = ctx.getCollectionState2027_1_();
  assert.equal(state.estado, 'preparacao');
  assert.equal(state.aberta, false);
  assert.throws(() => ctx.assertCollectionOpen2027_1_('enviar votos'), /não está aberta/);
  assert.throws(() => ctx.reabrirColeta2027_1(), /não autorizada/);
  const request = {
    parameter: { payload: JSON.stringify({
      requestId: 'request_1234567890abcdef',
      action: 'auth',
      avaliador: 'Ana', codigo: '1234', createIfMissing: true
    }) }
  };
  const result = ctx.doPost(request);
  assert.match(result.text, /preparacao/);
  assert.equal(accessed.length, 0);
  assert.equal(writes.length, 0);
});

test('abertura só é possível com aprovação administrativa explícita', () => {
  const { ctx, values } = makeEnvironment();
  const key = ctx.CONFIG_2027_1.OPEN_APPROVAL_PROPERTY;
  assert.equal(values.has(key), false);
  values.set(key, 'sim');
  assert.equal(ctx.reabrirColeta2027_1().aberta, true);
});

test('histórico só contém notas do próprio avaliador autenticado e da rodada correta', () => {
  const { ctx, writes, accessed } = makeEnvironment();
  const got = ctx.getHistoryWithDefaults_('Ana');
  assert.equal(got.status, 'ok');
  assert.equal(got.history['2026_1'].João.nota, 7);
  assert.equal(got.history['2026_2'].João.nota, 9);
  assert.equal(got.history['2026_2'].Clarice.nota, 7);
  assert.equal(got.history['2026_2'].Bruno, undefined);
  assert.equal(got.history['2026_1'].Eva, undefined);
  assert.equal(got.defaults.João.nota, 9);
  assert.equal(got.defaults.João.source, '2026_2');
  assert.equal(got.defaults.Bruno.nota, 6);
  assert.equal(got.defaults.Bruno.source, '2026_1');
  assert.equal(got.defaults.Clarice.pos, 'G');
  assert.equal(got.defaults.Eva, undefined);
  assert.equal(got.defaults.Ana, undefined);
  assert.equal(writes.length, 0);
  assert.ok(accessed.some(u => u.includes(IDS.old1)));
  assert.ok(accessed.some(u => u.includes(IDS.old2)));
  assert.ok(!accessed.some(u => u.includes(IDS.target)));
});

test('não revela votos de terceiros e não inventa defaults', () => {
  const { ctx, writes } = makeEnvironment();
  const got = ctx.getHistoryWithDefaults_('Eva');
  assert.equal(got.history['2026_1'].João.nota, 8);
  assert.equal(got.history['2026_2'].João, undefined);
  assert.equal(got.defaults.João.source, '2026_1');
  assert.equal(got.defaults.Clarice, undefined);
  assert.equal(writes.length, 0);
});

test('registros finalizados em 2026_2 não bloqueiam nem contam em 2027_1', () => {
  const { ctx, writes } = makeEnvironment();
  const ss = ctx.SpreadsheetApp.openByUrl('https://docs.google.com/spreadsheets/d/' + IDS.target + '/edit');
  const control = ss.getSheetByName('Controle');
  assert.equal(ctx.findControleRow_(control, ctx.nameKey_('Ana')), -1);
  assert.equal(ctx.countCurrentRoundVotes_(), 0);
  assert.equal(writes.length, 0);
});

test('consulta visual é somente leitura, sem sobrescrever notas atuais', () => {
  assert.match(preview, /Minhas notas anteriores/);
  assert.match(preview, /2026_2 — última avaliação/);
  assert.match(preview, /2026_1 — primeira avaliação/);
  assert.match(preview, /Ocultar histórico/);
  assert.match(preview, /action:'getHistory'/);
  const h = preview.match(/function setHistoryEdition\([\s\S]*?(?=  function selectPos\()/);
  assert.ok(h, 'Função de consulta não encontrada');
  assert.doesNotMatch(h[0], /applyState\s*\(|scheduleDraftSave\s*\(|apiPost\s*\(/);
  assert.match(preview, /refreshHistoricalCards\(\)/);
  assert.match(preview, /latestDefaults/);
});

test('token de sessão é obrigatório e vinculado ao avaliador', () => {
  const { ctx } = makeEnvironment();
  assert.throws(() => ctx.validateSessionOrThrow_('Ana', 'sem-token'), /Sessão expirada/);
  assert.match(backend, /data\.action === 'getHistory'/);
  const authSection = backend.slice(
    backend.indexOf("if (data.action === 'auth')"),
    backend.indexOf("storeRequestResult_(requestId, result);")
  );
  assert.ok(authSection.indexOf('validateSessionOrThrow_') <
    authSection.indexOf("data.action === 'getHistory'"),
    'Endpoint getHistory precisa vir depois da validação de sessão');
});

test('histórico é somente leitura e não altera nem ranking nem planilhas originais', () => {
  const { ctx, writes } = makeEnvironment();
  ctx.getHistoryWithDefaults_('Ana');
  ctx.getHistoryWithDefaults_('Bruno');
  assert.equal(writes.length, 0);
  assert.doesNotMatch(backend.match(/function getHistoryWithDefaults_([\s\S]*?)(?=\/\/ ─+[\r\n]+\/\/ Rascunho)/)[0],
    /appendRow\(|setValues\(|deleteRow\(|clearContents\(/);
});

function performPost(ctx, action, evaluator, extra = {}) {
  return JSON.parse(ctx.doPost({
    parameter: { payload: JSON.stringify({
      action, avaliador: evaluator,
      requestId: 'read_only_test_' + crypto.randomUUID(),
      ...extra
    }) }
  }).text);
}

test('modo de validação começa desativado e não expõe histórico sem autorização', () => {
  const { ctx, writes, accessed } = makeEnvironment();
  assert.equal(ctx.getPublicCollectionState2027_1_().validacaoLeituraAtiva, false);
  const forbidden = performPost(ctx, 'authPreview', 'Ana', { codigo: '1234' });
  assert.equal(forbidden.status, 'erro');
  assert.match(forbidden.message, /não autorizada|não autorizado/);
  assert.equal(writes.length, 0);
  assert.equal(accessed.length, 0);
});

test('validação autenticada permite histórico próprio sem gravar em nenhuma das quatro planilhas', () => {
  const { ctx, writes, accessed, values } = makeEnvironment();
  values.set(ctx.CONFIG_2027_1.READONLY_VALIDATION_PROPERTY, 'sim');
  assert.equal(ctx.getCollectionState2027_1_().estado, 'preparacao');
  assert.equal(ctx.getPublicCollectionState2027_1_().validacaoLeituraAtiva, true);

  const auth = performPost(ctx, 'authPreview', 'Ana', { codigo: '1234', createIfMissing: false });
  assert.equal(auth.status, 'ok');
  assert.equal(auth.scope, 'historico_2027_1');
  assert.ok(auth.sessionToken);
  const result = performPost(ctx, 'getHistoryPreview', 'Ana', { sessionToken: auth.sessionToken });
  assert.equal(result.status, 'ok');
  assert.equal(result.scope, 'historico_2027_1');
  assert.equal(result.history['2026_2'].João.nota, 9);
  assert.equal(result.history['2026_1'].Bruno.nota, 6);
  assert.equal(result.defaults.Bruno.source, '2026_1');
  assert.equal(result.defaults.João.source, '2026_2');
  assert.equal(result.athletes.length, 5);
  assert.ok(accessed.some(x => x.includes(IDS.target)));
  assert.ok(accessed.some(x => x.includes(IDS.old1)));
  assert.ok(accessed.some(x => x.includes(IDS.old2)));
  assert.ok(accessed.some(x => x.includes(IDS.current)));
  assert.equal(writes.length, 0);
  assert.throws(() => ctx.validateSessionOrThrow_('Ana', auth.sessionToken), /Sessão expirada/);
});

test('sessão de consulta não permite consultar histórico de outro avaliador', () => {
  const { ctx, values, writes } = makeEnvironment();
  values.set(ctx.CONFIG_2027_1.READONLY_VALIDATION_PROPERTY, 'sim');
  const auth = performPost(ctx, 'authPreview', 'Ana', { codigo: '1234' });
  assert.equal(auth.status, 'ok');
  const wrongName = performPost(ctx, 'getHistoryPreview', 'Bruno', { sessionToken: auth.sessionToken });
  assert.equal(wrongName.status, 'erro');
  assert.match(wrongName.message, /não corresponde/);
  const noToken = performPost(ctx, 'getHistoryPreview', 'Ana');
  assert.equal(noToken.status, 'erro');
  const badToken = performPost(ctx, 'getHistoryPreview', 'Ana', { sessionToken: 'aleatorio' });
  assert.equal(badToken.status, 'erro');
  assert.equal(writes.length, 0);
});

test('validação não permite senha incorreta, credencial desativada ou criação de nova credencial', () => {
  const { ctx, values, writes } = makeEnvironment();
  values.set(ctx.CONFIG_2027_1.READONLY_VALIDATION_PROPERTY, 'sim');
  assert.match(performPost(ctx, 'authPreview', 'Ana', { codigo: '4321' }).message, /incorreto/);
  assert.match(performPost(ctx, 'authPreview', 'Bruno', { codigo: '9876' }).message, /desativada/);
  assert.match(performPost(ctx, 'authPreview', 'Eva', { codigo: '1234' }).message, /não cadastrada/);
  assert.match(performPost(ctx, 'authPreview', 'Ana',
    { codigo: '1234', createIfMissing: true }).message, /somente para credenciais/);
  assert.equal(writes.length, 0);
});

test('nenhuma ação operacional é autorizada durante validação, nem com token de consulta', () => {
  const { ctx, writes, values } = makeEnvironment();
  values.set(ctx.CONFIG_2027_1.READONLY_VALIDATION_PROPERTY, 'sim');
  const auth = performPost(ctx, 'authPreview', 'Ana', { codigo: '1234' });
  assert.equal(auth.status, 'ok');
  for (const action of ['auth', 'checkFinalized', 'getDraft', 'getDefaults',
    'getHistory', 'saveDraft', 'clearDraft', 'submitVotes']) {
    const response = performPost(ctx, action, 'Ana', {
      sessionToken: auth.sessionToken,
      codigo: '1234',
      state: { João: { nota: 9 } },
      submissionId: 'submission_123456789012345',
      votos: [{ atleta: 'João', posicao: 'A', nota: 9, velocidade: 4, movimentacao: 5 }]
    });
    assert.equal(response.status, 'erro', action);
    assert.match(response.message, /não está aberta/, action);
  }
  assert.equal(writes.length, 0);
  assert.equal(ctx.getCollectionState2027_1_().estado, 'preparacao');
});

test('a validação é automaticamente recusada quando a coleta não estiver em preparação', () => {
  const { ctx, writes, values } = makeEnvironment();
  values.set(ctx.CONFIG_2027_1.READONLY_VALIDATION_PROPERTY, 'sim');
  for (const state of ['aberta', 'encerrando', 'encerrada', 'erro']) {
    values.set(ctx.CONFIG_2027_1.COLLECTION_STATE_PROPERTY, state);
    assert.equal(ctx.getPublicCollectionState2027_1_().validacaoLeituraAtiva, false);
    const result = performPost(ctx, 'authPreview', 'Ana', { codigo: '1234' });
    assert.equal(result.status, 'erro');
  }
  assert.equal(writes.length, 0);
});

test('página de validação não contém operações de escrita nem controles de avaliação', () => {
  assert.match(readOnlyPage, /VALIDAÇÃO CONTROLADA/);
  assert.match(readOnlyPage, /COLE_AQUI_URL_NOVA_IMPLANTACAO_2027_1/);
  assert.match(readOnlyPage, /action: 'authPreview'/);
  assert.match(readOnlyPage, /action: 'getHistoryPreview'/);
  assert.match(readOnlyPage, /validacaoLeituraAtiva/);
  assert.doesNotMatch(readOnlyPage, /action:\s*['"](?:auth|saveDraft|clearDraft|submitVotes)['"]/);
  assert.doesNotMatch(readOnlyPage, /onclick=['"](?:saveDraft|executeSubmit)/);
  assert.doesNotMatch(readOnlyPage, /AKfycbxftw_r_sSRHhdUebWZ/);
  assert.match(readOnlyPage, /2026_1/);
  assert.match(readOnlyPage, /2026_2/);
});


test('piloto começa desativado e requer um único avaliador autorizado no cadastro 2027', () => {
  const { ctx, writes, values } = makeEnvironment();
  assert.equal(ctx.getPublicCollectionState2027_1_().pilotoAtivo, false);
  assert.throws(() => ctx.iniciarPiloto2027_1(), /exatamente um avaliador/);
  values.set(ctx.CONFIG_2027_1.PILOT_EVALUATORS_PROPERTY, 'Pessoa inexistente');
  assert.throws(() => ctx.iniciarPiloto2027_1(), /não consta na lista oficial/);
  values.set(ctx.CONFIG_2027_1.PILOT_EVALUATORS_PROPERTY, 'Ana; Bruno');
  assert.throws(() => ctx.iniciarPiloto2027_1(), /exatamente um avaliador/);
  assert.equal(ctx.getCollectionState2027_1_().estado, 'preparacao');
  assert.equal(writes.length, 0);
});

test('piloto permite somente o avaliador cadastrado e preserva bloqueio dos demais', () => {
  const { ctx, writes, values, accessed } = makeEnvironment();
  values.set(ctx.CONFIG_2027_1.PILOT_EVALUATORS_PROPERTY, 'Ána');
  const state = ctx.iniciarPiloto2027_1();
  assert.equal(state.estado, 'piloto');
  assert.equal(state.aberta, false);
  assert.equal(state.pilotoAtivo, true);
  assert.equal(ctx.getPublicCollectionState2027_1_().pilotoAtivo, true);
  assert.equal(ctx.getPublicCollectionState2027_1_().aberta, false);
  assert.doesNotThrow(() => ctx.assertCollectionOpen2027_1_('votar'));
  assert.doesNotThrow(() => ctx.assertPilotEvaluatorAuthorized2027_1_('ana'));
  assert.throws(() => ctx.assertPilotEvaluatorAuthorized2027_1_('bruno'),
    /não foi autorizado/);

  // Negação ocorre antes de qualquer abertura de aba ou tentativa de escrita.
  const blocked = performPost(ctx, 'auth', 'Bruno', {
    codigo: '9876', createIfMissing: false
  });
  assert.equal(blocked.status, 'erro');
  assert.match(blocked.message, /piloto restrito/);
  assert.equal(writes.length, 0);
  assert.equal(accessed.filter(x => x.includes(IDS.target)).length, 0);

  // Limpa a lista no meio do piloto: a liberação falha fechada.
  values.delete(ctx.CONFIG_2027_1.PILOT_EVALUATORS_PROPERTY);
  assert.throws(() => ctx.assertPilotEvaluatorAuthorized2027_1_('ana'),
    /não foi autorizado/);
});

test('piloto não libera acesso público nem permite encerrar a votação', () => {
  const { ctx, values, writes } = makeEnvironment();
  values.set(ctx.CONFIG_2027_1.PILOT_EVALUATORS_PROPERTY, 'Ana');
  ctx.iniciarPiloto2027_1();
  assert.equal(ctx.getCollectionState2027_1_().estado, 'piloto');
  assert.throws(() => ctx.encerrarVotacao2027_1(), /encerramento só é permitido/);
  assert.equal(ctx.getCollectionState2027_1_().estado, 'piloto');
  assert.equal(writes.length, 0);
  const paused = ctx.suspenderPiloto2027_1();
  assert.equal(paused.estado, 'preparacao');
  assert.equal(paused.aberta, false);
  assert.equal(ctx.getPublicCollectionState2027_1_().pilotoAtivo, false);
  assert.throws(() => ctx.assertCollectionOpen2027_1_('votar'), /não está aberta/);
});

test('página completa 2027.1 admite piloto e informa votação restrita e real', () => {
  assert.match(preview, /state\.estado === 'piloto' && state\.pilotoAtivo === true/);
  assert.match(preview, /PILOTO RESTRITO/);
  assert.match(preview, /votos registrados são reais/);
  assert.match(preview, /action:'submitVotes'/);
  assert.match(preview, /action:'saveDraft'/);
  assert.match(preview, /action:'getHistory'/);
  assert.match(preview, /COLE_AQUI_URL_NOVA_IMPLANTACAO_2027_1/);
});
