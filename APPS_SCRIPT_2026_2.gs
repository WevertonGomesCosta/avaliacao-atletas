/**
 * Apps Script — AvaliacaoAtletas 2026.2
 *
 * Contrato operacional:
 * - Fonte única de nomes e notas-base: aba "Notas pelada" da planilha Controle Pelada - 2º Semestre - 2026.
 * - Defaults individuais: aba "Respostas" da planilha AvaliacaoAtletas_2026_1.
 * - Escrita operacional: planilha AvaliacaoAtletas_2026_2.
 * - Fotos: pasta do Google Drive informada no contrato operacional, lida dinamicamente a cada carregamento de atletas.
 * - Credenciais: código criado no primeiro acesso, armazenado como salt + SHA-256 na aba Credenciais.
 * - Sessão: token temporário em cache; endpoints sensíveis exigem token válido.
 * - Reset manual: apagar a linha do avaliador na aba Credenciais.
 * - O envio final salva apenas votos, controle e rascunho. Rotinas pesadas devem ser executadas manualmente no encerramento.
 * - GET aceita JSONP via parâmetro callback para evitar bloqueio CORS em páginas HTML externas ao domínio do Apps Script.
 */

var CONFIG_2026_2 = {
  RODADA: '2026_2',
  VERSAO_OPERACIONAL: '2026_2-2026-06-19-versionamento',
  URL_NOTAS_ATUAIS: 'https://docs.google.com/spreadsheets/d/1XS8kSPTD7H7uc7_fbQs4THWW7OuFT9FcjsA8rY1nHIs/edit?usp=sharing',
  URL_AVALIACAO_2026_1: 'https://docs.google.com/spreadsheets/d/1C_E1trL849jJfosEDLSSmxjEQmMjZJZfOE4XyC2VSfw/edit?usp=sharing',
  URL_AVALIACAO_2026_2: 'https://docs.google.com/spreadsheets/d/1l1kXDCVGEc5eQxW-FzTZ3jzvLVBH5oNqIo89D6uY9DM/edit?usp=sharing',
  DRIVE_FOTOS_FOLDER_ID: '1uzeq_dGaWvE-KaUhy67QQD8uzASVB0m_',
  ABA_NOTAS: 'Notas pelada',
  ABA_RESPOSTAS: 'Respostas',
  ABA_CONTROLE: 'Controle',
  ABA_RASCUNHO: 'Rascunho',
  ABA_RANKING: 'Ranking',
  ABA_CREDENCIAIS: 'Credenciais',
  MAX_VOTOS_POR_ENVIO: 300,
  SESSION_TTL_SECONDS: 21600,
  AUTH_RESULT_TTL_SECONDS: 300,
  ARQUIVO_XLSX: 'AvaliacaoAtletas_2026_2.xlsx'
};

var POSICOES_VALIDAS_2026_2 = { D: true, M: true, A: true, G: true };
var JSONP_CALLBACK_ = '';

