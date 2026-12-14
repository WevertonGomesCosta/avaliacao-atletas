/**
 * Apps Script — AvaliacaoAtletas 2027.1
 *
 * Contrato operacional:
 * - Fonte única de nomes e notas-base: aba "Notas pelada" da planilha Controle Pelada - 1º Semestre - 2027.
 * - Defaults individuais: abas "Respostas" de 2026_2 (prioritária) e 2026_1 (fallback), somente leitura.
 * - Escrita operacional: planilha AvaliacaoAtletas_2027_1.
 * - Fotos: pasta do Google Drive informada no contrato operacional, lida dinamicamente a cada carregamento de atletas.
 * - Credenciais: código criado no primeiro acesso, armazenado como salt + SHA-256 na aba Credenciais.
 * - Sessão: token temporário em cache; endpoints sensíveis exigem token válido.
 * - Reset manual: apagar a linha do avaliador na aba Credenciais.
 * - O envio final salva votos, controle, rastreio idempotente da submissão e remove o rascunho.
 * - O encerramento recalcula Ranking, Médias, Mediana, Moda, Outliers e Ranking - Sem outliers.
 * - As abas Médias, Mediana e Moda usam os valores após a remoção iterativa dos outliers.
 * - O download é feito diretamente pelo Google Drive.
 * - GET aceita JSONP via parâmetro callback para evitar bloqueio CORS em páginas HTML externas ao domínio do Apps Script.
 */

var CONFIG_2027_1 = {
  RODADA: '2027_1',
  VERSAO_OPERACIONAL: '2027_1-2026-11-18-historico',
  URL_NOTAS_ATUAIS: 'https://docs.google.com/spreadsheets/d/1Z2ka_kuc1huKSiN7fTFDAJyIqPbMiqOZ9Ky6yGe4iEc/edit',
  URL_AVALIACAO_2026_1: 'https://docs.google.com/spreadsheets/d/1C_E1trL849jJfosEDLSSmxjEQmMjZJZfOE4XyC2VSfw/edit?usp=sharing',
  URL_AVALIACAO_2026_2: 'https://docs.google.com/spreadsheets/d/1l1kXDCVGEc5eQxW-FzTZ3jzvLVBH5oNqIo89D6uY9DM/edit',
  URL_AVALIACAO_2027_1: 'https://docs.google.com/spreadsheets/d/16_y--j2Hz9qsUbNb1S3jRYgem84l3SKSifpF5DKSzn8/edit',
  DRIVE_FOTOS_FOLDER_ID: '1uzeq_dGaWvE-KaUhy67QQD8uzASVB0m_',
  ABA_NOTAS: 'Notas pelada',
  ABA_RESPOSTAS: 'Respostas',
  ABA_CONTROLE: 'Controle',
  ABA_RASCUNHO: 'Rascunho',
  ABA_RANKING: 'Ranking',
  ABA_MEDIAS: 'Médias',
  ABA_MEDIANA: 'Mediana',
  ABA_MODA: 'Moda',
  ABA_OUTLIERS: 'Outliers',
  ABA_RANKING_SEM_OUTLIERS: 'Ranking - Sem outliers',
  ABA_CREDENCIAIS: 'Credenciais',
  ABA_SUBMISSOES: 'Submissoes',
  MAX_VOTOS_POR_ENVIO: 300,
  SESSION_TTL_SECONDS: 21600,
  REQUEST_RESULT_TTL_SECONDS: 600,
  HISTORICAL_CACHE_TTL_SECONDS: 300,
  HISTORICAL_CACHE_VERSION: 'v1',
  MAX_PASSAGENS_OUTLIERS: 20,
  COLLECTION_STATE_PROPERTY: 'AVALIACAO_ATLETAS_2027_1_COLLECTION_STATE',
  COLLECTION_STARTED_AT_PROPERTY: 'AVALIACAO_ATLETAS_2027_1_COLLECTION_STARTED_AT',
  COLLECTION_ENDED_AT_PROPERTY: 'AVALIACAO_ATLETAS_2027_1_COLLECTION_ENDED_AT',
  COLLECTION_ERROR_PROPERTY: 'AVALIACAO_ATLETAS_2027_1_COLLECTION_ERROR',
  COLLECTION_REPORT_PROPERTY: 'AVALIACAO_ATLETAS_2027_1_COLLECTION_REPORT'
};

var POSICOES_VALIDAS_2027_1 = { D: true, M: true, A: true, G: true };
var JSONP_CALLBACK_ = '';

var COLLECTION_STATES_2027_1 = {
  PREPARACAO: 'preparacao',
  ABERTA: 'aberta',
  ENCERRANDO: 'encerrando',
  ENCERRADA: 'encerrada',
  ERRO: 'erro'
};

function parseStoredJson2027_1_(raw) {
  if (!raw) return null;
  try { return JSON.parse(raw); }
  catch (err) { return null; }
}

function setOptionalScriptProperty2027_1_(properties, key, value) {
  if (value === undefined) return;
  if (value === null || String(value) === '') properties.deleteProperty(key);
  else properties.setProperty(key, String(value));
}

function getCollectionState2027_1_() {
  var properties = PropertiesService.getScriptProperties();
  var state = String(properties.getProperty(CONFIG_2027_1.COLLECTION_STATE_PROPERTY) || COLLECTION_STATES_2027_1.PREPARACAO);
  var validStates = Object.keys(COLLECTION_STATES_2027_1).map(function(key) {
    return COLLECTION_STATES_2027_1[key];
  });
  if (validStates.indexOf(state) < 0) state = COLLECTION_STATES_2027_1.ERRO;

  return {
    status: 'ok',
    rodada: CONFIG_2027_1.RODADA,
    estado: state,
    aberta: state === COLLECTION_STATES_2027_1.ABERTA,
    iniciadoEm: properties.getProperty(CONFIG_2027_1.COLLECTION_STARTED_AT_PROPERTY) || '',
    encerradoEm: properties.getProperty(CONFIG_2027_1.COLLECTION_ENDED_AT_PROPERTY) || '',
    erro: properties.getProperty(CONFIG_2027_1.COLLECTION_ERROR_PROPERTY) || '',
    ultimoRelatorio: parseStoredJson2027_1_(properties.getProperty(CONFIG_2027_1.COLLECTION_REPORT_PROPERTY))
  };
}

function getPublicCollectionState2027_1_() {
  var collection = getCollectionState2027_1_();
  return {
    status: collection.status,
    rodada: collection.rodada,
    estado: collection.estado,
    aberta: collection.aberta,
    iniciadoEm: collection.iniciadoEm,
    encerradoEm: collection.encerradoEm
  };
}

function setCollectionState2027_1_(state, details) {
  var allowed = Object.keys(COLLECTION_STATES_2027_1).map(function(key) {
    return COLLECTION_STATES_2027_1[key];
  });
  if (allowed.indexOf(state) < 0) throw new Error('Estado de coleta inválido: ' + state + '.');

  details = details || {};
  var properties = PropertiesService.getScriptProperties();
  properties.setProperty(CONFIG_2027_1.COLLECTION_STATE_PROPERTY, state);
  setOptionalScriptProperty2027_1_(properties, CONFIG_2027_1.COLLECTION_STARTED_AT_PROPERTY, details.iniciadoEm);
  setOptionalScriptProperty2027_1_(properties, CONFIG_2027_1.COLLECTION_ENDED_AT_PROPERTY, details.encerradoEm);
  setOptionalScriptProperty2027_1_(properties, CONFIG_2027_1.COLLECTION_ERROR_PROPERTY, details.erro);

  if (details.relatorio !== undefined) {
    if (details.relatorio === null) properties.deleteProperty(CONFIG_2027_1.COLLECTION_REPORT_PROPERTY);
    else properties.setProperty(CONFIG_2027_1.COLLECTION_REPORT_PROPERTY, JSON.stringify(details.relatorio));
  }

  return getCollectionState2027_1_();
}

function assertCollectionOpen2027_1_(operation) {
  var collection = getCollectionState2027_1_();
  if (!collection.aberta) {
    throw new Error(
      'A coleta 2027.1 não está aberta para ' + String(operation || 'esta operação') +
      '. Estado atual: ' + collection.estado + '.'
    );
  }
  return collection;
}



function snapshotSheet2027_1_(sheet) {
  var rows = Math.max(1, sheet.getLastRow());
  var columns = Math.max(1, sheet.getLastColumn());
  var range = sheet.getRange(1, 1, rows, columns);
  return {
    rows: rows,
    columns: columns,
    values: range.getValues(),
    numberFormats: range.getNumberFormats()
  };
}

function restoreSheetSnapshot2027_1_(sheet, snapshot) {
  if (!snapshot || !snapshot.rows || !snapshot.columns) return;
  sheet.clearContents();
  var range = sheet.getRange(1, 1, snapshot.rows, snapshot.columns);
  range.setValues(snapshot.values);
  range.setNumberFormats(snapshot.numberFormats);
}

function countCurrentRoundResponses2027_1_() {
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RESPOSTAS);
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var values = sheet.getRange(2, 8, last - 1, 1).getValues();
  var count = 0;
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0] || '') === CONFIG_2027_1.RODADA) count++;
  }
  return count;
}

function doGet(e) {
  try {
    if (!e || !e.parameter) return json_({ error: 'Parâmetros ausentes.' });
    var p = e.parameter;
    JSONP_CALLBACK_ = p.callback || '';

    if (p.ping !== undefined) {
      var ping = versaoOperacional2027_1();
      ping.features = { loginBootstrap: true };
      // Novo frontend recebe os atletas no próprio ping. Frontend antigo continua compatível.
      if (p.includeAthletes !== undefined) ping.athletes = publicAthletes_();
      return json_(ping);
    }
    if (p.collectionStatus !== undefined) return json_(getPublicCollectionState2027_1_());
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
    if (p.requestStatus !== undefined) return json_(getRequestResult_(p.requestStatus || ''));

    return json_({ error: 'Parâmetro não reconhecido.' });
  } catch (err) {
    Logger.log('doGet erro: ' + err.message);
    return json_({ error: err.message || String(err) });
  }
}

