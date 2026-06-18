/**
 * Apps Script — AvaliacaoAtletas 2026.2
 *
 * Contrato operacional:
 * - Fonte única de nomes e notas-base: aba "Notas pelada" da planilha Controle Pelada - 2º Semestre - 2026.
 * - Defaults individuais: aba "Respostas" da planilha AvaliacaoAtletas_2026_1.
 * - Escrita operacional: planilha AvaliacaoAtletas_2026_2.
 * - Fotos: pasta do Google Drive informada no contrato operacional.
 * - O envio final salva apenas votos, controle e rascunho. Rotinas pesadas devem ser executadas manualmente no encerramento.
 * - GET aceita JSONP via parâmetro callback para evitar bloqueio CORS em páginas HTML externas ao domínio do Apps Script.
 */

var CONFIG_2026_2 = {
  RODADA: '2026_2',
  URL_NOTAS_ATUAIS: 'https://docs.google.com/spreadsheets/d/1XS8kSPTD7H7uc7_fbQs4THWW7OuFT9FcjsA8rY1nHIs/edit?usp=sharing',
  URL_AVALIACAO_2026_1: 'https://docs.google.com/spreadsheets/d/1C_E1trL849jJfosEDLSSmxjEQmMjZJZfOE4XyC2VSfw/edit?usp=sharing',
  URL_AVALIACAO_2026_2: 'https://docs.google.com/spreadsheets/d/1l1kXDCVGEc5eQxW-FzTZ3jzvLVBH5oNqIo89D6uY9DM/edit?usp=sharing',
  DRIVE_FOTOS_FOLDER_ID: '1uzeq_dGaWvE-KaUhy67QQD8uzASVB0m_',
  ABA_NOTAS: 'Notas pelada',
  ABA_RESPOSTAS: 'Respostas',
  ABA_CONTROLE: 'Controle',
  ABA_RASCUNHO: 'Rascunho',
  ABA_RANKING: 'Ranking',
  MAX_VOTOS_POR_ENVIO: 300,
  ARQUIVO_XLSX: 'AvaliacaoAtletas_2026_2.xlsx'
};

var POSICOES_VALIDAS_2026_2 = { D: true, M: true, A: true, G: true };
var JSONP_CALLBACK_ = '';

function doGet(e) {
  try {
    if (!e || !e.parameter) return json_({ error: 'Parâmetros ausentes.' });
    var p = e.parameter;
    JSONP_CALLBACK_ = p.callback || '';

    if (p.ping !== undefined) return json_({ ok: true, rodada: CONFIG_2026_2.RODADA });
    if (p.athletes !== undefined) return json_({ athletes: publicAthletes_() });
    if (p.count !== undefined) return json_({ count: countCurrentRoundVotes_() });

    if (p.check !== undefined) {
      var evaluatorKey = nameKey_(p.check || '');
      if (!evaluatorKey) return json_({ exists: false });
      var ss = getOperationalSpreadsheet_();
      var controle = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);
      return json_({ exists: findControleRow_(controle, evaluatorKey) > 0 });
    }

    if (p.draft !== undefined) {
      var draftName = p.draft || '';
      return json_(getDraft_(draftName));
    }

    if (p.defaults !== undefined) {
      var evaluator = p.defaults || '';
      return json_({ defaults: getDefaultsFromFirstRound_(evaluator) });
    }

    return json_({ error: 'Parâmetro não reconhecido.' });
  } catch (err) {
    Logger.log('doGet erro: ' + err.message);
    return json_({ error: err.message || String(err) });
  }
}

function doPost(e) {
  JSONP_CALLBACK_ = '';

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    var data = parsePostData_(e);
    var avaliadorRaw = String(data.avaliador || '').trim();
    var avaliadorKey = nameKey_(avaliadorRaw);
    if (!avaliadorKey) return json_({ status: 'erro', message: 'Nome do avaliador ausente.' });

    var ss = getOperationalSpreadsheet_();
    ensureOperationalStructure_(ss);

    if (data.action === 'saveDraft') return saveDraft_(ss, avaliadorRaw, avaliadorKey, data.state || {});
    if (data.action === 'clearDraft') {
      deleteDraftRow_(ss, avaliadorKey);
      return json_({ status: 'sucesso' });
    }

    return submitVotes_(ss, avaliadorRaw, avaliadorKey, data.votos || []);
  } catch (err) {
    Logger.log('doPost erro: ' + err.message);
    return json_({ status: 'erro', message: err.message || String(err) });
  } finally {
    lock.releaseLock();
  }
}