function doGet(e) {
  try {
    if (!e || !e.parameter) return json_({ error: 'Parâmetros ausentes.' });
    var p = e.parameter;
    JSONP_CALLBACK_ = p.callback || '';

    if (p.ping !== undefined) return json_(versaoOperacional2026_2());
    if (p.athletes !== undefined) return json_({ athletes: publicAthletes_() });
    if (p.background !== undefined) {
      var backgroundFileName = String(p.background || 'churrasco-2025-07.jpg').trim();
      var requestedSize = String(p.size || '').trim();

      var backgroundSize = requestedSize || (
        backgroundFileName === 'background-avaliacao-atletas-2026-2.png'
          ? 'w2000'
          : 'w1600'
      );

      return json_({
        backgroundUrl: getDriveImageUrlByFileName_(backgroundFileName, backgroundSize),
        fileName: backgroundFileName,
        size: backgroundSize
      });
    }
    if (p.count !== undefined) return json_({ count: countCurrentRoundVotes_() });
    if (p.credentialStatus !== undefined) return json_(getCredentialStatus_(p.credentialStatus || ''));
    if (p.auth !== undefined) {
      var authAvaliadorRaw = String(p.avaliador || '').trim();
      var authAvaliadorKey = nameKey_(authAvaliadorRaw);
      if (!authAvaliadorKey) return json_({ status: 'erro', message: 'Nome do avaliador ausente.' });
      var authSs = getOperationalSpreadsheet_();
      ensureOperationalStructure_(authSs);
      return json_(handleAuthDirect_(authSs, authAvaliadorRaw, authAvaliadorKey, {
        codigo: p.codigo || '',
        createIfMissing: p.createIfMissing || ''
      }));
    }
    if (p.authStatus !== undefined) return json_(getAuthStatus_(p.authStatus || ''));

    if (p.check !== undefined) {
      var evaluatorKey = nameKey_(p.check || '');
      validateSessionOrThrow_(p.check || '', p.token || '');
      if (!evaluatorKey) return json_({ exists: false });
      var ss = getOperationalSpreadsheet_();
      var controle = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);
      return json_({ exists: findControleRow_(controle, evaluatorKey) > 0 });
    }

    if (p.draft !== undefined) {
      validateSessionOrThrow_(p.draft || '', p.token || '');
      var draftName = p.draft || '';
      return json_(getDraft_(draftName));
    }

    if (p.defaults !== undefined) {
      validateSessionOrThrow_(p.defaults || '', p.token || '');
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

    if (data.action === 'auth') return handleAuth_(ss, avaliadorRaw, avaliadorKey, data);

    validateSessionOrThrow_(avaliadorRaw, data.sessionToken || data.token || '');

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
// Controle de acesso
// ─────────────────────────────────────────────────────────────

function getCredentialStatus_(avaliadorRaw) {
  var key = nameKey_(avaliadorRaw);
  if (!key) return { exists: false };
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CREDENCIAIS);
  return { exists: findCredentialRow_(sheet, key) > 0 };
}

function handleAuth_(ss, avaliadorRaw, avaliadorKey, data) {
  var nonce = String(data.nonce || '').trim();
  var codigo = String(data.codigo || '');
  var createIfMissing = data.createIfMissing === true || String(data.createIfMissing) === 'true';

  if (!nonce) return json_({ status: 'erro', message: 'Nonce de autenticação ausente.' });

  try {
    if (codigo.length < 4) throw new Error('O código deve ter pelo menos 4 caracteres.');

    var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CREDENCIAIS);
    var row = findCredentialRow_(sheet, avaliadorKey);
    var now = new Date();
    var created = false;

    if (row < 1) {
      if (!createIfMissing) throw new Error('Código ainda não cadastrado para este avaliador.');
      var salt = generateToken_();
      var hash = codeHash_(salt, codigo);
      sheet.appendRow([now, avaliadorRaw, avaliadorKey, salt, hash, 'ativo', now]);
      created = true;
    } else {
      var values = sheet.getRange(row, 1, 1, 7).getValues()[0];
      var status = String(values[5] || 'ativo').toLowerCase();
      if (status !== 'ativo') throw new Error('Credencial desativada. Solicite reset ao administrador.');
      var storedSalt = String(values[3] || '');
      var storedHash = String(values[4] || '');
      var incomingHash = codeHash_(storedSalt, codigo);
      if (incomingHash !== storedHash) throw new Error('Código incorreto.');
      sheet.getRange(row, 7).setValue(now);
    }

    var sessionToken = createSession_(avaliadorRaw, avaliadorKey);
    var result = {
      status: 'ok',
      created: created,
      avaliador: avaliadorRaw,
      sessionToken: sessionToken,
      expiresInSeconds: CONFIG_2026_2.SESSION_TTL_SECONDS
    };
    storeAuthResult_(nonce, result);
    return json_(result);
  } catch (err) {
    var errorResult = { status: 'erro', message: err.message || String(err) };
    storeAuthResult_(nonce, errorResult);
    return json_(errorResult);
  }
}

