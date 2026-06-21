#!/usr/bin/env python3
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "APPS_SCRIPT_2026_2.gs"
FRONTEND = ROOT / "index.html"


def require(text: str, needle: str, label: str) -> None:
    if needle not in text:
        raise RuntimeError(f"Âncora ausente ({label}): {needle[:120]}")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"Substituição {label}: esperado 1, encontrado {count}")
    return text.replace(old, new, 1)


def replace_between(text: str, start: str, end: str, replacement: str, label: str) -> str:
    i = text.find(start)
    if i < 0:
        raise RuntimeError(f"Início ausente em {label}: {start}")
    j = text.find(end, i + len(start))
    if j < 0:
        raise RuntimeError(f"Fim ausente em {label}: {end}")
    return text[:i] + replacement.rstrip() + "\n\n" + text[j:]


def find_function_end(text: str, start: int) -> int:
    brace = text.find("{", start)
    if brace < 0:
        raise RuntimeError("Abertura de função não encontrada")
    depth = 0
    quote = None
    escaped = False
    line_comment = False
    block_comment = False
    template_expr_depth = 0
    i = brace
    while i < len(text):
        c = text[i]
        n = text[i + 1] if i + 1 < len(text) else ""
        if line_comment:
            if c == "\n":
                line_comment = False
            i += 1
            continue
        if block_comment:
            if c == "*" and n == "/":
                block_comment = False
                i += 2
                continue
            i += 1
            continue
        if quote:
            if escaped:
                escaped = False
            elif c == "\\":
                escaped = True
            elif c == quote:
                quote = None
            i += 1
            continue
        if c == "/" and n == "/":
            line_comment = True
            i += 2
            continue
        if c == "/" and n == "*":
            block_comment = True
            i += 2
            continue
        if c in ("'", '"', "`"):
            quote = c
            i += 1
            continue
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    raise RuntimeError("Fim de função não encontrado")


def replace_function(text: str, name: str, replacement: str) -> str:
    pattern = re.compile(rf"(?:async\s+)?function\s+{re.escape(name)}\s*\(")
    match = pattern.search(text)
    if not match:
        raise RuntimeError(f"Função ausente: {name}")
    end = find_function_end(text, match.start())
    return text[:match.start()] + replacement.rstrip() + text[end:]


def remove_function(text: str, name: str) -> str:
    pattern = re.compile(rf"(?:async\s+)?function\s+{re.escape(name)}\s*\(")
    match = pattern.search(text)
    if not match:
        raise RuntimeError(f"Função ausente para remoção: {name}")
    end = find_function_end(text, match.start())
    while end < len(text) and text[end] in " \t":
        end += 1
    if end < len(text) and text[end] == "\n":
        end += 1
    return text[:match.start()] + text[end:]


backend = BACKEND.read_text(encoding="utf-8")

backend = replace_once(
    backend,
    "  ABA_CREDENCIAIS: 'Credenciais',\n  MAX_VOTOS_POR_ENVIO: 300,\n  SESSION_TTL_SECONDS: 21600,\n  AUTH_RESULT_TTL_SECONDS: 300,",
    "  ABA_CREDENCIAIS: 'Credenciais',\n  ABA_SUBMISSOES: 'Submissoes',\n  MAX_VOTOS_POR_ENVIO: 300,\n  SESSION_TTL_SECONDS: 21600,\n  REQUEST_RESULT_TTL_SECONDS: 600,",
    "configuração de submissões e resultados"
)

new_do_get = r'''function doGet(e) {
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
    if (p.requestStatus !== undefined) return json_(getRequestResult_(p.requestStatus || ''));

    return json_({ error: 'Parâmetro não reconhecido.' });
  } catch (err) {
    Logger.log('doGet erro: ' + err.message);
    return json_({ error: err.message || String(err) });
  }
}'''
backend = replace_between(backend, "function doGet(e) {", "function doPost(e) {", new_do_get, "doGet")