function doPost(e) {
  JSONP_CALLBACK_ = '';

  var data = {};
  var requestId = '';
  var lock = null;
  var lockAcquired = false;

  try {
    // A identificação da requisição ocorre antes de aguardar o bloqueio:
    // até um erro de concorrência pode ser retornado pelo requestStatus.
    data = parsePostData_(e);
    requestId = normalizeRequestId_(data.requestId || '');
    if (!requestId) {
      return json_({ status: 'erro', message: 'Identificador da requisição ausente ou inválido.' });
    }

    var avaliadorRaw = String(data.avaliador || '').trim();
    var avaliadorKey = nameKey_(avaliadorRaw);
    if (!avaliadorKey) {
      var missingName = { status: 'erro', message: 'Nome do avaliador ausente.' };
      storeRequestResult_(requestId, missingName);
      return json_(missingName);
    }

    var action = String(data.action || '');
    var isSubmission = action === 'submitVotes' || Array.isArray(data.votos);
    var changesData = action === 'auth' || action === 'loginBootstrap' ||
      action === 'saveDraft' || action === 'clearDraft' || isSubmission;

    // Somente alterações de credenciais, rascunhos e votos precisam de
    // exclusão mútua. Leituras de rascunho, histórico e finalização não bloqueiam.
    if (changesData) {
      lock = LockService.getScriptLock();
      lock.waitLock(30000);
      lockAcquired = true;
    }

    // Leituras históricas e de rascunho não precisam abrir a planilha operacional
    // antecipadamente. Não preparar todas as 11 abas a cada POST.
    var ss = (action === 'getDefaults' || action === 'getDraft')
      ? null : getOperationalSpreadsheet_();
    var result;

    if (action === 'auth' || action === 'loginBootstrap') {
      result = handleAuth_(ss, avaliadorRaw, avaliadorKey, data);

      if (action === 'loginBootstrap' && result.status === 'ok') {
        // A gravação/consulta de credenciais termina aqui. Histórico e rascunho
        // são leituras potencialmente longas e ficam fora do bloqueio.
        lock.releaseLock();
        lockAcquired = false;

        var controle = ss.getSheetByName(CONFIG_2027_1.ABA_CONTROLE);
        result.finalized = controle ? findControleRow_(controle, avaliadorKey) > 0 : false;

        if (!result.finalized) {
          var draft = getDraft_(avaliadorRaw, ss);
          result.draft = draft.draft || null;
          result.savedAt = draft.savedAt || null;
          if (!result.draft) {
            result.defaults = getDefaultsFromFirstRound_(avaliadorRaw);
          }
        }
      }
    } else {
      validateSessionOrThrow_(avaliadorRaw, data.sessionToken || data.token || '');

      if (action === 'checkFinalized') {
        var controle = ss.getSheetByName(CONFIG_2027_1.ABA_CONTROLE);
        result = { status: 'ok', exists: controle ? findControleRow_(controle, avaliadorKey) > 0 : false };
      } else if (action === 'getDraft') {
        result = getDraft_(avaliadorRaw);
        result.status = 'ok';
      } else if (action === 'getDefaults') {
        result = {
          status: 'ok',
          defaults: getDefaultsFromFirstRound_(avaliadorRaw, data.historico),
          historico: String(data.historico || 'auto')
        };
      } else if (action === 'saveDraft') {
        result = saveDraft_(ss, avaliadorRaw, avaliadorKey, data.state || {});
      } else if (action === 'clearDraft') {
        assertCollectionOpen2027_1_('remover rascunho');
        deleteDraftRow_(ss, avaliadorKey);
        result = { status: 'sucesso' };
      } else if (isSubmission) {
        result = submitVotes_(
          ss,
          avaliadorRaw,
          avaliadorKey,
          data.votos || [],
          data.submissionId || ''
        );
      } else {
        result = { status: 'erro', message: 'Ação POST não reconhecida.' };
      }
    }

    storeRequestResult_(requestId, result);
    return json_(result);
  } catch (err) {
    Logger.log('doPost erro: ' + err.message);
    var errorResult = { status: 'erro', message: err.message || String(err) };
    if (requestId) storeRequestResult_(requestId, errorResult);
    return json_(errorResult);
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

// ─────────────────────────────────────────────────────────────
// Controle de acesso
// ─────────────────────────────────────────────────────────────

function getCredentialStatus_(avaliadorRaw) {
  var key = nameKey_(avaliadorRaw);
  if (!key) return { exists: false };
  var ss = getOperationalSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_2027_1.ABA_CREDENCIAIS);
  return { exists: sheet ? findCredentialRow_(sheet, key) > 0 : false };
}

function handleAuth_(ss, avaliadorRaw, avaliadorKey, data) {
  assertCollectionOpen2027_1_('autenticar ou criar credencial');
  var codigo = String(data.codigo || '');
  var createIfMissing = data.createIfMissing === true || String(data.createIfMissing) === 'true';

  try {
    if (codigo.length < 4) throw new Error('O código deve ter pelo menos 4 caracteres.');

    var sheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_CREDENCIAIS);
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

    return {
      status: 'ok',
      created: created,
      avaliador: avaliadorRaw,
      sessionToken: createSession_(avaliadorRaw, avaliadorKey),
      expiresInSeconds: CONFIG_2027_1.SESSION_TTL_SECONDS
    };
  } catch (err) {
    return { status: 'erro', message: err.message || String(err) };
  }
}

function normalizeRequestId_(value) {
  var id = String(value || '').trim();
  return /^[A-Za-z0-9_-]{16,160}$/.test(id) ? id : '';
}

function storeRequestResult_(requestId, obj) {
  var id = normalizeRequestId_(requestId);
  if (!id) return;
  CacheService.getScriptCache().put(
    'requestResult_' + id,
    JSON.stringify(obj || {}),
    CONFIG_2027_1.REQUEST_RESULT_TTL_SECONDS
  );
}

function getRequestResult_(requestId) {
  var id = normalizeRequestId_(requestId);
  if (!id) return { status: 'erro', message: 'Identificador da requisição inválido.' };
  var cached = CacheService.getScriptCache().get('requestResult_' + id);
  if (!cached) return { status: 'pending' };
  try { return JSON.parse(cached); }
  catch (err) { return { status: 'erro', message: 'Resultado da requisição inválido.' }; }
}