function handleAuthDirect_(ss, avaliadorRaw, avaliadorKey, data) {
  var codigo = String(data.codigo || '');
  var createIfMissing = data.createIfMissing === true || String(data.createIfMissing) === 'true';

  try {
    if (codigo.length < 4) throw new Error('O código deve ter pelo menos 4 caracteres.');

    var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CREDENCIAIS);
    var row = findCredentialRow_(sheet, avaliadorKey);
    var now = new Date();
    var created = false;

    if (row < 1) {
      if (!createIfMissing) throw new Error('Código ainda não cadastrado para este avaliador.');
      var salt = generateToken_();
      var hash = codeHash_(salt, codigo);
      sheet.appendRow([now, avaliadorRaw, avaliadorKey, salt, hash, 'ativo', now]);
      created = true;
    } else {
      var values = sheet.getRange(row, 1, 1, 7).getValues()[0];
      var status = String(values[5] || 'ativo').toLowerCase();
      if (status !== 'ativo') throw new Error('Credencial desativada. Solicite reset ao administrador.');
      var storedSalt = String(values[3] || '');
      var storedHash = String(values[4] || '');
      var incomingHash = codeHash_(storedSalt, codigo);
      if (incomingHash !== storedHash) throw new Error('Código incorreto.');
      sheet.getRange(row, 7).setValue(now);
    }

    var result = {
      status: 'ok',
      created: created,
      avaliador: avaliadorRaw,
      sessionToken: createSession_(avaliadorRaw, avaliadorKey),
      expiresInSeconds: CONFIG_2026_2.SESSION_TTL_SECONDS
    };
    return result;
  } catch (err) {
    return { status: 'erro', message: err.message || String(err) };
  }
}

function getAuthStatus_(nonce) {
  nonce = String(nonce || '').trim();
  if (!nonce) return { status: 'erro', message: 'Nonce ausente.' };
  var cached = CacheService.getScriptCache().get('authResult_' + nonce);
  if (!cached) return { status: 'pending' };
  try { return JSON.parse(cached); }
  catch (err) { return { status: 'erro', message: 'Resultado de autenticação inválido.' }; }
}

function storeAuthResult_(nonce, obj) {
  CacheService.getScriptCache().put('authResult_' + nonce, JSON.stringify(obj), CONFIG_2026_2.AUTH_RESULT_TTL_SECONDS);
}

function createSession_(avaliadorRaw, avaliadorKey) {
  var token = generateToken_();
  var payload = {
    avaliador: avaliadorRaw,
    avaliadorKey: avaliadorKey,
    createdAt: new Date().toISOString()
  };
  CacheService.getScriptCache().put('session_' + token, JSON.stringify(payload), CONFIG_2026_2.SESSION_TTL_SECONDS);
  return token;
}

function validateSessionOrThrow_(avaliadorRaw, token) {
  token = String(token || '').trim();
  if (!token) throw new Error('Sessão ausente. Faça login novamente.');

  var cached = CacheService.getScriptCache().get('session_' + token);
  if (!cached) throw new Error('Sessão expirada. Faça login novamente.');

  var session;
  try { session = JSON.parse(cached); }
  catch (err) { throw new Error('Sessão inválida. Faça login novamente.'); }

  var expectedKey = nameKey_(avaliadorRaw);
  if (!expectedKey || session.avaliadorKey !== expectedKey) {
    throw new Error('Sessão não corresponde ao avaliador selecionado. Faça login novamente.');
  }

  return session;
}

function findCredentialRow_(sheet, evaluatorKey) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var values = sheet.getRange(2, 1, last - 1, 7).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][2] || '') === evaluatorKey) return i + 2;
  }
  return -1;
}

function generateToken_() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}

function codeHash_(salt, codigo) {
  var raw = String(salt || '') + '|' + String(codigo || '');
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return bytesToHex_(digest);
}

function bytesToHex_(bytes) {
  return bytes.map(function(b) {
    var v = b;
    if (v < 0) v += 256;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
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
  // Intencionalmente sem CacheService:
  // novas fotos adicionadas ou substituídas na pasta precisam aparecer no próximo carregamento da página.
  // Em caso de mais de um arquivo normalizando para o mesmo nome, usa o mais recentemente atualizado.
  var map = {};
  var updatedByKey = {};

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

      var updated = file.getLastUpdated ? file.getLastUpdated() : null;
      var updatedMs = updated && updated.getTime ? updated.getTime() : 0;

      if (map[key] && updatedByKey[key] > updatedMs) continue;

      updatedByKey[key] = updatedMs;
      map[key] = 'https://drive.google.com/thumbnail?id=' +
        encodeURIComponent(file.getId()) +
        '&sz=w240&v=' +
        encodeURIComponent(String(updatedMs));
    }
  } catch (err) {
    Logger.log('Falha ao mapear fotos do Drive: ' + err.message);
  }

  return map;
}