new_do_post = r'''function doPost(e) {
  JSONP_CALLBACK_ = '';

  var data = {};
  var requestId = '';
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(30000);
    lockAcquired = true;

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

    var ss = getOperationalSpreadsheet_();
    ensureOperationalStructure_(ss);
    var result;

    if (data.action === 'auth') {
      result = handleAuth_(ss, avaliadorRaw, avaliadorKey, data);
    } else {
      validateSessionOrThrow_(avaliadorRaw, data.sessionToken || data.token || '');

      if (data.action === 'checkFinalized') {
        var controle = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);
        result = { status: 'ok', exists: findControleRow_(controle, avaliadorKey) > 0 };
      } else if (data.action === 'getDraft') {
        result = getDraft_(avaliadorRaw);
        result.status = 'ok';
      } else if (data.action === 'getDefaults') {
        result = { status: 'ok', defaults: getDefaultsFromFirstRound_(avaliadorRaw) };
      } else if (data.action === 'saveDraft') {
        result = saveDraft_(ss, avaliadorRaw, avaliadorKey, data.state || {});
      } else if (data.action === 'clearDraft') {
        deleteDraftRow_(ss, avaliadorKey);
        result = { status: 'sucesso' };
      } else if (data.action === 'submitVotes' || Array.isArray(data.votos)) {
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
}'''
backend = replace_between(backend, "function doPost(e) {", "// ─────────────────────────────────────────────────────────────\n// Controle de acesso", new_do_post + "\n\n// ─────────────────────────────────────────────────────────────\n// Controle de acesso", "doPost")

new_handle_auth = r'''function handleAuth_(ss, avaliadorRaw, avaliadorKey, data) {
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

    return {
      status: 'ok',
      created: created,
      avaliador: avaliadorRaw,
      sessionToken: createSession_(avaliadorRaw, avaliadorKey),
      expiresInSeconds: CONFIG_2026_2.SESSION_TTL_SECONDS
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
    CONFIG_2026_2.REQUEST_RESULT_TTL_SECONDS
  );
}

function getRequestResult_(requestId) {
  var id = normalizeRequestId_(requestId);
  if (!id) return { status: 'erro', message: 'Identificador da requisição inválido.' };
  var cached = CacheService.getScriptCache().get('requestResult_' + id);
  if (!cached) return { status: 'pending' };
  try { return JSON.parse(cached); }
  catch (err) { return { status: 'erro', message: 'Resultado da requisição inválido.' }; }
}'''
backend = replace_between(backend, "function handleAuth_(", "function createSession_(", new_handle_auth, "autenticação e resultados assíncronos")

backend = replace_once(
    backend,
    "  return json_({ status: 'sucesso', savedAt: toIsoString_(ts) });",
    "  return { status: 'sucesso', savedAt: toIsoString_(ts) };",
    "retorno de saveDraft"
)

new_submit = r'''function submitVotes_(ss, avaliadorRaw, avaliadorKey, votos, submissionIdRaw) {
  var submissionId = normalizeRequestId_(submissionIdRaw);
  if (!submissionId) {
    return { status: 'erro', message: 'Identificador da submissão ausente ou inválido.' };
  }

  var sheetRespostas = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RESPOSTAS);
  var sheetControle = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CONTROLE);
  var sheetSubmissoes = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_SUBMISSOES);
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

  if (findControleRow_(sheetControle, avaliadorKey) > 0) {
    return { status: 'erro', message: 'Você já enviou seus votos nesta rodada.' };
  }

  if (!Array.isArray(votos)) votos = [];
  if (votos.length > CONFIG_2026_2.MAX_VOTOS_POR_ENVIO) {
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

    if (!POSICOES_VALIDAS_2026_2[posicao]) {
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
      CONFIG_2026_2.RODADA,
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
    sheetControle.appendRow([ts, avaliadorLabel, 'Finalizado', CONFIG_2026_2.RODADA, submissionId]);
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
}'''
backend = replace_function(backend, "submitVotes_", new_submit)

backend = replace_once(
    backend,
    "  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CREDENCIAIS);\n}",
    "  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_CREDENCIAIS);\n  ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_SUBMISSOES);\n}",
    "estrutura da aba Submissoes"
)