function createSession_(avaliadorRaw, avaliadorKey) {
  var token = generateToken_();
  var payload = {
    avaliador: avaliadorRaw,
    avaliadorKey: avaliadorKey,
    createdAt: new Date().toISOString()
  };
  CacheService.getScriptCache().put('session_' + token, JSON.stringify(payload), CONFIG_2027_1.SESSION_TTL_SECONDS);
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
  var ss = SpreadsheetApp.openByUrl(CONFIG_2027_1.URL_NOTAS_ATUAIS);
  var sheet = ss.getSheetByName(CONFIG_2027_1.ABA_NOTAS);
  if (!sheet) throw new Error('Aba "' + CONFIG_2027_1.ABA_NOTAS + '" não encontrada na planilha de notas atuais.');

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
    var folder = DriveApp.getFolderById(CONFIG_2027_1.DRIVE_FOTOS_FOLDER_ID);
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

  var folder = DriveApp.getFolderById(CONFIG_2027_1.DRIVE_FOTOS_FOLDER_ID);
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

  var folder = DriveApp.getFolderById(CONFIG_2027_1.DRIVE_FOTOS_FOLDER_ID);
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

function prepararImagemFundo2027_1() {
  var found = findDriveImageFileByFileName_('churrasco-2025-07.jpg');
  if (!found || !found.file) {
    throw new Error('Imagem de fundo churrasco-2025-07.jpg não encontrada na pasta oficial do Drive.');
  }

  found.file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var updated = found.file.getLastUpdated ? found.file.getLastUpdated() : null;
  var result = {
    status: 'sucesso',
    rodada: CONFIG_2027_1.RODADA,
    fileName: found.file.getName(),
    fileId: found.file.getId(),
    updatedAt: updated ? toIsoString_(updated) : '',
    backgroundUrl: buildDriveThumbnailUrl_(found.file.getId(), 'w1600', found.updatedMs),
    message: 'Imagem de fundo preparada com permissão ANYONE_WITH_LINK.'
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function prepararBackgroundPagina2027_1() {
  var found = findDriveImageFileByFileName_('background-avaliacao-atletas-2026-2.png');
  if (!found || !found.file) throw new Error('Imagem de fundo da página background-avaliacao-atletas-2026-2.png não encontrada na pasta oficial do Drive.');
  found.file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var updated = found.file.getLastUpdated ? found.file.getLastUpdated() : null;
  var result = { status: 'sucesso', rodada: CONFIG_2027_1.RODADA, fileName: found.file.getName(), fileId: found.file.getId(), updatedAt: updated ? toIsoString_(updated) : '', backgroundUrl: buildDriveThumbnailUrl_(found.file.getId(), 'w2000', found.updatedMs), message: 'Background global da página preparado com permissão ANYONE_WITH_LINK.' };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}


function prepararBackgroundPaginaMobilePortrait2027_1() {
  var fileName = 'background-avaliacao-atletas-2026-2-mobile-portrait.png';
  var found = findDriveImageFileByFileName_(fileName);
  if (!found || !found.file) {
    throw new Error('Imagem de fundo mobile em retrato não encontrada no Drive: ' + fileName);
  }

  found.file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var updated = found.file.getLastUpdated ? found.file.getLastUpdated() : null;
  var result = {
    status: 'sucesso',
    rodada: CONFIG_2027_1.RODADA,
    fileName: found.file.getName(),
    fileId: found.file.getId(),
    updatedAt: updated ? toIsoString_(updated) : '',
    backgroundUrl: buildDriveThumbnailUrl_(found.file.getId(), 'w1600', found.updatedMs),
    message: 'Background mobile em retrato preparado.'
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/**
 * Mantém a assinatura do backend 2026_2 e o contrato do endpoint getDefaults.
 * Consulta exclusivamente o avaliador autenticado no doPost; não grava nas
 * planilhas históricas. O histórico 2026_2 prevalece sobre o de 2026_1.
 */
/**
 * Guarda por cinco minutos somente linhas históricas do avaliador indicado.
 * Cada edição possui chave separada. A lista atual de atletas permanece
 * dinâmica e é sempre consultada em readCurrentAthletes_().
 */
function getCachedHistoricalRows2027_1_(source, evaluatorKey) {
  var cache = null;
  var key = 'hist_2027_1_' + CONFIG_2027_1.HISTORICAL_CACHE_VERSION + '_' +
    source.rodada + '_' + bytesToHex_(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, evaluatorKey, Utilities.Charset.UTF_8
    ));
  try {
    cache = CacheService.getScriptCache();
    var raw = cache.get(key);
    if (raw !== null && raw !== undefined) {
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    Logger.log('Cache histórico indisponível: ' + (err.message || String(err)));
  }

  var ss = SpreadsheetApp.openByUrl(source.url);
  var sheet = ss.getSheetByName(CONFIG_2027_1.ABA_RESPOSTAS);
  if (!sheet) throw new Error('Aba Respostas ausente na avaliação ' + source.rodada + '.');
  var values = sheet.getDataRange().getValues();
  var selected = values;
  if (values.length > 1) {
    var idxAval = headerIndex_(values[0], ['avaliador']);
    var idxRodada = source.exigirRodada ? headerIndex_(values[0], ['rodada']) : -1;
    if (idxAval >= 0 && (!source.exigirRodada || idxRodada >= 0)) {
      selected = [values[0]];
      for (var i = 1; i < values.length; i++) {
        var row = values[i];
        if (nameKey_(row[idxAval]) !== evaluatorKey) continue;
        if (source.exigirRodada && String(row[idxRodada] || '').trim() !== source.rodada) continue;
        selected.push(row);
      }
    }
  }

  // Em erro de CacheService, conserva a leitura direta como fonte de verdade.
  if (cache) {
    try {
      var serialized = JSON.stringify(selected);
      if (Utilities.newBlob(serialized).getBytes().length < 90000) {
        cache.put(key, serialized, CONFIG_2027_1.HISTORICAL_CACHE_TTL_SECONDS);
      }
    } catch (err) {
      Logger.log('Falha ao gravar cache histórico: ' + (err.message || String(err)));
    }
  }
  return selected;
}

function getDefaultsFromFirstRound_(avaliadorRaw, historicoSelecionado) {
  // Sem parâmetro, preserva o comportamento 2026_2 (mais recente com fallback).
  // A escolha explícita usa somente a edição histórica solicitada.
  var edicao = String(historicoSelecionado || '').trim();
  if (edicao && edicao !== '2026_1' && edicao !== '2026_2') {
    throw new Error('Edição histórica inválida. Selecione 2026_2 ou 2026_1.');
  }
  var evaluatorKey = nameKey_(avaliadorRaw);
  if (!evaluatorKey) return {};

  var currentAthletes = readCurrentAthletes_();
  var currentByKey = {};
  for (var a = 0; a < currentAthletes.length; a++) {
    currentByKey[currentAthletes[a].key] = currentAthletes[a];
  }

  // A última fonte válida substitui apenas os atletas nela encontrados:
  // 2026_1 -> 2026_2; a ausência em 2026_2 preserva o dado de 2026_1.
  var sources = [
    { rodada: '2026_1', url: CONFIG_2027_1.URL_AVALIACAO_2026_1, exigirRodada: false },
    { rodada: '2026_2', url: CONFIG_2027_1.URL_AVALIACAO_2026_2, exigirRodada: true }
  ];
  if (edicao) sources = sources.filter(function(source) { return source.rodada === edicao; });
  var defaults = {};

  for (var s = 0; s < sources.length; s++) {
    var source = sources[s];
    var values = getCachedHistoricalRows2027_1_(source, evaluatorKey);
    if (values.length < 2) continue;

    var header = values[0];
    var idxAval = headerIndex_(header, ['avaliador']);
    var idxAtleta = headerIndex_(header, ['atleta_avaliado', 'atleta', 'jogador']);
    var idxPos = headerIndex_(header, ['posicao', 'posição', 'pos']);
    var idxNota = headerIndex_(header, ['nota', 'nota tecnica', 'técnica', 'tecnica']);
    var idxVel = headerIndex_(header, ['velocidade', 'vel']);
    var idxMov = headerIndex_(header, ['movimentacao', 'movimentação', 'mov']);
    var idxRodada = source.exigirRodada ? headerIndex_(header, ['rodada']) : -1;

    if (idxAval < 0 || idxAtleta < 0 || idxPos < 0 || idxNota < 0 ||
        idxVel < 0 || idxMov < 0 || (source.exigirRodada && idxRodada < 0)) {
      throw new Error('Cabeçalhos incompatíveis na avaliação ' + source.rodada + '.');
    }

    for (var i = 1; i < values.length; i++) {
      var row = values[i];
      if (nameKey_(row[idxAval]) !== evaluatorKey) continue;
      // A cópia operacional pode conter linhas de outras edições.
      if (source.exigirRodada && String(row[idxRodada] || '').trim() !== source.rodada) continue;

      var athlete = currentByKey[nameKey_(row[idxAtleta])];
      if (!athlete || athlete.key === evaluatorKey) continue;

      var nota = clampInt_(row[idxNota], 0, 10);
      var vel = clampInt_(row[idxVel], 0, 5);
      var mov = clampInt_(row[idxMov], 0, 5);
      if (nota <= 0 || vel <= 0 || mov <= 0) continue;

      defaults[athlete.nome] = {
        pos: normalizarPosicao_(row[idxPos]) || athlete.posicao,
        nota: nota,
        notaTouched: 'true',
        vel: vel,
        velTouched: 'true',
        mov: mov,
        movTouched: 'true',
        source: source.url
      };
    }
  }
  return defaults;
}

// ─────────────────────────────────────────────────────────────
// Rascunho e envio
// ─────────────────────────────────────────────────────────────

function getDraft_(avaliadorRaw, operationalSs) {
  var evaluatorKey = nameKey_(avaliadorRaw);
  if (!evaluatorKey) return { draft: null };
  var ss = operationalSs || getOperationalSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_2027_1.ABA_RASCUNHO);
  if (!sheet) return { draft: null };
  var row = findDraftRow_(sheet, evaluatorKey);
  if (row < 1) return { draft: null };

  var values = sheet.getRange(row, 1, 1, 4).getValues()[0];
  // A linha pode mudar entre a localização e a leitura caso uma submissão
  // concorrente exclua um rascunho. Nunca retornar dados de outro avaliador.
  if (nameKey_(values[1]) !== evaluatorKey ||
      String(values[3] || '') !== CONFIG_2027_1.RODADA) {
    throw new Error('Rascunho alterado durante a consulta. Recarregue a avaliação.');
  }
  try {
    return { draft: JSON.parse(values[2] || '{}'), savedAt: toIsoString_(values[0]) };
  } catch (err) {
    return { draft: null };
  }
}

function saveDraft_(ss, avaliadorRaw, avaliadorKey, state) {
  assertCollectionOpen2027_1_('salvar rascunho');
  var sheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RASCUNHO);
  var row = findDraftRow_(sheet, avaliadorKey);
  var ts = new Date();
  var serialized = JSON.stringify(state || {});
  var values = [[ts, String(avaliadorRaw || '').trim(), serialized, CONFIG_2027_1.RODADA]];

  if (row > 0) {
    sheet.getRange(row, 1, 1, 4).setValues(values);
  } else {
    sheet.appendRow(values[0]);
    row = sheet.getLastRow();
  }

  // Confirmar o conteúdo efetivamente lido da célula após flush, ainda sob
  // LockService. Essa verificação substitui o POST getDraft adicional apenas
  // quando o frontend também conferir o hash recebido.
  SpreadsheetApp.flush();
  var persisted = sheet.getRange(row, 1, 1, 4).getValues()[0];
  var persistedJson = String(persisted[2] || '');
  if (nameKey_(persisted[1]) !== avaliadorKey ||
      String(persisted[3] || '') !== CONFIG_2027_1.RODADA ||
      persistedJson !== serialized) {
    throw new Error('Falha ao confirmar a gravação do rascunho. Tente novamente.');
  }

  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, persistedJson, Utilities.Charset.UTF_8
  );
  return {
    status: 'sucesso',
    savedAt: toIsoString_(persisted[0]),
    stateDigest: bytesToHex_(digest),
    readbackVerified: true
  };
}

function submitVotes_(ss, avaliadorRaw, avaliadorKey, votos, submissionIdRaw) {
  var submissionId = normalizeRequestId_(submissionIdRaw);
  if (!submissionId) {
    return { status: 'erro', message: 'Identificador da submissão ausente ou inválido.' };
  }

  var sheetRespostas = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RESPOSTAS);
  var sheetControle = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_CONTROLE);
  var sheetSubmissoes = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_SUBMISSOES);
  var existingSubmissionRow = findSubmissionRow_(sheetSubmissoes, submissionId);

  if (existingSubmissionRow > 0) {
    var existing = readSubmissionResult_(sheetSubmissoes, existingSubmissionRow);
    if (existing.avaliadorKey !== avaliadorKey) {
      return { status: 'erro', message: 'Identificador da submissão pertence a outro avaliador.' };
    }
    if (existing.status === 'finalizado') {
      return {
        status: 'sucesso',
        submissionId: submissionId,
        votosValidos: existing.votosValidos,
        savedAt: existing.updatedAt,
        idempotent: true
      };
    }
  }

  assertCollectionOpen2027_1_('enviar votos');

  if (findControleRow_(sheetControle, avaliadorKey) > 0) {
    return { status: 'erro', message: 'Você já enviou seus votos nesta rodada.' };
  }

  if (!Array.isArray(votos)) votos = [];
  if (votos.length > CONFIG_2027_1.MAX_VOTOS_POR_ENVIO) {
    return { status: 'erro', message: 'Quantidade de votos acima do limite permitido.' };
  }

  var athletes = readCurrentAthletes_();
  var allowed = {};
  for (var a = 0; a < athletes.length; a++) allowed[athletes[a].key] = athletes[a];

  var ts = new Date();
  var avaliadorLabel = String(avaliadorRaw || '').trim();
  var rows = [];
  var seenAthletes = {};

  for (var i = 0; i < votos.length; i++) {
    var v = votos[i] || {};
    var athleteKey = nameKey_(v.atleta);
    if (!athleteKey || !allowed[athleteKey]) {
      return { status: 'erro', message: 'O envio contém atleta ausente da fonte oficial.' };
    }
    if (seenAthletes[athleteKey]) {
      return { status: 'erro', message: 'O envio contém atleta duplicado: ' + allowed[athleteKey].nome + '.' };
    }
    seenAthletes[athleteKey] = true;

    if (athleteKey === avaliadorKey) {
      return { status: 'erro', message: 'O avaliador não pode enviar voto para si próprio.' };
    }

    var athlete = allowed[athleteKey];
    var requestedPosition = normalizarPosicao_(v.posicao);
    var posicao = athlete.posicao === 'G'
      ? 'G'
      : (requestedPosition || athlete.posicao);

    if (!POSICOES_VALIDAS_2027_1[posicao]) {
      return { status: 'erro', message: 'Posição inválida para ' + athlete.nome + '.' };
    }

    var nota = clampInt_(v.nota, 0, 10);
    var velocidade = clampInt_(v.velocidade, 0, 5);
    var movimentacao = clampInt_(v.movimentacao, 0, 5);
    if (nota <= 0 || velocidade <= 0 || movimentacao <= 0) {
      return { status: 'erro', message: 'O envio contém avaliação incompleta para ' + athlete.nome + '.' };
    }

    rows.push([
      ts,
      avaliadorLabel,
      athlete.nome,
      posicao,
      nota,
      velocidade,
      movimentacao,
      CONFIG_2027_1.RODADA,
      submissionId
    ]);
  }

  if (rows.length === 0) {
    return { status: 'erro', message: 'Nenhum voto válido foi recebido.' };
  }

  setSubmissionState_(
    sheetSubmissoes,
    existingSubmissionRow,
    submissionId,
    avaliadorLabel,
    avaliadorKey,
    'Processando',
    0,
    '',
    ts
  );

  rollbackSubmissionWrites_(sheetRespostas, sheetControle, submissionId);

  try {
    var start = sheetRespostas.getLastRow() + 1;
    sheetRespostas.getRange(start, 1, rows.length, 9).setValues(rows);
    sheetControle.appendRow([ts, avaliadorLabel, 'Finalizado', CONFIG_2027_1.RODADA, submissionId]);
    deleteDraftRow_(ss, avaliadorKey);

    var completedAt = new Date();
    var submissionRow = findSubmissionRow_(sheetSubmissoes, submissionId);
    setSubmissionState_(
      sheetSubmissoes,
      submissionRow,
      submissionId,
      avaliadorLabel,
      avaliadorKey,
      'Finalizado',
      rows.length,
      '',
      completedAt
    );

    return {
      status: 'sucesso',
      submissionId: submissionId,
      savedAt: toIsoString_(completedAt),
      votosValidos: rows.length,
      idempotent: false
    };
  } catch (err) {
    rollbackSubmissionWrites_(sheetRespostas, sheetControle, submissionId);
    var failedAt = new Date();
    var failedRow = findSubmissionRow_(sheetSubmissoes, submissionId);
    setSubmissionState_(
      sheetSubmissoes,
      failedRow,
      submissionId,
      avaliadorLabel,
      avaliadorKey,
      'Erro',
      0,
      err.message || String(err),
      failedAt
    );
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// Rotinas manuais de encerramento
// ─────────────────────────────────────────────────────────────

function versaoOperacional2027_1() {
  var info = {
    ok: true,
    rodada: CONFIG_2027_1.RODADA,
    versao: CONFIG_2027_1.VERSAO_OPERACIONAL,
    backend: 'APPS_SCRIPT_2027_1.gs',
    coleta: getPublicCollectionState2027_1_()
  };

  Logger.log(JSON.stringify(info, null, 2));
  return info;
}

function diagnostico2027_1() {
  if (typeof diagnosticoSomenteLeitura2027_1 !== 'function') {
    throw new Error(
      'Diagnóstico seguro ausente. Adicione o arquivo Diagnostico.gs ao projeto.'
    );
  }

  return diagnosticoSomenteLeitura2027_1();
}

function prepararPlanilhaOperacional2027_1() {
  var ss = getOperationalSpreadsheet_();
  ensureOperationalStructure_(ss);
  Logger.log('Estrutura operacional 2027.1 verificada.');
}

function statusColeta2027_1() {
  var result = getCollectionState2027_1_();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function reabrirColeta2027_1() {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  try {
    lock.waitLock(30000);
    lockAcquired = true;
    var result = setCollectionState2027_1_(COLLECTION_STATES_2027_1.ABERTA, {
      iniciadoEm: '',
      encerradoEm: '',
      erro: '',
      relatorio: null
    });
    Logger.log(JSON.stringify(result, null, 2));
    return result;
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

/**
 * Encerramento administrativo sem realizar avaliação na rodada 2027.1.
 * Não executa ranking, não limpa rascunhos, não altera votos nem planilhas.
 * Executar manualmente uma vez no editor do Apps Script, após publicar
 * esta versão do código na implantação existente.
 */
function cancelarAvaliacaoSemColeta2027_1() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var atual = getCollectionState2027_1_();
    if (atual.estado === COLLECTION_STATES_2027_1.ENCERRADA) {
      if (atual.ultimoRelatorio &&
          atual.ultimoRelatorio.motivo === 'sem_avaliacao_neste_semestre') {
        return atual.ultimoRelatorio;
      }
      throw new Error('A rodada já foi encerrada por outra rotina. Nenhuma alteração foi feita.');
    }
    if (atual.estado !== COLLECTION_STATES_2027_1.ABERTA &&
        atual.estado !== COLLECTION_STATES_2027_1.PREPARACAO) {
      throw new Error('Estado da coleta incompatível com cancelamento administrativo: ' + atual.estado);
    }

    var encerradoEm = new Date().toISOString();
    var relatorio = {
      status: 'sucesso',
      rodada: CONFIG_2027_1.RODADA,
      estado: COLLECTION_STATES_2027_1.ENCERRADA,
      motivo: 'sem_avaliacao_neste_semestre',
      mensagem: 'Não haverá avaliação dos atletas no primeiro semestre de 2027.',
      encerradoEm: encerradoEm,
      rankingGerado: false,
      dadosExistentesPreservados: true
    };

    setCollectionState2027_1_(COLLECTION_STATES_2027_1.ENCERRADA, {
      iniciadoEm: atual.iniciadoEm || '',
      encerradoEm: encerradoEm,
      erro: '',
      relatorio: relatorio
    });
    Logger.log(JSON.stringify(relatorio, null, 2));
    return relatorio;
  } finally {
    lock.releaseLock();
  }
}

function encerrarVotacao2027_1() {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  var stateChanged = false;
  var rankingSheet = null;
  var rankingSnapshot = null;
  var mediasSheet = null;
  var mediasSnapshot = null;
  var mediasExisted = false;
  var medianaSheet = null;
  var medianaSnapshot = null;
  var medianaExisted = false;
  var modaSheet = null;
  var modaSnapshot = null;
  var modaExisted = false;
  var outliersSheet = null;
  var outliersSnapshot = null;
  var outliersExisted = false;
  var rankingSemOutliersSheet = null;
  var rankingSemOutliersSnapshot = null;
  var rankingSemOutliersExisted = false;
  var startedAt = new Date();

  try {
    lock.waitLock(30000);
    lockAcquired = true;

    var current = getCollectionState2027_1_();
    if (current.estado === COLLECTION_STATES_2027_1.ENCERRANDO) {
      throw new Error('Já existe um encerramento em andamento.');
    }

    setCollectionState2027_1_(COLLECTION_STATES_2027_1.ENCERRANDO, {
      iniciadoEm: toIsoString_(startedAt),
      encerradoEm: '',
      erro: ''
    });
    stateChanged = true;

    var ss = getOperationalSpreadsheet_();
    mediasExisted = Boolean(
      ss.getSheetByName(CONFIG_2027_1.ABA_MEDIAS)
    );
    medianaExisted = Boolean(
      ss.getSheetByName(CONFIG_2027_1.ABA_MEDIANA)
    );
    modaExisted = Boolean(
      ss.getSheetByName(CONFIG_2027_1.ABA_MODA)
    );
    outliersExisted = Boolean(
      ss.getSheetByName(CONFIG_2027_1.ABA_OUTLIERS)
    );
    rankingSemOutliersExisted = Boolean(
      ss.getSheetByName(CONFIG_2027_1.ABA_RANKING_SEM_OUTLIERS)
    );

    ensureOperationalStructure_(ss);

    rankingSheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RANKING);
    rankingSnapshot = snapshotSheet2027_1_(rankingSheet);

    mediasSheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_MEDIAS);
    mediasSnapshot = snapshotSheet2027_1_(mediasSheet);

    medianaSheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_MEDIANA);
    medianaSnapshot = snapshotSheet2027_1_(medianaSheet);

    modaSheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_MODA);
    modaSnapshot = snapshotSheet2027_1_(modaSheet);

    outliersSheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_OUTLIERS);
    outliersSnapshot = snapshotSheet2027_1_(outliersSheet);

    rankingSemOutliersSheet = ensureOperationalSheet_(
      ss,
      CONFIG_2027_1.ABA_RANKING_SEM_OUTLIERS
    );
    rankingSemOutliersSnapshot = snapshotSheet2027_1_(rankingSemOutliersSheet);

    recalcularRanking2027_1_();
    var semOutliers = recalcularRankingSemOutliers2027_1_();

    var completedAt = new Date();
    var report = {
      status: 'sucesso',
      rodada: CONFIG_2027_1.RODADA,
      estado: COLLECTION_STATES_2027_1.ENCERRADA,
      iniciadoEm: toIsoString_(startedAt),
      encerradoEm: toIsoString_(completedAt),
      avaliadoresFinalizados: countCurrentRoundVotes_(),
      respostasRegistradas: countCurrentRoundResponses2027_1_(),
      atletasNoRanking: Math.max(0, rankingSheet.getLastRow() - 1),
      atletasNoRankingSemOutliers: Math.max(
        0,
        rankingSemOutliersSheet.getLastRow() - 1
      ),
      abaMedias: CONFIG_2027_1.ABA_MEDIAS,
      abaMediana: CONFIG_2027_1.ABA_MEDIANA,
      abaModa: CONFIG_2027_1.ABA_MODA,
      valoresOutliersRemovidos: semOutliers.valoresRemovidos,
      totalPassagensCalculadas: semOutliers.totalPassagensCalculadas,
      maximoPassagensCalculadas: semOutliers.maximoPassagensCalculadas,
      limitePassagens: CONFIG_2027_1.MAX_PASSAGENS_OUTLIERS
    };

    setCollectionState2027_1_(COLLECTION_STATES_2027_1.ENCERRADA, {
      iniciadoEm: report.iniciadoEm,
      encerradoEm: report.encerradoEm,
      erro: '',
      relatorio: report
    });

    Logger.log(JSON.stringify(report, null, 2));
    return report;
  } catch (err) {
    var rollbackErrors = [];

    if (lockAcquired && stateChanged) {
      if (rankingSheet && rankingSnapshot) {
        try {
          restoreSheetSnapshot2027_1_(rankingSheet, rankingSnapshot);
        } catch (rankingRollbackErr) {
          rollbackErrors.push(
            'Ranking: ' +
            (rankingRollbackErr.message || String(rankingRollbackErr))
          );
        }
      }

      if (mediasSheet) {
        try {
          if (mediasExisted && mediasSnapshot) {
            restoreSheetSnapshot2027_1_(mediasSheet, mediasSnapshot);
          } else {
            ss.deleteSheet(mediasSheet);
          }
        } catch (mediasRollbackErr) {
          rollbackErrors.push(
            'Médias: ' +
            (mediasRollbackErr.message || String(mediasRollbackErr))
          );
        }
      }

      if (medianaSheet) {
        try {
          if (medianaExisted && medianaSnapshot) {
            restoreSheetSnapshot2027_1_(medianaSheet, medianaSnapshot);
          } else {
            ss.deleteSheet(medianaSheet);
          }
        } catch (medianaRollbackErr) {
          rollbackErrors.push(
            'Mediana: ' +
            (medianaRollbackErr.message || String(medianaRollbackErr))
          );
        }
      }

      if (modaSheet) {
        try {
          if (modaExisted && modaSnapshot) {
            restoreSheetSnapshot2027_1_(modaSheet, modaSnapshot);
          } else {
            ss.deleteSheet(modaSheet);
          }
        } catch (modaRollbackErr) {
          rollbackErrors.push(
            'Moda: ' +
            (modaRollbackErr.message || String(modaRollbackErr))
          );
        }
      }

      if (outliersSheet) {
        try {
          if (outliersExisted && outliersSnapshot) {
            restoreSheetSnapshot2027_1_(outliersSheet, outliersSnapshot);
          } else {
            ss.deleteSheet(outliersSheet);
          }
        } catch (outliersRollbackErr) {
          rollbackErrors.push(
            'Outliers: ' +
            (outliersRollbackErr.message || String(outliersRollbackErr))
          );
        }
      }

      if (rankingSemOutliersSheet) {
        try {
          if (rankingSemOutliersExisted && rankingSemOutliersSnapshot) {
            restoreSheetSnapshot2027_1_(
              rankingSemOutliersSheet,
              rankingSemOutliersSnapshot
            );
          } else {
            ss.deleteSheet(rankingSemOutliersSheet);
          }
        } catch (semOutliersRollbackErr) {
          rollbackErrors.push(
            'Ranking - Sem outliers: ' +
            (semOutliersRollbackErr.message || String(semOutliersRollbackErr))
          );
        }
      }

      var failedAt = new Date();
      var errorReport = {
        status: 'erro',
        rodada: CONFIG_2027_1.RODADA,
        estado: COLLECTION_STATES_2027_1.ERRO,
        iniciadoEm: toIsoString_(startedAt),
        encerradoEm: toIsoString_(failedAt),
        message: (err.message || String(err)) +
          (rollbackErrors.length
            ? ' | Falhas no rollback: ' + rollbackErrors.join('; ')
            : '')
      };

      setCollectionState2027_1_(COLLECTION_STATES_2027_1.ERRO, {
        iniciadoEm: errorReport.iniciadoEm,
        encerradoEm: errorReport.encerradoEm,
        erro: errorReport.message,
        relatorio: errorReport
      });

      Logger.log(JSON.stringify(errorReport, null, 2));
    } else {
      Logger.log('Encerramento não iniciado: ' + (err.message || String(err)));
    }

    throw err;
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

/**
 * Recalcula o ranking original, sem alterar a lógica já utilizada pelo sistema.
 */
function recalcularRanking2027_1_() {
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RESPOSTAS);
  var data = sheet.getDataRange().getValues();
  var grouped = {};

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (String(row[7] || '') !== CONFIG_2027_1.RODADA) continue;

    var atleta = String(row[2] || '').trim();
    if (!atleta) continue;

    if (!grouped[atleta]) {
      grouped[atleta] = { pos: [], nota: [], vel: [], mov: [] };
    }

    grouped[atleta].pos.push(normalizarPosicao_(row[3]));
    grouped[atleta].nota.push(clampInt_(row[4], 0, 10));
    grouped[atleta].vel.push(clampInt_(row[5], 0, 5));
    grouped[atleta].mov.push(clampInt_(row[6], 0, 5));
  }

  var header = getRankingHeader2027_1_();
  var rows = [header];
  var names = Object.keys(grouped).sort();

  for (var n = 0; n < names.length; n++) {
    var name = names[n];
    var g = grouped[name];

    rows.push(buildRankingRow2027_1_(
      name,
      g.nota.length,
      g.pos,
      g.nota,
      g.vel,
      g.mov
    ));
  }

  sortRankingRows2027_1_(rows);
  writeRankingRows2027_1_(
    ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RANKING, true),
    rows,
    header.length
  );
}