function findDriveImageFileByBaseName_(baseName) {
  var targetKey = nameKey_(String(baseName || '').replace(/\.[^.]+$/, '').trim());
  if (!targetKey) return null;

  var folder = DriveApp.getFolderById(CONFIG_2026_2.DRIVE_FOTOS_FOLDER_ID);
  var files = folder.getFiles();
  var bestFile = null;
  var bestUpdatedMs = -1;

  while (files.hasNext()) {
    var file = files.next();
    var mime = String(file.getMimeType() || '');
    if (mime.indexOf('image/') !== 0) continue;

    var fileBaseName = String(file.getName() || '').replace(/\.[^.]+$/, '').trim();
    var fileKey = nameKey_(fileBaseName);
    if (fileKey !== targetKey) continue;

    var updated = file.getLastUpdated ? file.getLastUpdated() : null;
    var updatedMs = updated && updated.getTime ? updated.getTime() : 0;

    if (!bestFile || updatedMs > bestUpdatedMs) {
      bestFile = file;
      bestUpdatedMs = updatedMs;
    }
  }

  if (!bestFile) return null;

  return {
    file: bestFile,
    updatedMs: bestUpdatedMs
  };
}

function findDriveImageFileByFileName_(fileName) {
  var targetName = String(fileName || '').trim();
  if (!targetName) return null;

  if (targetName.indexOf('.') < 0) {
    return findDriveImageFileByBaseName_(targetName);
  }

  var folder = DriveApp.getFolderById(CONFIG_2026_2.DRIVE_FOTOS_FOLDER_ID);
  var files = folder.getFiles();
  var bestFile = null;
  var bestUpdatedMs = -1;

  while (files.hasNext()) {
    var file = files.next();
    var mime = String(file.getMimeType() || '');
    if (mime.indexOf('image/') !== 0) continue;

    var currentName = String(file.getName() || '').trim();
    if (currentName !== targetName) continue;

    var updated = file.getLastUpdated ? file.getLastUpdated() : null;
    var updatedMs = updated && updated.getTime ? updated.getTime() : 0;

    if (!bestFile || updatedMs > bestUpdatedMs) {
      bestFile = file;
      bestUpdatedMs = updatedMs;
    }
  }

  if (!bestFile) return null;

  return {
    file: bestFile,
    updatedMs: bestUpdatedMs
  };
}

function getDriveImageUrlByFileName_(fileName, size) {
  try {
    var found = findDriveImageFileByFileName_(fileName);
    if (!found || !found.file) return '';

    return buildDriveThumbnailUrl_(
      found.file.getId(),
      size || 'w1600',
      found.updatedMs
    );
  } catch (err) {
    Logger.log('Falha ao buscar imagem no Drive por nome exato: ' + err.message);
    return '';
  }
}

function buildDriveThumbnailUrl_(fileId, size, updatedMs) {
  return 'https://drive.google.com/thumbnail?id=' +
    encodeURIComponent(fileId) +
    '&sz=' + encodeURIComponent(size || 'w1600') +
    '&v=' + encodeURIComponent(String(updatedMs || 0));
}

function getDriveImageUrlByBaseName_(baseName, size) {
  try {
    var found = findDriveImageFileByBaseName_(baseName);
    if (!found || !found.file) return '';

    return buildDriveThumbnailUrl_(
      found.file.getId(),
      size || 'w1600',
      found.updatedMs
    );
  } catch (err) {
    Logger.log('Falha ao buscar imagem de fundo no Drive: ' + err.message);
    return '';
  }
}

