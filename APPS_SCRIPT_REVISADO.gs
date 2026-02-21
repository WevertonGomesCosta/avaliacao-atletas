/**
 * Versão revisada do Apps Script para a planilha AvaliacaoAtletas.
 *
 * Melhorias aplicadas:
 * - Lock de concorrência no doPost para evitar race condition de duplicidade.
 * - Normalização de nome do avaliador (trim + lowercase + remoção de acentos).
 * - Escrita em lote no submit final (setValues), evitando appendRow em loop.
 * - Helpers de busca reutilizáveis para reduzir varreduras duplicadas.
 * - Validação de payload e limites básicos de segurança.
 * - Timestamps padronizados em ISO UTC no retorno JSON.
 */

var MAX_VOTOS_POR_ENVIO = 200;
var POSICOES_VALIDAS = { D: true, M: true, A: true };

/**
 * GET — parâmetros suportados:
 *   ?check=NOME  → verifica se já votou
 *   ?draft=NOME  → carrega rascunho salvo
 *   ?count=1     → retorna quantos avaliadores já enviaram
 */
function doGet(e) {
  if (!e || !e.parameter) return createJsonResponse({ error: "Parâmetros ausentes" });

  var ss = SpreadsheetApp.getActiveSpreadsheet();

  if (e.parameter.check !== undefined) {
    var name = normalizeName(e.parameter.check || "");
    if (!name) return createJsonResponse({ exists: false });

    var controleSheet = getOrCreateSheet(ss, "Controle");
    return createJsonResponse({ exists: findRowByEvaluator(controleSheet, name) > 0 });
  }

  if (e.parameter.draft !== undefined) {
    var draftName = normalizeName(e.parameter.draft || "");
    if (!draftName) return createJsonResponse({ draft: null });

    var draftSheet = getOrCreateSheet(ss, "Rascunho");
    var row = findRowByEvaluator(draftSheet, draftName);
    if (row < 1) return createJsonResponse({ draft: null });

    var values = draftSheet.getRange(row, 1, 1, 3).getValues()[0];
    try {
      return createJsonResponse({
        draft: JSON.parse(values[2]),
        savedAt: toIsoString(values[0])
      });
    } catch (err) {
      return createJsonResponse({ draft: null });
    }
  }

  if (e.parameter.count !== undefined) {
    var countSheet = getOrCreateSheet(ss, "Controle");
    return createJsonResponse({ count: Math.max(0, countSheet.getLastRow() - 1) });
  }

  return createJsonResponse({ error: "Parâmetro não reconhecido" });
}

/**
 * POST — ações via campo "action":
 *   saveDraft   → upsert na aba Rascunho
 *   clearDraft  → remove linha do avaliador
 *   (padrão)    → submit final dos votos
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    var data = parsePostData_(e);
    var avaliadorRaw = data.avaliador || "";
    var avaliador = normalizeName(avaliadorRaw);
    if (!avaliador) {
      return createJsonResponse({ status: "erro", message: "Nome do avaliador ausente." });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (data.action === "saveDraft") {
      return saveDraft_(ss, avaliadorRaw, avaliador, data.state || {});
    }

    if (data.action === "clearDraft") {
      deleteDraftRow_(ss, avaliador);
      return createJsonResponse({ status: "sucesso" });
    }

    return submitVotes_(ss, avaliadorRaw, avaliador, data.votos);

  } catch (err) {
    return createJsonResponse({ status: "erro", message: err.message || String(err) });
  } finally {
    lock.releaseLock();
  }
}

function saveDraft_(ss, avaliadorRaw, avaliadorKey, state) {
  var sheet = getOrCreateSheet(ss, "Rascunho");
  var row = findRowByEvaluator(sheet, avaliadorKey);
  var ts = new Date();
  var serialized = JSON.stringify(state || {});

  if (row > 0) {
    sheet.getRange(row, 1, 1, 3).setValues([[ts, String(avaliadorRaw || "").trim(), serialized]]);
  } else {
    sheet.appendRow([ts, String(avaliadorRaw || "").trim(), serialized]);
  }

  return createJsonResponse({ status: "sucesso", savedAt: toIsoString(ts) });
}

function submitVotes_(ss, avaliadorRaw, avaliadorKey, votos) {
  var sheetRespostas = getOrCreateSheet(ss, "Respostas");
  var sheetControle = getOrCreateSheet(ss, "Controle");

  if (findRowByEvaluator(sheetControle, avaliadorKey) > 0) {
    return createJsonResponse({ status: "erro", message: "Você já enviou seus votos!" });
  }

  if (!Array.isArray(votos)) votos = [];
  if (votos.length > MAX_VOTOS_POR_ENVIO) {
    return createJsonResponse({ status: "erro", message: "Quantidade de votos acima do limite permitido." });
  }

  var ts = new Date();
  var avaliadorLabel = String(avaliadorRaw || "").trim();
  var rowsToInsert = [];

  for (var i = 0; i < votos.length; i++) {
    var v = votos[i] || {};
    var atleta = String(v.atleta || "").trim();
    var posicao = String(v.posicao || "").trim();
    if (!atleta || !POSICOES_VALIDAS[posicao]) continue;

    var nota = clampInt_(v.nota, 0, 10);
    var velocidade = clampInt_(v.velocidade, 0, 5);
    var movimentacao = clampInt_(v.movimentacao, 0, 5);

    rowsToInsert.push([ts, avaliadorLabel, atleta, posicao, nota, velocidade, movimentacao]);
  }

  if (rowsToInsert.length) {
    var start = sheetRespostas.getLastRow() + 1;
    sheetRespostas.getRange(start, 1, rowsToInsert.length, 7).setValues(rowsToInsert);
  }

  sheetControle.appendRow([ts, avaliadorLabel, "Finalizado"]);
  deleteDraftRow_(ss, avaliadorKey);
  updateRanking_(ss);

  return createJsonResponse({
    status: "sucesso",
    message: "Golaço! Dados salvos.",
    savedAt: toIsoString(ts),
    votosValidos: rowsToInsert.length
  });
}

/**
 * Recalcula a aba Ranking com média, mediana e moda de todos os atletas.
 */