/**
 * Cria ou atualiza as abas "Médias", "Mediana", "Moda",
 * "Outliers" e "Ranking - Sem outliers".
 *
 * A aba Respostas e o Ranking original não são modificados.
 * Cada atleta e variável são recalculados iterativamente até uma passagem
 * não encontrar nenhum novo outlier. O limite de segurança é definido por
 * CONFIG_2027_1.MAX_PASSAGENS_OUTLIERS.
 */
function recalcularRankingSemOutliers2027_1_() {
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RESPOSTAS);
  var data = sheet.getDataRange().getValues();
  var grouped = {};

  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    if (String(row[7] || '') !== CONFIG_2027_1.RODADA) continue;

    var atleta = String(row[2] || '').trim();
    if (!atleta) continue;

    if (!grouped[atleta]) {
      grouped[atleta] = { pos: [], nota: [], vel: [], mov: [] };
    }

    var metadata = {
      atleta: atleta,
      avaliador: String(row[1] || '').trim(),
      timestamp: row[0] || '',
      linhaRespostas: i + 1,
      submissionId: String(row[8] || '').trim(),
      rodada: String(row[7] || '').trim()
    };

    var posicao = normalizarPosicao_(row[3]);
    if (posicao) {
      grouped[atleta].pos.push(
        criarRegistroOutlier2027_1_(posicao, metadata)
      );
    }

    grouped[atleta].nota.push(
      criarRegistroOutlier2027_1_(clampInt_(row[4], 0, 10), metadata)
    );
    grouped[atleta].vel.push(
      criarRegistroOutlier2027_1_(clampInt_(row[5], 0, 5), metadata)
    );
    grouped[atleta].mov.push(
      criarRegistroOutlier2027_1_(clampInt_(row[6], 0, 5), metadata)
    );
  }

  var header = getRankingHeader2027_1_();
  var estatisticaHeader = getEstatisticaHeader2027_1_();
  var rankingRows = [header];
  var mediasRows = [estatisticaHeader];
  var medianaRows = [estatisticaHeader];
  var modaRows = [estatisticaHeader];
  var outliers = [];
  var names = Object.keys(grouped).sort();
  var totalPassagensCalculadas = 0;
  var maximoPassagensCalculadas = 0;

  for (var n = 0; n < names.length; n++) {
    var name = names[n];
    var g = grouped[name];

    var posControle = filtrarPosicoesOutliersIterativo2027_1_(
      g.pos,
      name
    );
    var notaControle = filtrarOutliersIterativo2027_1_(
      g.nota,
      3,
      4,
      name,
      'Nota'
    );
    var velControle = filtrarOutliersIterativo2027_1_(
      g.vel,
      2,
      3,
      name,
      'Velocidade'
    );
    var movControle = filtrarOutliersIterativo2027_1_(
      g.mov,
      2,
      3,
      name,
      'Movimentação'
    );

    var resultados = [
      posControle,
      notaControle,
      velControle,
      movControle
    ];

    for (var r = 0; r < resultados.length; r++) {
      totalPassagensCalculadas += resultados[r].passagensCalculadas;
      maximoPassagensCalculadas = Math.max(
        maximoPassagensCalculadas,
        resultados[r].passagensCalculadas
      );
      outliers = outliers.concat(resultados[r].outliers);
    }

    rankingRows.push(buildRankingRow2027_1_(
      name,
      g.nota.length,
      posControle.valores,
      notaControle.valores,
      velControle.valores,
      movControle.valores
    ));

    mediasRows.push(buildEstatisticaRow2027_1_(
      name,
      posControle.valores,
      notaControle.valores,
      velControle.valores,
      movControle.valores,
      'media'
    ));

    medianaRows.push(buildEstatisticaRow2027_1_(
      name,
      posControle.valores,
      notaControle.valores,
      velControle.valores,
      movControle.valores,
      'mediana'
    ));

    modaRows.push(buildEstatisticaRow2027_1_(
      name,
      posControle.valores,
      notaControle.valores,
      velControle.valores,
      movControle.valores,
      'moda'
    ));
  }

  sortRankingRows2027_1_(rankingRows);
  sortEstatisticaRows2027_1_(mediasRows);
  sortEstatisticaRows2027_1_(medianaRows);
  sortEstatisticaRows2027_1_(modaRows);
  ordenarOutliers2027_1_(outliers);

  var mediasSheet = ensureOperationalSheet_(
    ss,
    CONFIG_2027_1.ABA_MEDIAS,
    true
  );
  escreverEstatistica2027_1_(mediasSheet, mediasRows, '0.00');

  var medianaSheet = ensureOperationalSheet_(
    ss,
    CONFIG_2027_1.ABA_MEDIANA,
    true
  );
  escreverEstatistica2027_1_(medianaSheet, medianaRows, '0.00');

  var modaSheet = ensureOperationalSheet_(
    ss,
    CONFIG_2027_1.ABA_MODA,
    true
  );
  escreverEstatistica2027_1_(modaSheet, modaRows, '0');

  var outliersSheet = ensureOperationalSheet_(
    ss,
    CONFIG_2027_1.ABA_OUTLIERS,
    true
  );
  escreverOutliers2027_1_(outliersSheet, outliers);

  var rankingSemOutliersSheet = ensureOperationalSheet_(
    ss,
    CONFIG_2027_1.ABA_RANKING_SEM_OUTLIERS,
    true
  );
  writeRankingRows2027_1_(
    rankingSemOutliersSheet,
    rankingRows,
    header.length
  );

  posicionarAbasFinais2027_1_(
    ss,
    mediasSheet,
    medianaSheet,
    modaSheet,
    outliersSheet,
    rankingSemOutliersSheet
  );

  var report = {
    status: 'sucesso',
    rodada: CONFIG_2027_1.RODADA,
    abaMedias: CONFIG_2027_1.ABA_MEDIAS,
    abaMediana: CONFIG_2027_1.ABA_MEDIANA,
    abaModa: CONFIG_2027_1.ABA_MODA,
    abaOutliers: CONFIG_2027_1.ABA_OUTLIERS,
    abaRanking: CONFIG_2027_1.ABA_RANKING_SEM_OUTLIERS,
    atletas: Math.max(0, rankingRows.length - 1),
    valoresRemovidos: outliers.length,
    totalPassagensCalculadas: totalPassagensCalculadas,
    maximoPassagensCalculadas: maximoPassagensCalculadas,
    limitePassagens: CONFIG_2027_1.MAX_PASSAGENS_OUTLIERS
  };

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}