function prepararImagemFundo2026_2() {
  var found = findDriveImageFileByFileName_('churrasco-2025-07.jpg');
  if (!found || !found.file) {
    throw new Error('Imagem de fundo churrasco-2025-07.jpg não encontrada na pasta oficial do Drive.');
  }

  found.file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var updated = found.file.getLastUpdated ? found.file.getLastUpdated() : null;
  var result = {
    status: 'sucesso',
    rodada: CONFIG_2026_2.RODADA,
    fileName: found.file.getName(),
    fileId: found.file.getId(),
    updatedAt: updated ? toIsoString_(updated) : '',
    backgroundUrl: buildDriveThumbnailUrl_(found.file.getId(), 'w1600', found.updatedMs),
    message: 'Imagem de fundo preparada com permissão ANYONE_WITH_LINK.'
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function prepararBackgroundPagina2026_2() {
  var found = findDriveImageFileByFileName_('background-avaliacao-atletas-2026-2.png');
  if (!found || !found.file) throw new Error('Imagem de fundo da página background-avaliacao-atletas-2026-2.png não encontrada na pasta oficial do Drive.');
  found.file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var updated = found.file.getLastUpdated ? found.file.getLastUpdated() : null;
  var result = { status: 'sucesso', rodada: CONFIG_2026_2.RODADA, fileName: found.file.getName(), fileId: found.file.getId(), updatedAt: updated ? toIsoString_(updated) : '', backgroundUrl: buildDriveThumbnailUrl_(found.file.getId(), 'w2000', found.updatedMs), message: 'Background global da página preparado com permissão ANYONE_WITH_LINK.' };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}


function prepararBackgroundPaginaMobilePortrait2026_2() {
  var fileName = 'background-avaliacao-atletas-2026-2-mobile-portrait.png';
  var found = findDriveImageFileByFileName_(fileName);
  if (!found || !found.file) {
    throw new Error('Imagem de fundo mobile em retrato não encontrada no Drive: ' + fileName);
  }

  found.file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var updated = found.file.getLastUpdated ? found.file.getLastUpdated() : null;
  var result = {
    status: 'sucesso',
    rodada: CONFIG_2026_2.RODADA,
    fileName: found.file.getName(),
    fileId: found.file.getId(),
    updatedAt: updated ? toIsoString_(updated) : '',
    backgroundUrl: buildDriveThumbnailUrl_(found.file.getId(), 'w1600', found.updatedMs),
    message: 'Background mobile em retrato preparado.'
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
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

function versaoOperacional2026_2() {
  var info = {
    ok: true,
    rodada: CONFIG_2026_2.RODADA,
    versao: CONFIG_2026_2.VERSAO_OPERACIONAL,
    backend: 'APPS_SCRIPT_2026_2.gs'
  };

  Logger.log(JSON.stringify(info, null, 2));
  return info;
}

function diagnostico2026_2() {
  var report = {
    rodada: CONFIG_2026_2.RODADA,
    timestamp: toIsoString_(new Date()),
    ok: true,
    checks: []
  };

  function addCheck(name, ok, detail) {
    report.checks.push({
      name: name,
      ok: !!ok,
      detail: detail || ''
    });
    if (!ok) report.ok = false;
  }

  try {
    addCheck('Versão operacional', !!CONFIG_2026_2.VERSAO_OPERACIONAL, CONFIG_2026_2.VERSAO_OPERACIONAL || 'Versão ausente.');

    var ss = getOperationalSpreadsheet_();
    ensureOperationalStructure_(ss);

    var requiredSheets = [
      CONFIG_2026_2.ABA_RESPOSTAS,
      CONFIG_2026_2.ABA_CONTROLE,
      CONFIG_2026_2.ABA_RASCUNHO,
      CONFIG_2026_2.ABA_RANKING,
      CONFIG_2026_2.ABA_CREDENCIAIS
    ];

    for (var i = 0; i < requiredSheets.length; i++) {
      var sheetName = requiredSheets[i];
      addCheck('Aba operacional: ' + sheetName, !!ss.getSheetByName(sheetName), 'Planilha operacional 2026.2');
    }

    addCheck('Aba Eventos não obrigatória', !ss.getSheetByName('Eventos'), 'Se existir, é resíduo antigo e não é usada pelo sistema.');

    var atletas = readCurrentAthletes_();
    addCheck('Atletas carregados da fonte', atletas.length > 0, atletas.length + ' atleta(s) encontrados na aba Notas pelada.');

    var goleiros = atletas.filter(function(a) {
      return String(a.posicao || '').toUpperCase() === 'G';
    });
    addCheck('Regra de goleiros por posição G', true, goleiros.length + ' goleiro(s) identificado(s) por posição G.');

    var fotos = getDrivePhotoMap_();
    var nFotos = Object.keys(fotos).length;
    addCheck('Fotos dinâmicas do Drive', nFotos >= 0, nFotos + ' foto(s) mapeada(s) por nome normalizado.');

    var backgroundUrl = getDriveImageUrlByFileName_('churrasco-2025-07.jpg', 'w1600');
    addCheck('Imagem de fundo do Drive', !!backgroundUrl, backgroundUrl ? 'backgroundUrl retornada. Execute prepararImagemFundo2026_2() se a imagem não abrir no navegador.' : 'Arquivo churrasco-2025-07.jpg não encontrado na pasta oficial.');

    var pageBackgroundUrl = getDriveImageUrlByFileName_('background-avaliacao-atletas-2026-2.png', 'w2000');
    addCheck('Background global da página', !!pageBackgroundUrl, pageBackgroundUrl ? 'backgroundUrl global retornada. Execute prepararBackgroundPagina2026_2() se a imagem não abrir no navegador.' : 'Arquivo background-avaliacao-atletas-2026-2.png não encontrado na pasta oficial.');

    var controle = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);
    var totalFinalizados = countCurrentRoundVotes_();
    addCheck('Contagem de finalizados', totalFinalizados >= 0, totalFinalizados + ' avaliador(es) finalizado(s) com status Finalizado e rodada 2026_2.');

    var rascunho = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RASCUNHO);
    addCheck('Aba Rascunho acessível', !!rascunho, 'Rascunhos são identificados por avaliador + rodada.');
  } catch (err) {
    addCheck('Diagnóstico executado sem exceção', false, err.message || String(err));
  }

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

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
  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CREDENCIAIS);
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
  } else if (name === CONFIG_2026_2.ABA_CREDENCIAIS) {
    headers = ['timestamp', 'avaliador', 'avaliador_key', 'salt', 'codigo_hash', 'status', 'ultimo_login'];
  }

  if (headers) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  return sheet;
}