// ─────────────────────────────────────────────────────────────
// Endpoints de leitura
// ─────────────────────────────────────────────────────────────

function publicAthletes_() {
  var athletes = readCurrentAthletes_();
  var photoMap = getDrivePhotoMap_();

  return athletes.map(function(a) {
    return {
      nome: a.nome,
      posicao: a.posicao,
      nota: a.nota,
      velocidade: a.velocidade,
      movimentacao: a.movimentacao,
      isGoleiro: a.posicao === 'G',
      fotoUrl: photoMap[a.key] || ''
    };
  });
}

function readCurrentAthletes_() {
  var ss = SpreadsheetApp.openByUrl(CONFIG_2026_2.URL_NOTAS_ATUAIS);
  var sheet = ss.getSheetByName(CONFIG_2026_2.ABA_NOTAS);
  if (!sheet) throw new Error('Aba "' + CONFIG_2026_2.ABA_NOTAS + '" não encontrada na planilha de notas atuais.');

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  var header = values[0];
  var idxNome = headerIndex_(header, ['nome', 'atleta', 'jogador']);
  var idxPos = headerIndex_(header, ['posicao', 'posição', 'pos']);
  var idxNota = headerIndex_(header, ['nota', 'nota tecnica', 'técnica', 'tecnica']);
  var idxVel = headerIndex_(header, ['velocidade', 'vel']);
  var idxMov = headerIndex_(header, ['movimentacao', 'movimentação', 'mov']);

  if (idxNome < 0) throw new Error('Coluna Nome não encontrada na aba Notas pelada.');

  var seen = {};
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var nome = String(row[idxNome] || '').trim();
    if (!nome) continue;

    var key = nameKey_(nome);
    if (!key || seen[key]) continue;
    seen[key] = true;

    var posicao = normalizarPosicao_(idxPos >= 0 ? row[idxPos] : '');
    out.push({
      nome: nome,
      key: key,
      posicao: posicao,
      nota: idxNota >= 0 ? clampInt_(row[idxNota], 0, 10) : 0,
      velocidade: idxVel >= 0 ? clampInt_(row[idxVel], 0, 5) : 0,
      movimentacao: idxMov >= 0 ? clampInt_(row[idxMov], 0, 5) : 0
    });
  }
  return out;
}

function getDrivePhotoMap_() {
  var cache = CacheService.getScriptCache();
  var cacheKey = 'drivePhotoMap_' + CONFIG_2026_2.RODADA;
  var cached = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); }
    catch (err) { Logger.log('Cache de fotos inválido: ' + err.message); }
  }

  var map = {};
  try {
    var folder = DriveApp.getFolderById(CONFIG_2026_2.DRIVE_FOTOS_FOLDER_ID);
    var files = folder.getFiles();
    while (files.hasNext()) {
      var file = files.next();
      var mime = String(file.getMimeType() || '');
      if (mime.indexOf('image/') !== 0) continue;

      var baseName = String(file.getName() || '').replace(/\.[^.]+$/, '').trim();
      var key = nameKey_(baseName);
      if (!key) continue;

      map[key] = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(file.getId()) + '&sz=w240';
    }
    cache.put(cacheKey, JSON.stringify(map), 21600);
  } catch (err) {
    Logger.log('Falha ao mapear fotos do Drive: ' + err.message);
  }
  return map;
}