/**
 * Execução manual pelo editor do Apps Script, sem encerrar a coleta.
 */
function recalcularRankingSemOutliers2027_1() {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(30000);
    lockAcquired = true;
    return recalcularRankingSemOutliers2027_1_();
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}


function getRankingHeader2027_1_() {
  return [
    'Atleta',
    'Nº Votos',
    'Posição (Moda)',
    'Média Técnica',
    'Média Velocidade',
    'Média Movimentação',
    'Mediana Técnica',
    'Mediana Velocidade',
    'Mediana Movimentação',
    'Moda Técnica',
    'Moda Velocidade',
    'Moda Movimentação',
    'CV Técnica (%)',
    'CV Velocidade (%)',
    'CV Movimentação (%)'
  ];
}


function buildRankingRow2027_1_(name, numeroVotos, pos, nota, vel, mov) {
  return [
    name,
    numeroVotos,
    modePos_(pos),
    round2_(avg_(nota)),
    round2_(avg_(vel)),
    round2_(avg_(mov)),
    round2_(median_(nota)),
    round2_(median_(vel)),
    round2_(median_(mov)),
    modeNum_(nota),
    modeNum_(vel),
    modeNum_(mov),
    round2_(cv_(nota)),
    round2_(cv_(vel)),
    round2_(cv_(mov))
  ];
}