backend = replace_once(
    backend,
    "    headers = ['timestamp', 'avaliador', 'atleta_avaliado', 'posicao', 'nota', 'velocidade', 'movimentacao', 'rodada'];",
    "    headers = ['timestamp', 'avaliador', 'atleta_avaliado', 'posicao', 'nota', 'velocidade', 'movimentacao', 'rodada', 'submission_id'];",
    "cabeçalho Respostas"
)
backend = replace_once(
    backend,
    "    headers = ['timestamp', 'avaliador', 'status', 'rodada'];",
    "    headers = ['timestamp', 'avaliador', 'status', 'rodada', 'submission_id'];",
    "cabeçalho Controle"
)
backend = replace_once(
    backend,
    "  } else if (name === CONFIG_2026_2.ABA_CREDENCIAIS) {\n    headers = ['timestamp', 'avaliador', 'avaliador_key', 'salt', 'codigo_hash', 'status', 'ultimo_login'];\n  }",
    "  } else if (name === CONFIG_2026_2.ABA_CREDENCIAIS) {\n    headers = ['timestamp', 'avaliador', 'avaliador_key', 'salt', 'codigo_hash', 'status', 'ultimo_login'];\n  } else if (name === CONFIG_2026_2.ABA_SUBMISSOES) {\n    headers = ['timestamp', 'submission_id', 'avaliador', 'avaliador_key', 'status', 'rodada', 'votos_validos', 'message', 'updated_at'];\n  }",
    "cabeçalho Submissoes"
)

submission_helpers = r'''
function findSubmissionRow_(sheet, submissionId) {
  var last = sheet.getLastRow();
  if (last < 2) return -1;
  var values = sheet.getRange(2, 1, last - 1, 9).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][1] || '') === submissionId && String(values[i][5] || '') === CONFIG_2026_2.RODADA) {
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
    CONFIG_2026_2.RODADA,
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
'''
backend = replace_once(
    backend,
    "function countCurrentRoundVotes_() {",
    submission_helpers + "\nfunction countCurrentRoundVotes_() {",
    "helpers de idempotência"
)

alias_block = """\n  // Aliases entre primeira rodada e planilha atual.\n  if (s === 'joao vitor baju' || s === 'baju') return 'baju';\n  if (s === 'joao marcelo' || s === 'jm') return 'joao marcelo';\n  if (s === 'matheus goleiro' || s === 'matheus batalha' || s === 'matheus batalha matheus') return 'matheus goleiro';\n"""
backend = replace_once(backend, alias_block, "", "remoção de aliases pessoais")

BACKEND.write_text(backend, encoding="utf-8", newline="\n")

frontend = FRONTEND.read_text(encoding="utf-8")
frontend = replace_once(
    frontend,
    "  let finalSubmissionInProgress = false;\n  let lastDraftHash = '';",
    "  let finalSubmissionInProgress = false;\n  let activeSubmissionId = '';\n  let lastDraftHash = '';",
    "estado de submissionId"
)
frontend = replace_once(
    frontend,
    "  function tokenParam() { return `token=${encodeURIComponent(sessionToken)}`; }\n",
    "  function generateRequestId() {\n    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();\n    return 'req_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2) + '_' + Math.random().toString(36).slice(2);\n  }\n",
    "remoção de token em query string"
)

frontend = remove_function(frontend, "waitForFinalSubmissionConfirmation")

new_api_post = r'''async function waitForRequestResult(requestId, timeoutMs = 60000) {
    const deadline = Date.now() + timeoutMs;
    let delay = 300;

    while (Date.now() < deadline) {
      await wait(delay);
      const result = await apiGet(`requestStatus=${encodeURIComponent(requestId)}`);
      if (!result || result.status === 'pending') {
        delay = Math.min(1400, delay + 180);
        continue;
      }
      if (result.status === 'erro') throw new Error(result.message || 'A operação foi rejeitada pelo servidor.');
      return result;
    }

    throw new Error('Tempo esgotado ao aguardar a confirmação do servidor. A operação pode ainda estar em processamento.');
  }

  async function apiPost(payload, options = {}) {
    if (!isConfigured()) throw new Error('Sistema indisponível no momento.');

    const requestId = options.requestId || generateRequestId();
    await postViaHiddenForm({ ...payload, requestId });
    return waitForRequestResult(requestId, options.timeoutMs || 60000);
  }'''
frontend = replace_function(frontend, "apiPost", new_api_post)

new_authenticate = r'''async function authenticateEvaluator(nome, codigo, createIfMissing) {
    const result = await apiPost({
      action:'auth',
      avaliador:nome,
      codigo,
      createIfMissing
    }, { timeoutMs:45000 });

    if (result.status === 'ok') return result;
    throw new Error(result.message || 'Falha na autenticação.');
  }'''