function getDefaultsFromFirstRound_(avaliadorRaw) {
  var evaluatorKey = nameKey_(avaliadorRaw);
  if (!evaluatorKey) return {};

  var currentAthletes = readCurrentAthletes_();
  var currentByKey = {};
  for (var a = 0; a < currentAthletes.length; a++) currentByKey[currentAthletes[a].key] = currentAthletes[a];

  var ss = SpreadsheetApp.openByUrl(CONFIG_2026_2.URL_AVALIACAO_2026_1);
  var sheet = ss.getSheetByName(CONFIG_2026_2.ABA_RESPOSTAS);
  if (!sheet) return {};

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return {};

  var header = values[0];
  var idxAval = headerIndex_(header, ['avaliador']);
  var idxAtleta = headerIndex_(header, ['atleta_avaliado', 'atleta', 'jogador']);
  var idxPos = headerIndex_(header, ['posicao', 'posição', 'pos']);
  var idxNota = headerIndex_(header, ['nota', 'nota tecnica', 'técnica', 'tecnica']);
  var idxVel = headerIndex_(header, ['velocidade', 'vel']);
  var idxMov = headerIndex_(header, ['movimentacao', 'movimentação', 'mov']);

  if (idxAval < 0 || idxAtleta < 0) return {};

  var defaults = {};
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (nameKey_(row[idxAval]) !== evaluatorKey) continue;

    var athleteKey = nameKey_(row[idxAtleta]);
    var athlete = currentByKey[athleteKey];
    if (!athlete) continue;

    var nota = idxNota >= 0 ? clampInt_(row[idxNota], 0, 10) : 0;
    var vel = idxVel >= 0 ? clampInt_(row[idxVel], 0, 5) : 0;
    var mov = idxMov >= 0 ? clampInt_(row[idxMov], 0, 5) : 0;
    if (nota <= 0 || vel <= 0 || mov <= 0) continue;

    defaults[athlete.nome] = {
      pos: normalizarPosicao_(idxPos >= 0 ? row[idxPos] : athlete.posicao) || athlete.posicao,
      nota: nota,
      notaTouched: 'true',
      vel: vel,
      velTouched: 'true',
      mov: mov,
      movTouched: 'true',
      source: CONFIG_2026_2.URL_AVALIACAO_2026_1
    };
  }

  return defaults;
}

// ─────────────────────────────────────────────────────────────
// Rascunho e envio
// ─────────────────────────────────────────────────────────────

function getDraft_(avaliadorRaw) {
  var evaluatorKey = nameKey_(avaliadorRaw);
  if (!evaluatorKey) return { draft: null };
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RASCUNHO);
  var row = findDraftRow_(sheet, evaluatorKey);
  if (row < 1) return { draft: null };

  var values = sheet.getRange(row, 1, 1, 4).getValues()[0];
  try {
    return { draft: JSON.parse(values[2] || '{}'), savedAt: toIsoString_(values[0]) };
  } catch (err) {
    return { draft: null };
  }
}

function saveDraft_(ss, avaliadorRaw, avaliadorKey, state) {
  var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RASCUNHO);
  var row = findDraftRow_(sheet, avaliadorKey);
  var ts = new Date();
  var serialized = JSON.stringify(state || {});
  var values = [[ts, String(avaliadorRaw || '').trim(), serialized, CONFIG_2026_2.RODADA]];

  if (row > 0) sheet.getRange(row, 1, 1, 4).setValues(values);
  else sheet.appendRow(values[0]);

  return json_({ status: 'sucesso', savedAt: toIsoString_(ts) });
}

function submitVotes_(ss, avaliadorRaw, avaliadorKey, votos) {
  var sheetRespostas = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RESPOSTAS);
  var sheetControle = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);

  if (findControleRow_(sheetControle, avaliadorKey) > 0) {
    return json_({ status: 'erro', message: 'Você já enviou seus votos nesta rodada.' });
  }

  if (!Array.isArray(votos)) votos = [];
  if (votos.length > CONFIG_2026_2.MAX_VOTOS_POR_ENVIO) {
    return json_({ status: 'erro', message: 'Quantidade de votos acima do limite permitido.' });
  }

  var athletes = readCurrentAthletes_();
  var allowed = {};
  for (var a = 0; a < athletes.length; a++) allowed[athletes[a].key] = athletes[a];

  var ts = new Date();
  var avaliadorLabel = String(avaliadorRaw || '').trim();
  var rows = [];

  for (var i = 0; i < votos.length; i++) {
    var v = votos[i] || {};
    var athleteKey = nameKey_(v.atleta);
    var athlete = allowed[athleteKey];
    if (!athlete) continue;
    if (athleteKey === avaliadorKey) continue;

    var posicao = normalizarPosicao_(v.posicao) || athlete.posicao;
    if (!POSICOES_VALIDAS_2026_2[posicao]) continue;

    var nota = clampInt_(v.nota, 0, 10);
    var velocidade = clampInt_(v.velocidade, 0, 5);
    var movimentacao = clampInt_(v.movimentacao, 0, 5);
    if (nota <= 0 || velocidade <= 0 || movimentacao <= 0) continue;

    rows.push([ts, avaliadorLabel, athlete.nome, posicao, nota, velocidade, movimentacao, CONFIG_2026_2.RODADA]);
  }

  if (rows.length === 0) {
    return json_({ status: 'erro', message: 'Nenhum voto válido foi recebido.' });
  }

  var start = sheetRespostas.getLastRow() + 1;
  sheetRespostas.getRange(start, 1, rows.length, 8).setValues(rows);
  sheetControle.appendRow([ts, avaliadorLabel, 'Finalizado', CONFIG_2026_2.RODADA]);
  deleteDraftRow_(ss, avaliadorKey);

  // Intencionalmente não executa ranking/outliers/BT/comparativos no submit.
  // Essas rotinas ficam para o encerramento da votação.
  return json_({ status: 'sucesso', savedAt: toIsoString_(ts), votosValidos: rows.length });
}