function sortRankingRows2027_1_(rows) {
  if (rows.length <= 1) return;

  rows.splice.apply(
    rows,
    [1, rows.length - 1].concat(
      rows.slice(1).sort(function(a, b) {
        return b[6] - a[6];
      })
    )
  );
}


function writeRankingRows2027_1_(sheet, rows, columns) {
  var filter = sheet.getFilter();
  if (filter) filter.remove();

  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, columns).setValues(rows);
  sheet.setFrozenRows(1);

  sheet.getRange(1, 1, 1, columns)
    .setFontWeight('bold')
    .setFontColor('#ffffff')
    .setBackground('#1f4e78')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);

  if (rows.length > 1) {
    sheet.getRange(2, 4, rows.length - 1, 12).setNumberFormat('0.00');
    sheet.getRange(1, 1, rows.length, columns).createFilter();
  }

  sheet.autoResizeColumns(1, columns);
}


function getEstatisticaHeader2027_1_() {
  return [
    'Atleta',
    'Posição (Moda)',
    'Nota',
    'Velocidade',
    'Movimentação'
  ];
}


function buildEstatisticaRow2027_1_(
  name,
  pos,
  nota,
  vel,
  mov,
  tipo
) {
  var calcular = null;

  if (tipo === 'media') {
    calcular = function(valores) {
      return round2_(avg_(valores));
    };
  } else if (tipo === 'mediana') {
    calcular = function(valores) {
      return round2_(median_(valores));
    };
  } else if (tipo === 'moda') {
    calcular = function(valores) {
      return modeNum_(valores);
    };
  } else {
    throw new Error('Tipo de estatística inválido: ' + tipo + '.');
  }

  return [
    name,
    modePos_(pos),
    calcular(nota),
    calcular(vel),
    calcular(mov)
  ];
}


function sortEstatisticaRows2027_1_(rows) {
  if (rows.length <= 1) return;

  rows.splice.apply(
    rows,
    [1, rows.length - 1].concat(
      rows.slice(1).sort(function(a, b) {
        var nota = Number(b[2] || 0) - Number(a[2] || 0);
        if (nota !== 0) return nota;

        var velocidade = Number(b[3] || 0) - Number(a[3] || 0);
        if (velocidade !== 0) return velocidade;

        var movimentacao = Number(b[4] || 0) - Number(a[4] || 0);
        if (movimentacao !== 0) return movimentacao;

        return String(a[0] || '').localeCompare(String(b[0] || ''));
      })
    )
  );
}


function escreverEstatistica2027_1_(sheet, rows, numberFormat) {
  var filter = sheet.getFilter();
  if (filter) filter.remove();

  var columns = getEstatisticaHeader2027_1_().length;

  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, columns).setValues(rows);
  sheet.setFrozenRows(1);

  sheet.getRange(1, 1, 1, columns)
    .setFontWeight('bold')
    .setFontColor('#ffffff')
    .setBackground('#548235')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);

  if (rows.length > 1) {
    sheet.getRange(2, 3, rows.length - 1, 3)
      .setNumberFormat(numberFormat);
    sheet.getRange(1, 1, rows.length, columns).createFilter();
  }

  sheet.autoResizeColumns(1, columns);
  sheet.setColumnWidth(1, Math.max(sheet.getColumnWidth(1), 180));
}


function criarRegistroOutlier2027_1_(valor, metadata) {
  return {
    valor: valor,
    atleta: metadata.atleta,
    avaliador: metadata.avaliador,
    timestamp: metadata.timestamp,
    linhaRespostas: metadata.linhaRespostas,
    submissionId: metadata.submissionId,
    rodada: metadata.rodada
  };
}


function filtrarOutliersIterativo2027_1_(
  registros,
  diferencaRevisar,
  diferencaForte,
  atleta,
  variavel
) {
  var mantidos = registros ? registros.slice() : [];
  var outliers = [];
  var passagensCalculadas = 0;
  var estabilizado = false;

  if (mantidos.length < 8) {
    return {
      valores: extrairValoresOutliers2027_1_(mantidos),
      registros: mantidos,
      outliers: outliers,
      passagensCalculadas: 0,
      estabilizado: true
    };
  }

  for (
    var passagem = 1;
    passagem <= CONFIG_2027_1.MAX_PASSAGENS_OUTLIERS;
    passagem++
  ) {
    passagensCalculadas++;

    var resultado = detectarOutliersNumericosUmaPassagem2027_1_(
      mantidos,
      diferencaRevisar,
      diferencaForte,
      atleta,
      variavel,
      passagem
    );

    if (!resultado.removidos.length) {
      estabilizado = true;
      break;
    }

    if (!resultado.mantidos.length && mantidos.length) {
      break;
    }

    mantidos = resultado.mantidos;
    outliers = outliers.concat(resultado.removidos);

    if (mantidos.length < 8) {
      estabilizado = true;
      break;
    }
  }

  return {
    valores: extrairValoresOutliers2027_1_(mantidos),
    registros: mantidos,
    outliers: outliers,
    passagensCalculadas: passagensCalculadas,
    estabilizado: estabilizado
  };
}