function updateRanking_(ss) {
  var sheetRespostas = getOrCreateSheet(ss, "Respostas");
  var sheetRanking = getOrCreateSheet(ss, "Ranking");
  var data = sheetRespostas.getDataRange().getValues();
  var athletes = {};

  for (var i = 1; i < data.length; i++) {
    var atleta = String(data[i][2] || "").trim();
    if (!atleta) continue;

    if (!athletes[atleta]) {
      athletes[atleta] = { nota: [], vel: [], mov: [], pos: [] };
    }

    athletes[atleta].nota.push(Number(data[i][4]) || 0);
    athletes[atleta].vel.push(Number(data[i][5]) || 0);
    athletes[atleta].mov.push(Number(data[i][6]) || 0);

    var pos = String(data[i][3] || "").trim();
    if (pos) athletes[atleta].pos.push(pos);
  }

  function avg(arr) {
    if (!arr.length) return 0;
    var sum = 0;
    for (var j = 0; j < arr.length; j++) sum += arr[j];
    return sum / arr.length;
  }

  function median(arr) {
    if (!arr.length) return 0;
    var sorted = arr.slice().sort(function(a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function mode(arr) {
    if (!arr.length) return "";
    var freq = {};
    for (var j = 0; j < arr.length; j++) {
      var value = arr[j];
      freq[value] = (freq[value] || 0) + 1;
    }

    var candidates = [];
    var maxFreq = 0;
    for (var key in freq) {
      if (!freq.hasOwnProperty(key)) continue;
      if (freq[key] > maxFreq) {
        maxFreq = freq[key];
        candidates = [key];
      } else if (freq[key] === maxFreq) {
        candidates.push(key);
      }
    }

    candidates.sort();
    var posLabel = { D: "Defensor", M: "Meia", A: "Atacante" };
    return posLabel[candidates[0]] || candidates[0];
  }

  var rows = [[
    "Atleta", "Nº Votos", "Posição (Moda)",
    "Média Técnica", "Mediana Técnica",
    "Média Velocidade", "Mediana Velocidade",
    "Média Movimentação", "Mediana Movimentação"
  ]];

  for (var name in athletes) {
    if (!athletes.hasOwnProperty(name)) continue;
    var a = athletes[name];
    rows.push([
      name,
      a.nota.length,
      mode(a.pos),
      Number(avg(a.nota).toFixed(2)),
      Number(median(a.nota).toFixed(2)),
      Number(avg(a.vel).toFixed(2)),
      Number(median(a.vel).toFixed(2)),
      Number(avg(a.mov).toFixed(2)),
      Number(median(a.mov).toFixed(2))
    ]);
  }

  rows = [rows[0]].concat(
    rows.slice(1).sort(function(a, b) { return b[4] - a[4]; })
  );

  sheetRanking.clearContents();
  sheetRanking.getRange(1, 1, rows.length, 9).setValues(rows);
}

function deleteDraftRow_(ss, evaluatorKey) {
  var sheet = getOrCreateSheet(ss, "Rascunho");
  var row = findRowByEvaluator(sheet, evaluatorKey);
  if (row > 0) sheet.deleteRow(row);
}

function findRowByEvaluator(sheet, evaluatorKey) {
  var key = normalizeName(evaluatorKey || "");
  if (!key) return -1;

  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (normalizeName(data[i][1] || "") === key) return i + 1;
  }
  return -1;
}

function normalizeName(name) {
  var base = String(name || "").trim().toLowerCase();
  return base.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function parsePostData_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw new Error("Corpo da requisição ausente.");
  }
  return JSON.parse(e.postData.contents);
}

function clampInt_(value, min, max) {
  var n = Math.round(Number(value) || 0);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function toIsoString(value) {
  var d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return "";
  return d.toISOString();
}

function createJsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (name === "Respostas") sheet.appendRow(["Data", "Avaliador", "Atleta", "Posição", "Nota Técnica", "Velocidade", "Movimentação"]);
    if (name === "Controle") sheet.appendRow(["Data", "Avaliador", "Status"]);
    if (name === "Rascunho") sheet.appendRow(["Data", "Avaliador", "DraftJSON"]);
    if (name === "Ranking") sheet.appendRow(["Atleta", "Nº Votos", "Posição (Moda)", "Média Técnica", "Mediana Técnica", "Média Velocidade", "Mediana Velocidade", "Média Movimentação", "Mediana Movimentação"]);
  }
  return sheet;
}