// ─────────────────────────────────────────────────────────────
// Rotinas manuais de encerramento
// ─────────────────────────────────────────────────────────────

function prepararPlanilhaOperacional2026_2() {
  var ss = getOperationalSpreadsheet_();
  ensureOperationalStructure_(ss);
  Logger.log('Estrutura operacional 2026.2 verificada.');
}

function encerrarVotacao2026_2() {
  var ss = getOperationalSpreadsheet_();
  ensureOperationalStructure_(ss);
  recalcularRanking2026_2_();
  exportarPlanilhaXlsx2026_2();
  Logger.log('Encerramento 2026.2 concluído.');
}

function recalcularRanking2026_2_() {
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RESPOSTAS);
  var data = sheet.getDataRange().getValues();
  var grouped = {};

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (String(row[7] || '') !== CONFIG_2026_2.RODADA) continue;
    var atleta = String(row[2] || '').trim();
    if (!atleta) continue;
    if (!grouped[atleta]) grouped[atleta] = { pos: [], nota: [], vel: [], mov: [] };
    grouped[atleta].pos.push(normalizarPosicao_(row[3]));
    grouped[atleta].nota.push(clampInt_(row[4], 0, 10));
    grouped[atleta].vel.push(clampInt_(row[5], 0, 5));
    grouped[atleta].mov.push(clampInt_(row[6], 0, 5));
  }

  var header = [
    'Atleta', 'Nº Votos', 'Posição (Moda)',
    'Média Técnica', 'Média Velocidade', 'Média Movimentação',
    'Mediana Técnica', 'Mediana Velocidade', 'Mediana Movimentação',
    'Moda Técnica', 'Moda Velocidade', 'Moda Movimentação',
    'CV Técnica (%)', 'CV Velocidade (%)', 'CV Movimentação (%)'
  ];
  var rows = [header];
  var names = Object.keys(grouped).sort();

  for (var n = 0; n < names.length; n++) {
    var name = names[n];
    var g = grouped[name];
    rows.push([
      name,
      g.nota.length,
      modePos_(g.pos),
      round2_(avg_(g.nota)), round2_(avg_(g.vel)), round2_(avg_(g.mov)),
      round2_(median_(g.nota)), round2_(median_(g.vel)), round2_(median_(g.mov)),
      modeNum_(g.nota), modeNum_(g.vel), modeNum_(g.mov),
      round2_(cv_(g.nota)), round2_(cv_(g.vel)), round2_(cv_(g.mov))
    ]);
  }

  if (rows.length > 1) rows = [rows[0]].concat(rows.slice(1).sort(function(a, b) { return b[6] - a[6]; }));

  var out = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RANKING);
  out.clearContents();
  out.getRange(1, 1, rows.length, header.length).setValues(rows);
  if (rows.length > 1) out.getRange(2, 4, rows.length - 1, 12).setNumberFormat('0.00');
}