frontend = replace_function(frontend, "authenticateEvaluator", new_authenticate)

frontend = replace_once(
    frontend,
    "      const dup = await apiGet(`check=${encodeURIComponent(name)}&${tokenParam()}`);",
    "      const dup = await apiPost({ action:'checkFinalized', avaliador:name, sessionToken });",
    "consulta de duplicidade por POST"
)
frontend = replace_once(
    frontend,
    "      const draft = await apiGet(`draft=${encodeURIComponent(name)}&${tokenParam()}`);",
    "      const draft = await apiPost({ action:'getDraft', avaliador:name, sessionToken });",
    "leitura de rascunho por POST"
)
frontend = replace_once(
    frontend,
    "      const defaults = await apiGet(`defaults=${encodeURIComponent(name)}&${tokenParam()}`);",
    "      const defaults = await apiPost({ action:'getDefaults', avaliador:name, sessionToken });",
    "leitura de defaults por POST"
)

new_verify = r'''async function verifyDraftSaved(expectedHash, tries = 5) {
    for (let i = 0; i < tries; i++) {
      await wait(700 + i * 350);
      const result = await apiPost({ action:'getDraft', avaliador:currentEvaluator, sessionToken });
      const remoteHash = draftStateHash(result.draft || {});
      if (remoteHash === expectedHash) return { confirmed:true, savedAt: result.savedAt || null };
    }
    return { confirmed:false, savedAt:null };
  }'''
frontend = replace_function(frontend, "verifyDraftSaved", new_verify)

new_clear = r'''async function clearRemoteDraftWithVerification(evaluator, tries = 5) {
    await apiPost({ action:'clearDraft', avaliador:evaluator, sessionToken });
    for (let i = 0; i < tries; i++) {
      await wait(650 + i * 300);
      const result = await apiPost({ action:'getDraft', avaliador:evaluator, sessionToken });
      if (!result.draft) return true;
    }
    return false;
  }'''
frontend = replace_function(frontend, "clearRemoteDraftWithVerification", new_clear)

frontend = replace_once(
    frontend,
    "    finalSubmissionInProgress = false;\n    currentEvaluator = name;",
    "    finalSubmissionInProgress = false;\n    activeSubmissionId = '';\n    currentEvaluator = name;",
    "reinicialização da submissão"
)

frontend = replace_once(
    frontend,
    "      await apiPost({ avaliador:currentEvaluator, sessionToken, votos });",
    "      if (!activeSubmissionId) activeSubmissionId = generateRequestId();\n      await apiPost({\n        action:'submitVotes',\n        submissionId:activeSubmissionId,\n        avaliador:currentEvaluator,\n        sessionToken,\n        votos\n      }, { timeoutMs:90000 });",
    "envio final idempotente"
)
frontend = replace_once(
    frontend,
    "      hasUnsavedChanges = false;\n      overlay.classList.add('hidden');",
    "      hasUnsavedChanges = false;\n      activeSubmissionId = '';\n      overlay.classList.add('hidden');",
    "limpeza do submissionId após sucesso"
)

FRONTEND.write_text(frontend, encoding="utf-8", newline="\n")

# Contratos estáticos do bloco P0.
backend_check = BACKEND.read_text(encoding="utf-8")
frontend_check = FRONTEND.read_text(encoding="utf-8")
for forbidden in ["p.auth !== undefined", "p.check !== undefined", "p.draft !== undefined", "p.defaults !== undefined", "handleAuthDirect_", "authResult_", "tokenParam()"]:
    if forbidden in backend_check or forbidden in frontend_check:
        raise RuntimeError(f"Resíduo proibido encontrado: {forbidden}")
for required in ["requestStatus", "submissionId", "seenAthletes", "rollbackSubmissionWrites_", "ABA_SUBMISSOES", "athlete.posicao === 'G'"]:
    if required not in backend_check + frontend_check:
        raise RuntimeError(f"Contrato obrigatório ausente: {required}")
for alias in ["joao vitor baju", "joao marcelo", "matheus batalha"]:
    if alias in backend_check:
        raise RuntimeError(f"Alias pessoal remanescente: {alias}")

print("Bloco P0 aplicado com sucesso.")