function detectarOutliersNumericosUmaPassagem2027_1_(
  registros,
  diferencaRevisar,
  diferencaForte,
  atleta,
  variavel,
  passagem
) {
  var valores = extrairValoresOutliers2027_1_(registros).sort(function(a, b) {
    return a - b;
  });

  if (valores.length < 8) {
    return { mantidos: registros.slice(), removidos: [] };
  }

  var mediana = median_(valores);
  var q1 = percentilLinear2027_1_(valores, 0.25);
  var q3 = percentilLinear2027_1_(valores, 0.75);
  var iqr = q3 - q1;
  var limiteInferior = q1 - 1.5 * iqr;
  var limiteSuperior = q3 + 1.5 * iqr;
  var frequencias = {};

  for (var i = 0; i < valores.length; i++) {
    var chave = String(valores[i]);
    frequencias[chave] = (frequencias[chave] || 0) + 1;
  }

  var mantidos = [];
  var removidos = [];

  for (var r = 0; r < registros.length; r++) {
    var registro = registros[r];
    var valor = Number(registro.valor);
    var foraDasCercas =
      valor < limiteInferior ||
      valor > limiteSuperior;

    var diferenca = Math.abs(valor - mediana);
    var frequencia = frequencias[String(valor)] || 0;
    var proporcao = frequencia / valores.length;
    var severidade = '';

    if (
      foraDasCercas &&
      diferenca >= diferencaForte &&
      proporcao <= 0.10
    ) {
      severidade = 'Discrepante forte';
    } else if (
      foraDasCercas &&
      diferenca >= diferencaRevisar &&
      proporcao <= 0.15
    ) {
      severidade = 'Revisar';
    }

    if (!severidade) {
      mantidos.push(registro);
      continue;
    }

    removidos.push(criarOutlierEncontrado2027_1_(registro, {
      atleta: atleta,
      variavel: variavel,
      passagem: passagem,
      severidade: severidade,
      referencia: mediana,
      mediana: mediana,
      q1: q1,
      q3: q3,
      iqr: iqr,
      limiteInferior: limiteInferior,
      limiteSuperior: limiteSuperior,
      wilsonInferior: '',
      frequencia: frequencia,
      totalAntes: valores.length,
      proporcao: proporcao,
      criterio:
        'Fora das cercas de Tukey; diferença absoluta mínima ' +
        (severidade === 'Discrepante forte'
          ? diferencaForte + '; frequência ≤ 10%'
          : diferencaRevisar + '; frequência ≤ 15%')
    }));
  }

  return { mantidos: mantidos, removidos: removidos };
}


function filtrarPosicoesOutliersIterativo2027_1_(registros, atleta) {
  var mantidos = registros ? registros.slice() : [];
  var outliers = [];
  var passagensCalculadas = 0;
  var estabilizado = false;

  if (mantidos.length < 10) {
    return {
      valores: extrairValoresOutliers2027_1_(mantidos),
      registros: mantidos,
      outliers: outliers,
      passagensCalculadas: 0,
      estabilizado: true
    };
  }

  for (
    var passagem = 1;
    passagem <= CONFIG_2027_1.MAX_PASSAGENS_OUTLIERS;
    passagem++
  ) {
    passagensCalculadas++;

    var resultado = detectarOutliersPosicaoUmaPassagem2027_1_(
      mantidos,
      atleta,
      passagem
    );

    if (!resultado.removidos.length) {
      estabilizado = true;
      break;
    }

    if (!resultado.mantidos.length && mantidos.length) {
      break;
    }

    mantidos = resultado.mantidos;
    outliers = outliers.concat(resultado.removidos);

    if (mantidos.length < 10) {
      estabilizado = true;
      break;
    }
  }

  return {
    valores: extrairValoresOutliers2027_1_(mantidos),
    registros: mantidos,
    outliers: outliers,
    passagensCalculadas: passagensCalculadas,
    estabilizado: estabilizado
  };
}


function detectarOutliersPosicaoUmaPassagem2027_1_(
  registros,
  atleta,
  passagem
) {
  if (registros.length < 10) {
    return { mantidos: registros.slice(), removidos: [] };
  }

  var frequencias = {};
  for (var i = 0; i < registros.length; i++) {
    var posicao = normalizarPosicao_(registros[i].valor);
    if (posicao) {
      frequencias[posicao] = (frequencias[posicao] || 0) + 1;
    }
  }

  var ordem = ['G', 'D', 'M', 'A'];
  var maiorFrequencia = 0;
  var modas = [];

  for (var j = 0; j < ordem.length; j++) {
    var item = ordem[j];
    var frequencia = frequencias[item] || 0;

    if (frequencia > maiorFrequencia) {
      maiorFrequencia = frequencia;
      modas = [item];
    } else if (
      frequencia === maiorFrequencia &&
      frequencia > 0
    ) {
      modas.push(item);
    }
  }

  if (modas.length !== 1) {
    return { mantidos: registros.slice(), removidos: [] };
  }

  var moda = modas[0];
  var wilsonInferior = limiteInferiorWilson2027_1_(
    maiorFrequencia,
    registros.length
  );

  if (wilsonInferior < 0.60) {
    return { mantidos: registros.slice(), removidos: [] };
  }

  var mantidos = [];
  var removidos = [];

  for (var r = 0; r < registros.length; r++) {
    var registro = registros[r];
    var valor = normalizarPosicao_(registro.valor);
    var frequenciaValor = frequencias[valor] || 0;
    var proporcao = frequenciaValor / registros.length;
    if (valor === moda || proporcao > 0.10) {
      mantidos.push(registro);
      continue;
    }

    removidos.push(criarOutlierEncontrado2027_1_(registro, {
      atleta: atleta,
      variavel: 'Posição',
      passagem: passagem,
      severidade: 'Revisar',
      referencia: moda,
      mediana: '',
      q1: '',
      q3: '',
      iqr: '',
      limiteInferior: '',
      limiteSuperior: '',
      wilsonInferior: wilsonInferior,
      frequencia: frequenciaValor,
      totalAntes: registros.length,
      proporcao: proporcao,
      criterio:
        'Posição não modal com frequência ≤ 10%; ' +
        'limite inferior do IC95% de Wilson da moda ≥ 60%'
    }));
  }

  return { mantidos: mantidos, removidos: removidos };
}


function criarOutlierEncontrado2027_1_(registro, diagnostico) {
  return {
    atleta: diagnostico.atleta,
    variavel: diagnostico.variavel,
    valor: registro.valor,
    passagem: diagnostico.passagem,
    severidade: diagnostico.severidade,
    avaliador: registro.avaliador,
    timestamp: registro.timestamp,
    linhaRespostas: registro.linhaRespostas,
    submissionId: registro.submissionId,
    rodada: registro.rodada,
    totalAntes: diagnostico.totalAntes,
    frequencia: diagnostico.frequencia,
    proporcao: diagnostico.proporcao,
    referencia: diagnostico.referencia,
    mediana: diagnostico.mediana,
    q1: diagnostico.q1,
    q3: diagnostico.q3,
    iqr: diagnostico.iqr,
    limiteInferior: diagnostico.limiteInferior,
    limiteSuperior: diagnostico.limiteSuperior,
    wilsonInferior: diagnostico.wilsonInferior,
    criterio: diagnostico.criterio
  };
}


function extrairValoresOutliers2027_1_(registros) {
  var valores = [];
  for (var i = 0; i < registros.length; i++) {
    valores.push(registros[i].valor);
  }
  return valores;
}


function getOutliersHeader2027_1_() {
  return [
    'Atleta',
    'Variável',
    'Valor removido',
    'Passagem',
    'Severidade',
    'Avaliador',
    'Timestamp',
    'Linha Respostas',
    'Submission ID',
    'Rodada',
    'N antes da passagem',
    'Frequência do valor',
    'Proporção do valor (%)',
    'Referência',
    'Mediana',
    'Q1',
    'Q3',
    'IQR',
    'Limite inferior',
    'Limite superior',
    'Wilson inferior',
    'Critério'
  ];
}


function escreverOutliers2027_1_(sheet, outliers) {
  var filter = sheet.getFilter();
  if (filter) filter.remove();

  var header = getOutliersHeader2027_1_();
  var rows = [header];

  for (var i = 0; i < outliers.length; i++) {
    var item = outliers[i];
    rows.push([
      item.atleta,
      item.variavel,
      item.valor,
      item.passagem,
      item.severidade,
      item.avaliador,
      item.timestamp,
      item.linhaRespostas,
      item.submissionId,
      item.rodada,
      item.totalAntes,
      item.frequencia,
      item.proporcao * 100,
      item.referencia,
      item.mediana,
      item.q1,
      item.q3,
      item.iqr,
      item.limiteInferior,
      item.limiteSuperior,
      item.wilsonInferior,
      item.criterio
    ]);
  }

  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, header.length).setValues(rows);
  sheet.setFrozenRows(1);

  sheet.getRange(1, 1, 1, header.length)
    .setFontWeight('bold')
    .setFontColor('#ffffff')
    .setBackground('#9c0006')
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);

  if (rows.length > 1) {
    sheet.getRange(2, 7, rows.length - 1, 1)
      .setNumberFormat('dd/MM/yyyy HH:mm:ss');
    sheet.getRange(2, 13, rows.length - 1, 1)
      .setNumberFormat('0.00');
    sheet.getRange(2, 15, rows.length - 1, 7)
      .setNumberFormat('0.00');
    sheet.getRange(1, 1, rows.length, header.length).createFilter();
  }

  sheet.autoResizeColumns(1, header.length);
  sheet.setColumnWidth(22, 420);
}