function exportarPlanilhaXlsx2026_2() {
  var ss = getOperationalSpreadsheet_();
  var fileId = ss.getId();
  var url = 'https://www.googleapis.com/drive/v3/files/' + fileId + '/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var response = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  var code = response.getResponseCode();
  if (code < 200 || code >= 300) throw new Error('Falha ao exportar XLSX. HTTP ' + code + ': ' + response.getContentText());
  var blob = response.getBlob().setName(CONFIG_2026_2.ARQUIVO_XLSX);
  var file = DriveApp.createFile(blob);
  Logger.log('Arquivo XLSX criado: ' + file.getUrl());
  return file.getUrl();
}

// ─────────────────────────────────────────────────────────────
// Estrutura das abas
// ─────────────────────────────────────────────────────────────

function getOperationalSpreadsheet_() {
  return SpreadsheetApp.openByUrl(CONFIG_2026_2.URL_AVALIACAO_2026_2);
}

function ensureOperationalStructure_(ss) {
  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RESPOSTAS);
  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);
  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RASCUNHO);
  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RANKING);
}

function ensureOperationalSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);

  var headers = null;
  if (name === CONFIG_2026_2.ABA_RESPOSTAS) {
    headers = ['timestamp', 'avaliador', 'atleta_avaliado', 'posicao', 'nota', 'velocidade', 'movimentacao', 'rodada'];
  } else if (name === CONFIG_2026_2.ABA_CONTROLE) {
    headers = ['timestamp', 'avaliador', 'status', 'rodada'];
  } else if (name === CONFIG_2026_2.ABA_RASCUNHO) {
    headers = ['timestamp', 'avaliador', 'draft_json', 'rodada'];
  } else if (name === CONFIG_2026_2.ABA_RANKING) {
    headers = ['Atleta', 'Nº Votos', 'Posição (Moda)', 'Média Técnica', 'Média Velocidade', 'Média Movimentação', 'Mediana Técnica', 'Mediana Velocidade', 'Mediana Movimentação', 'Moda Técnica', 'Moda Velocidade', 'Moda Movimentação', 'CV Técnica (%)', 'CV Velocidade (%)', 'CV Movimentação (%)'];
  }

  if (headers) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  return sheet;
}

function findControleRow_(sheet, evaluatorKey) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var values = sheet.getRange(2, 1, last - 1, 4).getValues();
  for (var i = 0; i < values.length; i++) {
    if (nameKey_(values[i][1]) === evaluatorKey && String(values[i][3] || '') === CONFIG_2026_2.RODADA) return i + 2;
  }
  return -1;
}

function findDraftRow_(sheet, evaluatorKey) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var values = sheet.getRange(2, 1, last - 1, 4).getValues();
  for (var i = 0; i < values.length; i++) {
    if (nameKey_(values[i][1]) === evaluatorKey && String(values[i][3] || '') === CONFIG_2026_2.RODADA) return i + 2;
  }
  return -1;
}

function deleteDraftRow_(ss, evaluatorKey) {
  var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RASCUNHO);
  var row = findDraftRow_(sheet, evaluatorKey);
  if (row > 0) sheet.deleteRow(row);
}

function countCurrentRoundVotes_() {
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var values = sheet.getRange(2, 1, last - 1, 4).getValues();
  var count = 0;
  for (var i = 0; i < values.length; i++) if (String(values[i][3] || '') === CONFIG_2026_2.RODADA) count++;
  return count;
}

// ─────────────────────────────────────────────────────────────
// Utilitários
// ─────────────────────────────────────────────────────────────

function parsePostData_(e) {
  if (e && e.postData && e.postData.contents) {
    try { return JSON.parse(e.postData.contents); }
    catch (err) { throw new Error('JSON inválido no corpo da requisição.'); }
  }
  return (e && e.parameter) ? e.parameter : {};
}

function json_(obj) {
  var payload = JSON.stringify(obj);

  if (JSONP_CALLBACK_) {
    var callback = String(JSONP_CALLBACK_).replace(/[^\w.$]/g, '');
    if (callback) {
      return ContentService
        .createTextOutput(callback + '(' + payload + ');')
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
  }

  return ContentService
    .createTextOutput(payload)
    .setMimeType(ContentService.MimeType.JSON);
}

function toIsoString_(v) {
  var d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}

function normalizeText_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
  if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return s.replace(/\s+/g, ' ').trim();
}