function findControleRow_(sheet, evaluatorKey) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var values = sheet.getRange(2, 1, last - 1, 4).getValues();
  for (var i = 0; i < values.length; i++) {
    if (nameKey_(values[i][1]) === evaluatorKey && isFinalizado_(values[i][2]) && String(values[i][3] || '') === CONFIG_2026_2.RODADA) return i + 2;
  }
  return -1;
}

function isFinalizado_(status) {
  return String(status || '').trim().toLowerCase() === 'finalizado';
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
  for (var i = 0; i < values.length; i++) if (isFinalizado_(values[i][2]) && String(values[i][3] || '') === CONFIG_2026_2.RODADA) count++;
  return count;
}


// ─────────────────────────────────────────────────────────────
// Utilitários
// ─────────────────────────────────────────────────────────────

function parsePostData_(e) {
  if (e && e.parameter && e.parameter.payload) {
    try { return JSON.parse(e.parameter.payload); }
    catch (err) { throw new Error('JSON inválido no campo payload.'); }
  }

  if (e && e.postData && e.postData.contents) {
    var contents = String(e.postData.contents || '');

    try { return JSON.parse(contents); }
    catch (errJson) {
      // Compatibilidade com POST enviado como application/x-www-form-urlencoded.
      if (contents.indexOf('payload=') === 0) {
        try {
          var encoded = contents.replace(/^payload=/, '').replace(/\+/g, ' ');
          return JSON.parse(decodeURIComponent(encoded));
        } catch (errForm) {
          throw new Error('JSON inválido no corpo form-urlencoded.');
        }
      }
      throw new Error('JSON inválido no corpo da requisição.');
    }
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