function ordenarOutliers2027_1_(outliers) {
  var ordemVariavel = {
    'Posição': 0,
    'Nota': 1,
    'Velocidade': 2,
    'Movimentação': 3
  };

  outliers.sort(function(a, b) {
    var atletaA = String(a.atleta || '').toLowerCase();
    var atletaB = String(b.atleta || '').toLowerCase();
    if (atletaA < atletaB) return -1;
    if (atletaA > atletaB) return 1;

    var variavelA = ordemVariavel[a.variavel];
    var variavelB = ordemVariavel[b.variavel];
    if (variavelA !== variavelB) return variavelA - variavelB;
    if (a.passagem !== b.passagem) return a.passagem - b.passagem;
    return a.linhaRespostas - b.linhaRespostas;
  });
}


function posicionarAbasFinais2027_1_(
  ss,
  mediasSheet,
  medianaSheet,
  modaSheet,
  outliersSheet,
  rankingSemOutliersSheet
) {
  // Ordem final obrigatória:
  // Médias, Mediana, Moda, Outliers, Ranking - Sem outliers.
  // Assim, Outliers e Ranking - Sem outliers permanecem como as duas últimas.
  var sheets = [
    mediasSheet,
    medianaSheet,
    modaSheet,
    outliersSheet,
    rankingSemOutliersSheet
  ];

  for (var i = 0; i < sheets.length; i++) {
    ss.setActiveSheet(sheets[i]);
    ss.moveActiveSheet(ss.getNumSheets());
  }
}


function percentilLinear2027_1_(valoresOrdenados, proporcao) {
  if (!valoresOrdenados.length) return 0;
  if (valoresOrdenados.length === 1) return valoresOrdenados[0];

  var posicao = (valoresOrdenados.length - 1) * proporcao;
  var inferior = Math.floor(posicao);
  var superior = Math.ceil(posicao);

  if (inferior === superior) return valoresOrdenados[inferior];

  return valoresOrdenados[inferior] +
    (valoresOrdenados[superior] - valoresOrdenados[inferior]) *
    (posicao - inferior);
}


function limiteInferiorWilson2027_1_(sucessos, total) {
  if (!total) return 0;

  var z = 1.959963984540054;
  var proporcao = sucessos / total;
  var denominador = 1 + (z * z) / total;
  var centro =
    (proporcao + (z * z) / (2 * total)) /
    denominador;
  var margem =
    z *
    Math.sqrt(
      (
        proporcao * (1 - proporcao) +
        (z * z) / (4 * total)
      ) /
      total
    ) /
    denominador;

  return centro - margem;
}


// ─────────────────────────────────────────────────────────────
// Estrutura das abas
// ─────────────────────────────────────────────────────────────

function getOperationalSpreadsheet_() {
  return SpreadsheetApp.openByUrl(CONFIG_2027_1.URL_AVALIACAO_2027_1);
}

function ensureOperationalStructure_(ss) {
  // Criar e validar abas somente na preparação manual ou no encerramento.
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RESPOSTAS, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_CONTROLE, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RASCUNHO, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RANKING, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_CREDENCIAIS, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_SUBMISSOES, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_MEDIAS, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_MEDIANA, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_MODA, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_OUTLIERS, true);
  ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RANKING_SEM_OUTLIERS, true);
}

function ensureOperationalSheet_(ss, name, allowInitialization) {
  var sheet = ss.getSheetByName(name);

  // Caminho cotidiano: buscar a aba existente, sem escrever ou criar nada.
  if (!allowInitialization) {
    if (!sheet) {
      throw new Error(
        'Aba operacional "' + name + '" ausente. Execute prepararPlanilhaOperacional2027_1() ' +
        'para criar ou verificar a estrutura antes de usar o aplicativo.'
      );
    }
    return sheet;
  }

  // Somente a preparação e os cálculos explícitos podem criar uma aba.
  if (!sheet) sheet = ss.insertSheet(name);

  var headers = null;
  if (name === CONFIG_2027_1.ABA_RESPOSTAS) {
    headers = ['timestamp', 'avaliador', 'atleta_avaliado', 'posicao', 'nota', 'velocidade', 'movimentacao', 'rodada', 'submission_id'];
  } else if (name === CONFIG_2027_1.ABA_CONTROLE) {
    headers = ['timestamp', 'avaliador', 'status', 'rodada', 'submission_id'];
  } else if (name === CONFIG_2027_1.ABA_RASCUNHO) {
    headers = ['timestamp', 'avaliador', 'draft_json', 'rodada'];
  } else if (
    name === CONFIG_2027_1.ABA_RANKING ||
    name === CONFIG_2027_1.ABA_RANKING_SEM_OUTLIERS
  ) {
    headers = ['Atleta', 'Nº Votos', 'Posição (Moda)', 'Média Técnica', 'Média Velocidade', 'Média Movimentação', 'Mediana Técnica', 'Mediana Velocidade', 'Mediana Movimentação', 'Moda Técnica', 'Moda Velocidade', 'Moda Movimentação', 'CV Técnica (%)', 'CV Velocidade (%)', 'CV Movimentação (%)'];
  } else if (
    name === CONFIG_2027_1.ABA_MEDIAS ||
    name === CONFIG_2027_1.ABA_MEDIANA ||
    name === CONFIG_2027_1.ABA_MODA
  ) {
    headers = getEstatisticaHeader2027_1_();
  } else if (name === CONFIG_2027_1.ABA_OUTLIERS) {
    headers = getOutliersHeader2027_1_();
  } else if (name === CONFIG_2027_1.ABA_CREDENCIAIS) {
    headers = ['timestamp', 'avaliador', 'avaliador_key', 'salt', 'codigo_hash', 'status', 'ultimo_login'];
  } else if (name === CONFIG_2027_1.ABA_SUBMISSOES) {
    headers = ['timestamp', 'submission_id', 'avaliador', 'avaliador_key', 'status', 'rodada', 'votos_validos', 'message', 'updated_at'];
  }

  if (headers) {
    // Uma aba já preenchida não pode ter seus cabeçalhos regravados.
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else {
      var actualHeaders = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
      for (var i = 0; i < headers.length; i++) {
        if (String(actualHeaders[i] === null ? '' : actualHeaders[i]).trim() !== headers[i]) {
          throw new Error(
            'Cabeçalho incompatível na aba "' + name + '", coluna ' + (i + 1) +
            ': esperado "' + headers[i] + '", encontrado "' +
            String(actualHeaders[i] === null ? '' : actualHeaders[i]) +
            '". A estrutura não foi modificada.'
          );
        }
      }
    }
  }
  return sheet;
}

function findControleRow_(sheet, evaluatorKey) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var values = sheet.getRange(2, 1, last - 1, 4).getValues();
  for (var i = 0; i < values.length; i++) {
    if (nameKey_(values[i][1]) === evaluatorKey && isFinalizado_(values[i][2]) && String(values[i][3] || '') === CONFIG_2027_1.RODADA) return i + 2;
  }
  return -1;
}

function isFinalizado_(status) {
  return String(status || '').trim().toLowerCase() === 'finalizado';
}

function findDraftRow_(sheet, evaluatorKey) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;

  // A coluna C contém todo o JSON dos rascunhos. Não carregar os dados
  // de outros avaliadores para localizar a linha de um único usuário.
  var names = sheet.getRange(2, 2, last - 1, 1).getValues();
  for (var i = 0; i < names.length; i++) {
    if (nameKey_(names[i][0]) !== evaluatorKey) continue;
    var row = i + 2;
    if (String(sheet.getRange(row, 4).getValue() || '') === CONFIG_2027_1.RODADA) {
      return row;
    }
  }
  return -1;
}

function deleteDraftRow_(ss, evaluatorKey) {
  var sheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_RASCUNHO);
  var row = findDraftRow_(sheet, evaluatorKey);
  if (row > 0) sheet.deleteRow(row);
}


function findSubmissionRow_(sheet, submissionId) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var values = sheet.getRange(2, 1, last - 1, 9).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][1] || '') === submissionId && String(values[i][5] || '') === CONFIG_2027_1.RODADA) {
      return i + 2;
    }
  }
  return -1;
}

function readSubmissionResult_(sheet, row) {
  var values = sheet.getRange(row, 1, 1, 9).getValues()[0];
  return {
    submissionId: String(values[1] || ''),
    avaliador: String(values[2] || ''),
    avaliadorKey: String(values[3] || ''),
    status: String(values[4] || '').trim().toLowerCase(),
    rodada: String(values[5] || ''),
    votosValidos: Number(values[6]) || 0,
    message: String(values[7] || ''),
    updatedAt: toIsoString_(values[8] || values[0])
  };
}

function setSubmissionState_(sheet, row, submissionId, avaliador, avaliadorKey, status, votosValidos, message, updatedAt) {
  var ts = updatedAt instanceof Date ? updatedAt : new Date();
  var values = [[
    ts,
    submissionId,
    avaliador,
    avaliadorKey,
    status,
    CONFIG_2027_1.RODADA,
    Number(votosValidos) || 0,
    String(message || ''),
    ts
  ]];
  if (row > 0) sheet.getRange(row, 1, 1, 9).setValues(values);
  else sheet.appendRow(values[0]);
}

function deleteRowsBySubmissionId_(sheet, submissionId, columnIndex) {
  var last = sheet.getLastRow();
  if (last < 2) return;
  var values = sheet.getRange(2, columnIndex, last - 1, 1).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0] || '') === submissionId) sheet.deleteRow(i + 2);
  }
}

function rollbackSubmissionWrites_(sheetRespostas, sheetControle, submissionId) {
  deleteRowsBySubmissionId_(sheetRespostas, submissionId, 9);
  deleteRowsBySubmissionId_(sheetControle, submissionId, 5);
}

function countCurrentRoundVotes_() {
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2027_1.ABA_CONTROLE);
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var values = sheet.getRange(2, 1, last - 1, 4).getValues();
  var count = 0;
  for (var i = 0; i < values.length; i++) if (isFinalizado_(values[i][2]) && String(values[i][3] || '') === CONFIG_2027_1.RODADA) count++;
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
  return POSICOES_VALIDAS_2027_1[c] ? c : '';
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