function nameKey_(v) {
  var s = normalizeText_(v);
  if (!s) return '';
  s = s.replace(/\(goleiro\)/g, '').replace(/goleiro/g, '').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();

  // Aliases entre primeira rodada e planilha atual.
  if (s === 'joao vitor baju' || s === 'baju') return 'baju';
  if (s === 'joao marcelo' || s === 'jm') return 'joao marcelo';
  if (s === 'matheus goleiro' || s === 'matheus batalha' || s === 'matheus batalha matheus') return 'matheus goleiro';

  return s;
}

function headerIndex_(header, candidates) {
  var normalizedCandidates = candidates.map(function(c) { return normalizeText_(c); });
  for (var i = 0; i < header.length; i++) {
    var h = normalizeText_(header[i]);
    for (var c = 0; c < normalizedCandidates.length; c++) {
      if (h === normalizedCandidates[c]) return i;
    }
  }
  return -1;
}

function normalizarPosicao_(pos) {
  var s = normalizeText_(pos);
  if (!s) return '';
  if (s === 'd' || s === 'def' || s === 'defesa' || s === 'defensor' || s === 'zagueiro') return 'D';
  if (s === 'm' || s === 'mei' || s === 'meia' || s === 'meio' || s === 'meio campo' || s === 'meiocampo') return 'M';
  if (s === 'a' || s === 'ata' || s === 'atacante' || s === 'ataque') return 'A';
  if (s === 'g' || s === 'gol' || s === 'goleiro') return 'G';
  var c = s.charAt(0).toUpperCase();
  return POSICOES_VALIDAS_2026_2[c] ? c : '';
}

function parseNumber_(v) {
  if (v === null || v === undefined || v === '') return NaN;
  if (typeof v === 'number') return v;
  var s = String(v).trim().replace(/\./g, '').replace(',', '.');
  var n = Number(s);
  return isNaN(n) ? NaN : n;
}

function clampInt_(v, min, max) {
  var n = parseNumber_(v);
  if (!isFinite(n)) n = min;
  n = Math.round(n);
  return Math.max(min, Math.min(max, n));
}

function round2_(n) {
  if (typeof n !== 'number' || isNaN(n)) return 0;
  return Math.round(n * 100) / 100;
}

function avg_(arr) {
  if (!arr.length) return 0;
  var sum = 0;
  for (var i = 0; i < arr.length; i++) sum += Number(arr[i]) || 0;
  return sum / arr.length;
}

function median_(arr) {
  if (!arr.length) return 0;
  var a = arr.slice().sort(function(x, y) { return x - y; });
  var mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function modeNum_(arr) {
  if (!arr.length) return 0;
  var freq = {};
  for (var i = 0; i < arr.length; i++) freq[arr[i]] = (freq[arr[i]] || 0) + 1;
  var keys = Object.keys(freq).sort(function(a, b) { return Number(a) - Number(b); });
  var best = keys[0], bestN = -1;
  for (var k = 0; k < keys.length; k++) if (freq[keys[k]] > bestN) { best = keys[k]; bestN = freq[keys[k]]; }
  return Number(best);
}

function modePos_(arr) {
  var vals = [];
  for (var i = 0; i < arr.length; i++) {
    var p = normalizarPosicao_(arr[i]);
    if (p) vals.push(p);
  }
  if (!vals.length) return '';
  var freq = {};
  for (var j = 0; j < vals.length; j++) freq[vals[j]] = (freq[vals[j]] || 0) + 1;
  var order = ['G', 'D', 'M', 'A'];
  var best = vals[0], bestN = -1;
  for (var k = 0; k < order.length; k++) if ((freq[order[k]] || 0) > bestN) { best = order[k]; bestN = freq[order[k]] || 0; }
  return best;
}

function stddev_(arr) {
  if (arr.length < 2) return 0;
  var m = avg_(arr);
  var ss = 0;
  for (var i = 0; i < arr.length; i++) ss += Math.pow((Number(arr[i]) || 0) - m, 2);
  return Math.sqrt(ss / (arr.length - 1));
}

function cv_(arr) {
  var m = avg_(arr);
  return m === 0 ? 0 : (stddev_(arr) / m) * 100;
}
