/**
 * Apps Script — AvaliacaoAtletas
 *
 * Versão final com:
 * - Salvamento de votos e rascunho
 * - Cálculo do ranking (aba Ranking) com colunas agrupadas por estatística
 * - Análise de consistência dos avaliadores por critério
 * - Geração de dados tratados (exclusão de avaliadores discrepantes + outliers IQR)
 */

var MAX_VOTOS_POR_ENVIO = 200;
var POSICOES_VALIDAS    = { D: true, M: true, A: true };

// ─── Estatísticas (escopo global) ─────────────────────────────────

function round2_(n) {
  if (typeof n !== 'number' || isNaN(n)) return 0;
  return Math.round(n * 100) / 100;
}

function avg_(arr) {
  if (!arr.length) return 0;
  var sum = 0;
  for (var i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

function median_(arr) {
  if (!arr.length) return 0;
  var sorted = arr.slice().sort(function(a, b) { return a - b; });
  var mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function modeNum_(arr) {
  if (!arr.length) return 0;
  var freq = {};
  for (var i = 0; i < arr.length; i++) {
    var key = String(arr[i]);
    freq[key] = (freq[key] !== undefined ? freq[key] : 0) + 1;
  }
  var keys = Object.keys(freq);
  var maxFreq = 0;
  for (var j = 0; j < keys.length; j++) {
    if (freq[keys[j]] > maxFreq) maxFreq = freq[keys[j]];
  }
  var modes = [];
  for (var k = 0; k < keys.length; k++) {
    if (freq[keys[k]] === maxFreq) modes.push(Number(keys[k]));
  }
  modes.sort(function(a, b) { return a - b; });
  return modes.length > 0 ? modes[0] : 0;
}

function modePos_(arr) {
  if (!arr.length) return "";
  var freq = {};
  for (var i = 0; i < arr.length; i++) {
    var p = arr[i];
    freq[p] = (freq[p] !== undefined ? freq[p] : 0) + 1;
  }
  var keys = Object.keys(freq);
  var maxFreq = 0;
  for (var j = 0; j < keys.length; j++) {
    if (freq[keys[j]] > maxFreq) maxFreq = freq[keys[j]];
  }
  var winners = [];
  for (var k = 0; k < keys.length; k++) {
    if (freq[keys[k]] === maxFreq) winners.push(keys[k]);
  }
  winners.sort();
  var label = { D: "Defensor", M: "Meia", A: "Atacante" };
  return label[winners[0]] || winners[0];
}

function stddev_(arr) {
  if (arr.length < 2) return 0;
  var mean = avg_(arr);
  var sumSq = 0;
  for (var i = 0; i < arr.length; i++) {
    var d = arr[i] - mean;
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / (arr.length - 1));
}

function cv_(arr) {
  var mean = avg_(arr);
  if (mean === 0) return 0;
  return (stddev_(arr) / mean) * 100;
}

// ─── GET ─────────────────────────────────────────────────────────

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
      return createJsonResponse({ draft: JSON.parse(values[2]), savedAt: toIsoString(values[0]) });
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

// ─── POST ────────────────────────────────────────────────────────

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    var data         = parsePostData_(e);
    var avaliadorRaw = data.avaliador || "";
    var avaliador    = normalizeName(avaliadorRaw);

    if (!avaliador) {
      return createJsonResponse({ status: "erro", message: "Nome do avaliador ausente." });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (data.action === "saveDraft")  return saveDraft_(ss, avaliadorRaw, avaliador, data.state || {});
    if (data.action === "clearDraft") { deleteDraftRow_(ss, avaliador); return createJsonResponse({ status: "sucesso" }); }

    return submitVotes_(ss, avaliadorRaw, avaliador, data.votos);

  } catch (err) {
    Logger.log("doPost erro: " + err.message);
    return createJsonResponse({ status: "erro", message: err.message || String(err) });
  } finally {
    lock.releaseLock();
  }
}

// ─── Rascunho ────────────────────────────────────────────────────

function saveDraft_(ss, avaliadorRaw, avaliadorKey, state) {
  var sheet      = getOrCreateSheet(ss, "Rascunho");
  var row        = findRowByEvaluator(sheet, avaliadorKey);
  var ts         = new Date();
  var serialized = JSON.stringify(state || {});

  if (row > 0) {
    sheet.getRange(row, 1, 1, 3).setValues([[ts, String(avaliadorRaw || "").trim(), serialized]]);
  } else {
    sheet.appendRow([ts, String(avaliadorRaw || "").trim(), serialized]);
  }

  return createJsonResponse({ status: "sucesso", savedAt: toIsoString(ts) });
}

// ─── Submit ──────────────────────────────────────────────────────

function submitVotes_(ss, avaliadorRaw, avaliadorKey, votos) {
  var sheetRespostas = getOrCreateSheet(ss, "Respostas");
  var sheetControle  = getOrCreateSheet(ss, "Controle");

  if (findRowByEvaluator(sheetControle, avaliadorKey) > 0) {
    return createJsonResponse({ status: "erro", message: "Você já enviou seus votos!" });
  }

  if (!Array.isArray(votos)) votos = [];
  if (votos.length > MAX_VOTOS_POR_ENVIO) {
    return createJsonResponse({ status: "erro", message: "Quantidade de votos acima do limite permitido." });
  }

  var ts             = new Date();
  var avaliadorLabel = String(avaliadorRaw || "").trim();
  var rowsToInsert   = [];

  for (var i = 0; i < votos.length; i++) {
    var v       = votos[i] || {};
    var atleta  = String(v.atleta  || "").trim();
    var posicao = String(v.posicao || "").trim();
    if (!atleta || !POSICOES_VALIDAS[posicao]) continue;

    var nota         = clampInt_(v.nota,         0, 10);
    var velocidade   = clampInt_(v.velocidade,   0,  5);
    var movimentacao = clampInt_(v.movimentacao, 0,  5);

    rowsToInsert.push([ts, avaliadorLabel, atleta, posicao, nota, velocidade, movimentacao]);
  }

  if (rowsToInsert.length) {
    var start = sheetRespostas.getLastRow() + 1;
    sheetRespostas.getRange(start, 1, rowsToInsert.length, 7).setValues(rowsToInsert);
  }

  sheetControle.appendRow([ts, avaliadorLabel, "Finalizado"]);
  deleteDraftRow_(ss, avaliadorKey);

  runPostSubmitUpdates_(ss);
  schedulePostSubmitUpdates_();

  return createJsonResponse({
    status:      "sucesso",
    message:     "Golaço! Dados salvos.",
    savedAt:     toIsoString(ts),
    votosValidos: rowsToInsert.length
  });
}


function runPostSubmitUpdates_(ss) {
  var targetSs = ss || SpreadsheetApp.getActiveSpreadsheet();
  var tasks = [
    { name: "Ranking", fn: function() { updateRanking_(targetSs); } },
    { name: "Consistência por Critério", fn: calcularConsistenciaAvaliadoresPorCriterio },
    { name: "Dados Finais", fn: gerarDadosFinaisCompletos },
    { name: "Comparativo com Notas (Médias Finais)", fn: compararComPlanilhaNotasUsandoMediasFinais },
    { name: "Comparativo Bruto com Notas", fn: compararBrutoComPlanilhaNotas },
    { name: "Comparativo Bruto vs Tratado", fn: compararBrutoVsTratado }
  ];

  for (var i = 0; i < tasks.length; i++) {
    var task = tasks[i];
    var startedAt = new Date();
    try {
      task.fn();
      Logger.log("[PÓS-ENVIO] " + task.name + " atualizado em " + (new Date().getTime() - startedAt.getTime()) + "ms");
    } catch (err) {
      Logger.log("[PÓS-ENVIO] erro em " + task.name + ": " + err.message);
    }
  }
}

function schedulePostSubmitUpdates_() {
  var handlerName = "runPostSubmitUpdatesDeferred_";
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger(handlerName)
    .timeBased()
    .after(30 * 1000)
    .create();
}

function runPostSubmitUpdatesDeferred_() {
  try {
    runPostSubmitUpdates_();
  } finally {
    var handlerName = "runPostSubmitUpdatesDeferred_";
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === handlerName) {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }
  }
}

// ─── Ranking (atualização automática) ────────────────────────────

function updateRanking_(ss) {
  var NUM_COLS       = 15;
  var sheetRespostas = getOrCreateSheet(ss, "Respostas");
  var sheetRanking   = getOrCreateSheet(ss, "Ranking");
  var data           = sheetRespostas.getDataRange().getValues();
  var athletes       = {};

  for (var i = 1; i < data.length; i++) {
    var atleta = String(data[i][2] || "").trim();
    if (!atleta) continue;

    if (!athletes[atleta]) {
      athletes[atleta] = { nota: [], vel: [], mov: [], pos: [] };
    }

    var nota = Number(data[i][4]);
    var vel  = Number(data[i][5]);
    var mov  = Number(data[i][6]);
    athletes[atleta].nota.push(isNaN(nota) ? 0 : nota);
    athletes[atleta].vel.push(isNaN(vel)   ? 0 : vel);
    athletes[atleta].mov.push(isNaN(mov)   ? 0 : mov);

    var pos = String(data[i][3] || "").trim();
    if (pos) athletes[atleta].pos.push(pos);
  }

  // Cabeçalho na nova ordem: agrupado por estatística
  var HEADER = [
    "Atleta",
    "Nº Votos",
    "Posição (Moda)",
    "Média Técnica",
    "Média Velocidade",
    "Média Movimentação",
    "Mediana Técnica",
    "Mediana Velocidade",
    "Mediana Movimentação",
    "Moda Técnica",
    "Moda Velocidade",
    "Moda Movimentação",
    "CV Técnica (%)",
    "CV Velocidade (%)",
    "CV Movimentação (%)"
  ];

  var rows = [HEADER];
  var names = Object.keys(athletes);

  for (var n = 0; n < names.length; n++) {
    var name = names[n];
    var a    = athletes[name];

    var row = [
      name,
      a.nota.length,
      modePos_(a.pos),

      round2_(avg_(a.nota)),
      round2_(avg_(a.vel)),
      round2_(avg_(a.mov)),

      round2_(median_(a.nota)),
      round2_(median_(a.vel)),
      round2_(median_(a.mov)),

      modeNum_(a.nota),
      modeNum_(a.vel),
      modeNum_(a.mov),

      round2_(cv_(a.nota)),
      round2_(cv_(a.vel)),
      round2_(cv_(a.mov))
    ];

    if (row.length !== NUM_COLS) {
      Logger.log("AVISO: linha do atleta " + name + " tem " + row.length + " colunas, esperado " + NUM_COLS);
      continue;
    }

    rows.push(row);
  }

  // Ordena por Mediana Técnica (índice 6, que é a mediana técnica) decrescente
  if (rows.length > 1) {
    rows = [rows[0]].concat(rows.slice(1).sort(function(a, b) { return b[6] - a[6]; }));
  }

  sheetRanking.clearContents();
  sheetRanking.getRange(1, 1, rows.length, NUM_COLS).setValues(rows);
}

// ─── Função manual para recalcular o ranking ─────────────────────

function recalcularRanking() {
  try {
    Logger.log("========== INÍCIO: recalcularRanking ==========");
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error("Planilha ativa não encontrada.");
    updateRanking_(ss);
    Logger.log("Ranking atualizado com sucesso.");
    Logger.log("========== FIM ==========");
  } catch (e) {
    Logger.log("ERRO: " + e.message);
    Logger.log(e.stack);
  }
}

// ─── Análise de consistência dos avaliadores por critério (CORRIGIDA) ───

function calcularConsistenciaAvaliadoresPorCriterio() {
  try {
    Logger.log("========== INÍCIO: calcularConsistenciaAvaliadoresPorCriterio ==========");

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error("Planilha ativa não encontrada.");

    var sheetResp = ss.getSheetByName("Respostas");
    if (!sheetResp) throw new Error("Aba 'Respostas' não encontrada.");

    var lastRow = sheetResp.getLastRow();
    if (lastRow < 2) {
      Logger.log("Não há avaliações. Abortando.");
      return;
    }

    var data = sheetResp.getRange(1, 1, lastRow, 7).getValues();

    // Estruturas
    var avaliadores = {};
    var atletas = {};

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var avaliador = String(row[1] || "").trim();
      var atleta    = String(row[2] || "").trim();
      var nota      = Number(row[4]);
      var vel       = Number(row[5]);
      var mov       = Number(row[6]);

      if (!avaliador || !atleta) continue;

      if (!avaliadores[avaliador]) {
        avaliadores[avaliador] = { tecnica: [], velocidade: [], movimentacao: [] };
      }
      if (!atletas[atleta]) {
        atletas[atleta] = { tecnica: [], velocidade: [], movimentacao: [] };
      }

      if (!isNaN(nota)) atletas[atleta].tecnica.push(nota);
      if (!isNaN(vel))  atletas[atleta].velocidade.push(vel);
      if (!isNaN(mov))  atletas[atleta].movimentacao.push(mov);

      if (!isNaN(nota)) avaliadores[avaliador].tecnica.push({ atleta: atleta, valor: nota });
      if (!isNaN(vel))  avaliadores[avaliador].velocidade.push({ atleta: atleta, valor: vel });
      if (!isNaN(mov))  avaliadores[avaliador].movimentacao.push({ atleta: atleta, valor: mov });
    }

    // Estatísticas por atleta (média e DP)
    var statsAtletas = {};
    var nomesAtletas = Object.keys(atletas);
    for (var a = 0; a < nomesAtletas.length; a++) {
      var nome = nomesAtletas[a];
      var atl = atletas[nome];
      statsAtletas[nome] = {
        tecnica:   { media: avg_(atl.tecnica),   dp: stddev_(atl.tecnica) },
        velocidade: { media: avg_(atl.velocidade), dp: stddev_(atl.velocidade) },
        movimentacao: { media: avg_(atl.movimentacao), dp: stddev_(atl.movimentacao) }
      };
    }

    // Processa cada avaliador
    var resultados = [];
    var nomesAval = Object.keys(avaliadores);

    for (var av = 0; av < nomesAval.length; av++) {
      var nomeAv = nomesAval[av];
      var avData = avaliadores[nomeAv];

      function calcularMetricas(lista, criterio) {
        var zValores = [];
        var somaAbs = 0;
        var soma = 0;
        var somaNotas = 0;
        var countNotas = 0;

        for (var j = 0; j < lista.length; j++) {
          var item = lista[j];
          var atleta = item.atleta;
          var valor  = item.valor;
          var stats  = statsAtletas[atleta];
          if (!stats) continue;

          var mediaAtleta = stats[criterio].media;
          var dpAtleta    = stats[criterio].dp;
          if (dpAtleta === 0) continue;

          var z = (valor - mediaAtleta) / dpAtleta;
          zValores.push(z);
          somaAbs += Math.abs(z);
          soma += z;

          somaNotas += valor;
          countNotas++;
        }

        if (zValores.length === 0) {
          return {
            mediaZ: null,
            mediaAbsZ: null,
            dpZ: null,
            mediaNota: countNotas ? somaNotas / countNotas : null
          };
        }

        var mediaAbsZ = somaAbs / zValores.length;
        var mediaZ = soma / zValores.length;
        var dpZ = zValores.length > 1 ? Math.sqrt(zValores.map(z => Math.pow(z - mediaZ, 2)).reduce((a,b) => a+b, 0) / (zValores.length - 1)) : 0;
        var mediaNota = countNotas ? somaNotas / countNotas : null;

        return { mediaZ: mediaZ, mediaAbsZ: mediaAbsZ, dpZ: dpZ, mediaNota: mediaNota };
      }

      var tec = calcularMetricas(avData.tecnica, 'tecnica');
      var vel = calcularMetricas(avData.velocidade, 'velocidade');
      var mov = calcularMetricas(avData.movimentacao, 'movimentacao');

      var totalAval = avData.tecnica.length + avData.velocidade.length + avData.movimentacao.length;

      resultados.push({
        avaliador: nomeAv,
        avaliacoes: totalAval,
        tecMediaNota: tec.mediaNota,
        tecDiscrep: tec.mediaAbsZ,
        tecTendencia: tec.mediaZ,
        velMediaNota: vel.mediaNota,
        velDiscrep: vel.mediaAbsZ,
        velTendencia: vel.mediaZ,
        movMediaNota: mov.mediaNota,
        movDiscrep: mov.mediaAbsZ,
        movTendencia: mov.mediaZ
      });
    }

    resultados.sort(function(a, b) {
      return (b.tecDiscrep || 0) - (a.tecDiscrep || 0);
    });

    var sheetResult = ss.getSheetByName("Consistência por Critério");
    if (!sheetResult) {
      sheetResult = ss.insertSheet("Consistência por Critério");
    } else {
      sheetResult.clearContents();
    }

    var cabecalho = [
      "Avaliador",
      "Nº Avaliações",
      "Média Técnica",
      "Discrep Téc (|z|)",
      "Tendência Téc (z)",
      "Média Velocidade",
      "Discrep Vel (|z|)",
      "Tendência Vel (z)",
      "Média Movimentação",
      "Discrep Mov (|z|)",
      "Tendência Mov (z)"
    ];

    var linhas = [cabecalho];
    for (var r = 0; r < resultados.length; r++) {
      var res = resultados[r];

      // Função para formatar número com 1 casa decimal, ou "-"
      function fmt1(val) { return val !== null ? Math.round(val * 10) / 10 : "-"; }
      function fmt2(val) { return val !== null ? Math.round(val * 100) / 100 : "-"; }

      linhas.push([
        res.avaliador,
        res.avaliacoes,
        fmt1(res.tecMediaNota),
        fmt2(res.tecDiscrep),
        fmt2(res.tecTendencia),
        fmt1(res.velMediaNota),
        fmt2(res.velDiscrep),
        fmt2(res.velTendencia),
        fmt1(res.movMediaNota),
        fmt2(res.movDiscrep),
        fmt2(res.movTendencia)
      ]);
    }

    sheetResult.getRange(1, 1, linhas.length, cabecalho.length).setValues(linhas);

    // Aplicar formatação numérica às colunas de valores (colunas C a K, ou seja, 3 a 11)
    if (linhas.length > 1) {
      var rangeNotas = sheetResult.getRange(2, 3, linhas.length - 1, 3); // colunas 3,4,5 (Médias Técnica, Discrep, Tendência) – mas cuidado, são 3 colunas de cada?
      // Melhor: aplicar formato numérico a todas as colunas de 3 a 11 (9 colunas)
      var rangeNumerica = sheetResult.getRange(2, 3, linhas.length - 1, 9);
      rangeNumerica.setNumberFormat("0.0"); // as discrepâncias e tendências com duas casas? Vamos usar 0.0 para todas, pois já arredondamos.
    }

    Logger.log("Aba 'Consistência por Critério' gerada com " + (linhas.length - 1) + " avaliadores.");
    Logger.log("========== FIM ==========");
  } catch (e) {
    Logger.log("ERRO: " + e.message);
    Logger.log(e.stack);
  }
}

// ─── Geração de dados finais (exclusão de avaliadores + outliers) ─

function gerarDadosFinaisCompletos() {
  try {
    Logger.log("========== INÍCIO: gerarDadosFinaisCompletos ==========");

    var LIMIAR_DISCREPANCIA = 1.3; // ajustável

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error("Planilha ativa não encontrada.");

    var sheetResp = ss.getSheetByName("Respostas");
    if (!sheetResp) throw new Error("Aba 'Respostas' não encontrada.");

    var lastRow = sheetResp.getLastRow();
    if (lastRow < 2) {
      Logger.log("Não há dados para processar.");
      return;
    }

    var data = sheetResp.getRange(1, 1, lastRow, 7).getValues();
    var cabecalho = data[0];

    // -----------------------------------------------------------------
    // 1. Estruturar os dados e calcular estatísticas gerais por atleta
    // -----------------------------------------------------------------
    var avaliacoes = [];
    var atletas = {};
    var avaliadores = {};

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var avaliador = String(row[1] || "").trim();
      var atleta    = String(row[2] || "").trim();
      var posicao   = String(row[3] || "").trim();
      var nota      = Number(row[4]);
      var vel       = Number(row[5]);
      var mov       = Number(row[6]);

      if (!avaliador || !atleta) continue;

      avaliacoes.push({
        timestamp: row[0],
        avaliador: avaliador,
        atleta: atleta,
        posicao: posicao,
        nota: isNaN(nota) ? null : nota,
        velocidade: isNaN(vel) ? null : vel,
        movimentacao: isNaN(mov) ? null : mov
      });

      if (!atletas[atleta]) {
        atletas[atleta] = { tecnica: [], velocidade: [], movimentacao: [] };
      }
      if (!isNaN(nota)) atletas[atleta].tecnica.push(nota);
      if (!isNaN(vel))  atletas[atleta].velocidade.push(vel);
      if (!isNaN(mov))  atletas[atleta].movimentacao.push(mov);

      if (!avaliadores[avaliador]) {
        avaliadores[avaliador] = { tecnica: [], velocidade: [], movimentacao: [] };
      }
      if (!isNaN(nota)) avaliadores[avaliador].tecnica.push({ atleta: atleta, valor: nota });
      if (!isNaN(vel))  avaliadores[avaliador].velocidade.push({ atleta: atleta, valor: vel });
      if (!isNaN(mov))  avaliadores[avaliador].movimentacao.push({ atleta: atleta, valor: mov });
    }

    // -----------------------------------------------------------------
    // 2. Calcular média e desvio padrão da nota técnica por atleta
    // -----------------------------------------------------------------
    var statsAtletas = {};
    var nomesAtletas = Object.keys(atletas);
    for (var a = 0; a < nomesAtletas.length; a++) {
      var nome = nomesAtletas[a];
      var atl = atletas[nome];
      statsAtletas[nome] = {
        mediaTec: avg_(atl.tecnica),
        dpTec: stddev_(atl.tecnica)
      };
    }

    // -----------------------------------------------------------------
    // 3. Calcular discrepância média absoluta (|z|) de cada avaliador
    // -----------------------------------------------------------------
    var discrepAvaliadores = [];
    var nomesAval = Object.keys(avaliadores);

    for (var av = 0; av < nomesAval.length; av++) {
      var nomeAv = nomesAval[av];
      var listaTec = avaliadores[nomeAv].tecnica;
      if (listaTec.length === 0) continue;

      var somaAbsZ = 0;
      var countZ = 0;
      for (var j = 0; j < listaTec.length; j++) {
        var item = listaTec[j];
        var stats = statsAtletas[item.atleta];
        if (!stats) continue;
        if (stats.dpTec === 0) continue;
        var z = (item.valor - stats.mediaTec) / stats.dpTec;
        somaAbsZ += Math.abs(z);
        countZ++;
      }
      var mediaAbsZ = countZ > 0 ? somaAbsZ / countZ : 0;

      discrepAvaliadores.push({
        avaliador: nomeAv,
        mediaAbsZ: mediaAbsZ,
        totalAval: listaTec.length
      });
    }

    // -----------------------------------------------------------------
    // 4. Identificar avaliadores a excluir
    // -----------------------------------------------------------------
    var excluirAvaliadores = {};
    for (var d = 0; d < discrepAvaliadores.length; d++) {
      if (discrepAvaliadores[d].mediaAbsZ > LIMIAR_DISCREPANCIA) {
        excluirAvaliadores[discrepAvaliadores[d].avaliador] = true;
      }
    }

    Logger.log("Avaliadores excluídos: " + Object.keys(excluirAvaliadores).join(", "));

    // -----------------------------------------------------------------
    // 5. Filtrar avaliações: manter apenas as de avaliadores não excluídos
    // -----------------------------------------------------------------
    var avaliacoesPosExclusao = avaliacoes.filter(function(av) {
      return !excluirAvaliadores[av.avaliador];
    });

    Logger.log("Avaliações após exclusão de avaliadores: " + avaliacoesPosExclusao.length);

    // -----------------------------------------------------------------
    // 6. Sobre essas avaliações, aplicar filtro de outliers por IQR
    // -----------------------------------------------------------------
    var atletasRestantes = {};
    for (var v = 0; v < avaliacoesPosExclusao.length; v++) {
      var av = avaliacoesPosExclusao[v];
      var at = av.atleta;
      if (!atletasRestantes[at]) {
        atletasRestantes[at] = { tecnica: [], velocidade: [], movimentacao: [] };
      }
      if (av.nota !== null) atletasRestantes[at].tecnica.push(av.nota);
      if (av.velocidade !== null) atletasRestantes[at].velocidade.push(av.velocidade);
      if (av.movimentacao !== null) atletasRestantes[at].movimentacao.push(av.movimentacao);
    }

    function calcularLimitesIQR(arr) {
      if (arr.length < 4) return { min: -Infinity, max: Infinity };
      var sorted = arr.slice().sort(function(a, b) { return a - b; });
      var q1 = sorted[Math.floor(sorted.length * 0.25)];
      var q3 = sorted[Math.floor(sorted.length * 0.75)];
      var iqr = q3 - q1;
      return { min: q1 - 1.5 * iqr, max: q3 + 1.5 * iqr };
    }

    var limites = {};
    var nomesRestantes = Object.keys(atletasRestantes);
    for (var ar = 0; ar < nomesRestantes.length; ar++) {
      var nome = nomesRestantes[ar];
      var atl = atletasRestantes[nome];
      limites[nome] = {
        tecnica: calcularLimitesIQR(atl.tecnica),
        velocidade: calcularLimitesIQR(atl.velocidade),
        movimentacao: calcularLimitesIQR(atl.movimentacao)
      };
    }

    var avaliacoesFinais = [];
    var outliers = [];

    for (var v = 0; v < avaliacoesPosExclusao.length; v++) {
      var av = avaliacoesPosExclusao[v];
      var lim = limites[av.atleta];
      if (!lim) {
        avaliacoesFinais.push(av);
        continue;
      }

      var notaOk = av.nota === null || (av.nota >= lim.tecnica.min && av.nota <= lim.tecnica.max);
      var velOk  = av.velocidade === null || (av.velocidade >= lim.velocidade.min && av.velocidade <= lim.velocidade.max);
      var movOk  = av.movimentacao === null || (av.movimentacao >= lim.movimentacao.min && av.movimentacao <= lim.movimentacao.max);

      if (notaOk && velOk && movOk) {
        avaliacoesFinais.push(av);
      } else {
        if (!notaOk) {
          outliers.push({
            timestamp: av.timestamp,
            avaliador: av.avaliador,
            atleta: av.atleta,
            criterio: "Técnica",
            valor: av.nota,
            limiteInf: lim.tecnica.min,
            limiteSup: lim.tecnica.max
          });
        }
        if (!velOk) {
          outliers.push({
            timestamp: av.timestamp,
            avaliador: av.avaliador,
            atleta: av.atleta,
            criterio: "Velocidade",
            valor: av.velocidade,
            limiteInf: lim.velocidade.min,
            limiteSup: lim.velocidade.max
          });
        }
        if (!movOk) {
          outliers.push({
            timestamp: av.timestamp,
            avaliador: av.avaliador,
            atleta: av.atleta,
            criterio: "Movimentação",
            valor: av.movimentacao,
            limiteInf: lim.movimentacao.min,
            limiteSup: lim.movimentacao.max
          });
        }
      }
    }

    Logger.log("Avaliações finais (após outliers): " + avaliacoesFinais.length);
    Logger.log("Outliers removidos: " + outliers.length);

    // -----------------------------------------------------------------
    // 7. Gerar abas de saída
    // -----------------------------------------------------------------

    // 7.1 Aba "Dados Finais"
    var sheetFinal = ss.getSheetByName("Dados Finais");
    if (!sheetFinal) {
      sheetFinal = ss.insertSheet("Dados Finais");
    } else {
      sheetFinal.clearContents();
    }
    var linhasFinais = avaliacoesFinais.map(function(av) {
      return [av.timestamp, av.avaliador, av.atleta, av.posicao, av.nota, av.velocidade, av.movimentacao];
    });
    linhasFinais.unshift(cabecalho);
    sheetFinal.getRange(1, 1, linhasFinais.length, 7).setValues(linhasFinais);

    // 7.2 Aba "Médias Finais" com a nova ordem das colunas
    var atletasFinal = {};
    for (var f = 0; f < avaliacoesFinais.length; f++) {
      var avf = avaliacoesFinais[f];
      var at = avf.atleta;
      if (!atletasFinal[at]) {
        atletasFinal[at] = { nota: [], vel: [], mov: [], pos: [] };
      }
      if (avf.nota !== null) atletasFinal[at].nota.push(avf.nota);
      if (avf.velocidade !== null) atletasFinal[at].vel.push(avf.velocidade);
      if (avf.movimentacao !== null) atletasFinal[at].mov.push(avf.movimentacao);
      if (avf.posicao) atletasFinal[at].pos.push(avf.posicao);
    }

    var cabMedias = [
      "Atleta",
      "Nº Votos",
      "Posição (Moda)",
      "Média Técnica",
      "Média Velocidade",
      "Média Movimentação",
      "Mediana Técnica",
      "Mediana Velocidade",
      "Mediana Movimentação",
      "Moda Técnica",
      "Moda Velocidade",
      "Moda Movimentação",
      "CV Técnica (%)",
      "CV Velocidade (%)",
      "CV Movimentação (%)"
    ];

    var rowsMedias = [cabMedias];
    var nomesFinal = Object.keys(atletasFinal);
    for (var n = 0; n < nomesFinal.length; n++) {
      var nome = nomesFinal[n];
      var a = atletasFinal[nome];
      rowsMedias.push([
        nome,
        a.nota.length,
        modePos_(a.pos),

        round2_(avg_(a.nota)),
        round2_(avg_(a.vel)),
        round2_(avg_(a.mov)),

        round2_(median_(a.nota)),
        round2_(median_(a.vel)),
        round2_(median_(a.mov)),

        modeNum_(a.nota),
        modeNum_(a.vel),
        modeNum_(a.mov),

        round2_(cv_(a.nota)),
        round2_(cv_(a.vel)),
        round2_(cv_(a.mov))
      ]);
    }

    // Ordena por Mediana Técnica (índice 6) decrescente
    if (rowsMedias.length > 1) {
      rowsMedias = [rowsMedias[0]].concat(
        rowsMedias.slice(1).sort(function(a,b){ return b[6] - a[6]; })
      );
    }

    var sheetMedias = ss.getSheetByName("Médias Finais");
    if (!sheetMedias) {
      sheetMedias = ss.insertSheet("Médias Finais");
    } else {
      sheetMedias.clearContents();
    }
    sheetMedias.getRange(1, 1, rowsMedias.length, 15).setValues(rowsMedias);

    // 7.3 Aba "Avaliadores Removidos"
    var removidos = discrepAvaliadores.filter(function(d) {
      return d.mediaAbsZ > LIMIAR_DISCREPANCIA;
    });
    var sheetRemov = ss.getSheetByName("Avaliadores Removidos");
    if (!sheetRemov) {
      sheetRemov = ss.insertSheet("Avaliadores Removidos");
    } else {
      sheetRemov.clearContents();
    }
    var cabRemov = ["Avaliador", "Discrepância Média (|z|)", "Total Avaliações Técnicas", "Limiar"];
    var linhasRemov = removidos.map(function(r) {
      return [r.avaliador, r.mediaAbsZ.toFixed(2), r.totalAval, LIMIAR_DISCREPANCIA];
    });
    linhasRemov.unshift(cabRemov);
    sheetRemov.getRange(1, 1, linhasRemov.length, 4).setValues(linhasRemov);

    // 7.4 Aba "Outliers Removidos (pós-exclusão)"
    var sheetOut = ss.getSheetByName("Outliers Removidos (pós-exclusão)");
    if (!sheetOut) {
      sheetOut = ss.insertSheet("Outliers Removidos (pós-exclusão)");
    } else {
      sheetOut.clearContents();
    }
    var cabOut = ["timestamp", "avaliador", "atleta", "critério", "valor", "limite inferior", "limite superior"];
    var linhasOut = outliers.map(function(o) {
      return [o.timestamp, o.avaliador, o.atleta, o.criterio, o.valor, o.limiteInf, o.limiteSup];
    });
    linhasOut.unshift(cabOut);
    sheetOut.getRange(1, 1, linhasOut.length, 7).setValues(linhasOut);

    Logger.log("Processo concluído. Abas geradas: Dados Finais, Médias Finais, Avaliadores Removidos, Outliers Removidos (pós-exclusão)");
    Logger.log("========== FIM ==========");
  } catch (e) {
    Logger.log("ERRO: " + e.message);
    Logger.log(e.stack);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────

function deleteDraftRow_(ss, evaluatorKey) {
  var sheet = getOrCreateSheet(ss, "Rascunho");
  var row   = findRowByEvaluator(sheet, evaluatorKey);
  if (row > 0) sheet.deleteRow(row);
}

function findRowByEvaluator(sheet, evaluatorKey) {
  var key = normalizeName(evaluatorKey || "");
  if (!key) return -1;
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (normalizeName(String(data[i][1] || "")) === key) return i + 1;
  }
  return -1;
}

function normalizeName(name) {
  return String(name || "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function parsePostData_(e) {
  if (!e || !e.postData || !e.postData.contents) throw new Error("Corpo da requisição ausente.");
  return JSON.parse(e.postData.contents);
}

function clampInt_(value, min, max) {
  var n = Math.round(Number(value) || 0);
  return n < min ? min : n > max ? max : n;
}

function toIsoString(value) {
  var d = value instanceof Date ? value : new Date(value);
  return isNaN(d.getTime()) ? "" : d.toISOString();
}

function createJsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function compararComPlanilhaNotasUsandoMediasFinais() {
  try {
    Logger.log("========== INÍCIO: compararComPlanilhaNotasUsandoMediasFinais ==========");

    var URL_PLANILHA_NOTAS = "https://docs.google.com/spreadsheets/d/1gCQFG_mYX5DXjh1LRI_UdgrPtkYbkBVLoI3LeOjk5ak/edit?usp=sharing";
    var NOME_ABA_NOTAS = "Notas pelada";

    // 1. Abre a planilha de notas externa
    var ssNotas;
    try {
      ssNotas = SpreadsheetApp.openByUrl(URL_PLANILHA_NOTAS);
    } catch (e) {
      throw new Error("Não foi possível abrir a planilha de notas. Verifique o link e as permissões.");
    }
    var sheetNotas = ssNotas.getSheetByName(NOME_ABA_NOTAS);
    if (!sheetNotas) throw new Error("Aba '" + NOME_ABA_NOTAS + "' não encontrada na planilha externa.");

    var dadosNotas = sheetNotas.getDataRange().getValues();
    if (dadosNotas.length < 2) throw new Error("A aba de notas não contém dados (além do cabeçalho).");

    // 2. Estruturar dados de referência (ignorando cabeçalho)
    var notasReferencia = {};
    // Assume cabeçalho: Nome, Nota, Posição, Velocidade, Movimentação
    for (var i = 1; i < dadosNotas.length; i++) {
      var row = dadosNotas[i];
      var nome = String(row[0] || "").trim();
      if (!nome) continue;

      notasReferencia[nome] = {
        tecnica: Number(row[1]) || null,
        pos:     String(row[2] || "").trim(),
        vel:     Number(row[3]) || null,
        mov:     Number(row[4]) || null
      };
    }
    Logger.log("Atletas carregados da planilha de notas: " + Object.keys(notasReferencia).length);

    // 3. Abrir a planilha ativa e a aba "Médias Finais"
    var ssAtiva = SpreadsheetApp.getActiveSpreadsheet();
    var sheetMedias = ssAtiva.getSheetByName("Médias Finais");
    if (!sheetMedias) {
      throw new Error("Aba 'Médias Finais' não encontrada. Execute gerarDadosFinaisCompletos() primeiro.");
    }

    var dadosMedias = sheetMedias.getDataRange().getValues();
    if (dadosMedias.length < 2) throw new Error("Aba 'Médias Finais' está vazia.");

    // 4. Índices das colunas em "Médias Finais"
    var idxAtleta = 0;
    var idxVotos = 1;
    var idxPosModa = 2;
    var idxMediaTec = 3;
    var idxMediaVel = 4;
    var idxMediaMov = 5;
    var idxMedianaTec = 6;
    var idxMedianaVel = 7;
    var idxMedianaMov = 8;
    var idxModaTec = 9;
    var idxModaVel = 10;
    var idxModaMov = 11;

    // 5. Função auxiliar para converter posição de texto para sigla
    function posToSigla(posTexto) {
      var mapa = { "Defensor": "D", "Meia": "M", "Atacante": "A" };
      return mapa[posTexto] || posTexto; // se não encontrar, retorna o original
    }

    // 6. Função para arredondar para uma casa decimal mantendo número
    function round1(num) {
      return (num !== null && !isNaN(num)) ? Math.round(num * 10) / 10 : null;
    }

    // 7. Montar tabela comparativa
    var cabecalho = [
      "Atleta",
      "Nossos Votos",
      "Posição (Moda)",
      "Posição Ref.",
      // Técnica
      "Média Técnica", "Nota Ref. Téc.", "Dif Média Téc.",
      "Mediana Técnica", "Dif Mediana Téc.",
      "Moda Técnica", "Dif Moda Téc.",
      // Velocidade
      "Média Velocidade", "Vel. Ref.", "Dif Média Vel.",
      "Mediana Velocidade", "Dif Mediana Vel.",
      "Moda Velocidade", "Dif Moda Vel.",
      // Movimentação
      "Média Movimentação", "Mov. Ref.", "Dif Média Mov.",
      "Mediana Movimentação", "Dif Mediana Mov.",
      "Moda Movimentação", "Dif Moda Mov."
    ];

    var linhas = [cabecalho];

    for (var i = 1; i < dadosMedias.length; i++) {
      var row = dadosMedias[i];
      var atleta = String(row[idxAtleta] || "").trim();
      if (!atleta) continue;

      var votos = row[idxVotos]; // já é número
      var posModa = posToSigla(String(row[idxPosModa] || "").trim());

      var mediaTec = round1(Number(row[idxMediaTec]));
      var mediaVel = round1(Number(row[idxMediaVel]));
      var mediaMov = round1(Number(row[idxMediaMov]));

      var medianaTec = round1(Number(row[idxMedianaTec]));
      var medianaVel = round1(Number(row[idxMedianaVel]));
      var medianaMov = round1(Number(row[idxMedianaMov]));

      var modaTec = round1(Number(row[idxModaTec]));
      var modaVel = round1(Number(row[idxModaVel]));
      var modaMov = round1(Number(row[idxModaMov]));

      var ref = notasReferencia[atleta];
      var refTec = ref ? round1(ref.tecnica) : null;
      var refVel = ref ? round1(ref.vel) : null;
      var refMov = ref ? round1(ref.mov) : null;
      var refPos = ref ? ref.pos : "-";

      // Diferenças (nosso valor - referência) - também arredondadas
      var diffMediaTec = (mediaTec !== null && refTec !== null) ? round1(mediaTec - refTec) : null;
      var diffMediaVel = (mediaVel !== null && refVel !== null) ? round1(mediaVel - refVel) : null;
      var diffMediaMov = (mediaMov !== null && refMov !== null) ? round1(mediaMov - refMov) : null;

      var diffMedianaTec = (medianaTec !== null && refTec !== null) ? round1(medianaTec - refTec) : null;
      var diffMedianaVel = (medianaVel !== null && refVel !== null) ? round1(medianaVel - refVel) : null;
      var diffMedianaMov = (medianaMov !== null && refMov !== null) ? round1(medianaMov - refMov) : null;

      var diffModaTec = (modaTec !== null && refTec !== null) ? round1(modaTec - refTec) : null;
      var diffModaVel = (modaVel !== null && refVel !== null) ? round1(modaVel - refVel) : null;
      var diffModaMov = (modaMov !== null && refMov !== null) ? round1(modaMov - refMov) : null;

      // Construção da linha: valores numéricos (ou null) e strings para os traços
      function v(val) { return val !== null ? val : "-"; }

      linhas.push([
        atleta,
        votos,
        posModa,
        refPos,

        v(mediaTec), v(refTec), v(diffMediaTec),
        v(medianaTec), v(diffMedianaTec),
        v(modaTec), v(diffModaTec),

        v(mediaVel), v(refVel), v(diffMediaVel),
        v(medianaVel), v(diffMedianaVel),
        v(modaVel), v(diffModaVel),

        v(mediaMov), v(refMov), v(diffMediaMov),
        v(medianaMov), v(diffMedianaMov),
        v(modaMov), v(diffModaMov)
      ]);
    }

    // 8. Criar ou limpar a aba de saída
    var sheetComparacao = ssAtiva.getSheetByName("Comparativo com Notas Pelada");
    if (!sheetComparacao) {
      sheetComparacao = ssAtiva.insertSheet("Comparativo com Notas Pelada");
    } else {
      sheetComparacao.clearContents();
    }

    // Escreve os dados
    sheetComparacao.getRange(1, 1, linhas.length, cabecalho.length).setValues(linhas);

    // 9. Aplicar formatação numérica às colunas que contêm valores (todas a partir da coluna 5 até a última)
    // A primeira linha é cabeçalho, então a formatação se aplica a partir da linha 2.
    if (linhas.length > 1) {
      var ultimaColuna = cabecalho.length; // 24
      var rangeNumerica = sheetComparacao.getRange(2, 5, linhas.length - 1, ultimaColuna - 4); // colunas 5..24
      rangeNumerica.setNumberFormat("0.0"); // Uma casa decimal, separador conforme localidade (vírgula em pt)
    }

    Logger.log("Aba 'Comparativo com Notas Pelada' gerada com " + (linhas.length - 1) + " atletas.");
    Logger.log("========== FIM ==========");

  } catch (e) {
    Logger.log("ERRO: " + e.message);
    Logger.log(e.stack);
  }
}

// ─── Comparação Bruta (sem controle de qualidade) com a planilha de notas ───

function compararBrutoComPlanilhaNotas() {
  try {
    Logger.log("========== INÍCIO: compararBrutoComPlanilhaNotas ==========");

    var URL_PLANILHA_NOTAS = "https://docs.google.com/spreadsheets/d/1gCQFG_mYX5DXjh1LRI_UdgrPtkYbkBVLoI3LeOjk5ak/edit?usp=sharing";
    var NOME_ABA_NOTAS = "Notas pelada";

    // 1. Abre a planilha de notas externa
    var ssNotas;
    try {
      ssNotas = SpreadsheetApp.openByUrl(URL_PLANILHA_NOTAS);
    } catch (e) {
      throw new Error("Não foi possível abrir a planilha de notas. Verifique o link e as permissões.");
    }
    var sheetNotas = ssNotas.getSheetByName(NOME_ABA_NOTAS);
    if (!sheetNotas) throw new Error("Aba '" + NOME_ABA_NOTAS + "' não encontrada na planilha externa.");

    var dadosNotas = sheetNotas.getDataRange().getValues();
    if (dadosNotas.length < 2) throw new Error("A aba de notas não contém dados (além do cabeçalho).");

    // 2. Estruturar dados de referência
    var notasReferencia = {};
    for (var i = 1; i < dadosNotas.length; i++) {
      var row = dadosNotas[i];
      var nome = String(row[0] || "").trim();
      if (!nome) continue;

      notasReferencia[nome] = {
        tecnica: Number(row[1]) || null,
        pos:     String(row[2] || "").trim(),
        vel:     Number(row[3]) || null,
        mov:     Number(row[4]) || null
      };
    }
    Logger.log("Atletas carregados da planilha de notas: " + Object.keys(notasReferencia).length);

    // 3. Abrir a planilha ativa e a aba "Ranking"
    var ssAtiva = SpreadsheetApp.getActiveSpreadsheet();
    var sheetRanking = ssAtiva.getSheetByName("Ranking");
    if (!sheetRanking) {
      throw new Error("Aba 'Ranking' não encontrada. Execute recalcularRanking() primeiro.");
    }

    var dadosRanking = sheetRanking.getDataRange().getValues();
    if (dadosRanking.length < 2) throw new Error("Aba 'Ranking' está vazia.");

    // 4. Índices das colunas em "Ranking" (mesma ordem da "Médias Finais")
    var idxAtleta = 0;
    var idxVotos = 1;
    var idxPosModa = 2;
    var idxMediaTec = 3;
    var idxMediaVel = 4;
    var idxMediaMov = 5;
    var idxMedianaTec = 6;
    var idxMedianaVel = 7;
    var idxMedianaMov = 8;
    var idxModaTec = 9;
    var idxModaVel = 10;
    var idxModaMov = 11;

    // 5. Função para converter posição de texto para sigla (caso necessário)
    function posToSigla(posTexto) {
      var mapa = { "Defensor": "D", "Meia": "M", "Atacante": "A" };
      return mapa[posTexto] || posTexto;
    }

    // 6. Função para arredondar para uma casa decimal mantendo número
    function round1(num) {
      return (num !== null && !isNaN(num)) ? Math.round(num * 10) / 10 : null;
    }

    // 7. Montar tabela comparativa (mesmo formato da aba "Comparativo com Notas Pelada")
    var cabecalho = [
      "Atleta",
      "Nossos Votos",
      "Posição (Moda)",
      "Posição Ref.",
      // Técnica
      "Média Técnica", "Nota Ref. Téc.", "Dif Média Téc.",
      "Mediana Técnica", "Dif Mediana Téc.",
      "Moda Técnica", "Dif Moda Téc.",
      // Velocidade
      "Média Velocidade", "Vel. Ref.", "Dif Média Vel.",
      "Mediana Velocidade", "Dif Mediana Vel.",
      "Moda Velocidade", "Dif Moda Vel.",
      // Movimentação
      "Média Movimentação", "Mov. Ref.", "Dif Média Mov.",
      "Mediana Movimentação", "Dif Mediana Mov.",
      "Moda Movimentação", "Dif Moda Mov."
    ];

    var linhas = [cabecalho];

    for (var i = 1; i < dadosRanking.length; i++) {
      var row = dadosRanking[i];
      var atleta = String(row[idxAtleta] || "").trim();
      if (!atleta) continue;

      var votos = row[idxVotos];
      var posModa = posToSigla(String(row[idxPosModa] || "").trim());

      var mediaTec = round1(Number(row[idxMediaTec]));
      var mediaVel = round1(Number(row[idxMediaVel]));
      var mediaMov = round1(Number(row[idxMediaMov]));

      var medianaTec = round1(Number(row[idxMedianaTec]));
      var medianaVel = round1(Number(row[idxMedianaVel]));
      var medianaMov = round1(Number(row[idxMedianaMov]));

      var modaTec = round1(Number(row[idxModaTec]));
      var modaVel = round1(Number(row[idxModaVel]));
      var modaMov = round1(Number(row[idxModaMov]));

      var ref = notasReferencia[atleta];
      var refTec = ref ? round1(ref.tecnica) : null;
      var refVel = ref ? round1(ref.vel) : null;
      var refMov = ref ? round1(ref.mov) : null;
      var refPos = ref ? ref.pos : "-";

      // Diferenças
      var diffMediaTec = (mediaTec !== null && refTec !== null) ? round1(mediaTec - refTec) : null;
      var diffMediaVel = (mediaVel !== null && refVel !== null) ? round1(mediaVel - refVel) : null;
      var diffMediaMov = (mediaMov !== null && refMov !== null) ? round1(mediaMov - refMov) : null;

      var diffMedianaTec = (medianaTec !== null && refTec !== null) ? round1(medianaTec - refTec) : null;
      var diffMedianaVel = (medianaVel !== null && refVel !== null) ? round1(medianaVel - refVel) : null;
      var diffMedianaMov = (medianaMov !== null && refMov !== null) ? round1(medianaMov - refMov) : null;

      var diffModaTec = (modaTec !== null && refTec !== null) ? round1(modaTec - refTec) : null;
      var diffModaVel = (modaVel !== null && refVel !== null) ? round1(modaVel - refVel) : null;
      var diffModaMov = (modaMov !== null && refMov !== null) ? round1(modaMov - refMov) : null;

      function v(val) { return val !== null ? val : "-"; }

      linhas.push([
        atleta,
        votos,
        posModa,
        refPos,

        v(mediaTec), v(refTec), v(diffMediaTec),
        v(medianaTec), v(diffMedianaTec),
        v(modaTec), v(diffModaTec),

        v(mediaVel), v(refVel), v(diffMediaVel),
        v(medianaVel), v(diffMedianaVel),
        v(modaVel), v(diffModaVel),

        v(mediaMov), v(refMov), v(diffMediaMov),
        v(medianaMov), v(diffMedianaMov),
        v(modaMov), v(diffModaMov)
      ]);
    }

    // 8. Criar ou limpar a aba de saída
    var sheetComparacao = ssAtiva.getSheetByName("Comparativo Bruto com Notas Pelada");
    if (!sheetComparacao) {
      sheetComparacao = ssAtiva.insertSheet("Comparativo Bruto com Notas Pelada");
    } else {
      sheetComparacao.clearContents();
    }

    sheetComparacao.getRange(1, 1, linhas.length, cabecalho.length).setValues(linhas);

    // 9. Aplicar formatação numérica às colunas de valores (colunas 5 a 24)
    if (linhas.length > 1) {
      var ultimaColuna = cabecalho.length; // 24
      var rangeNumerica = sheetComparacao.getRange(2, 5, linhas.length - 1, ultimaColuna - 4);
      rangeNumerica.setNumberFormat("0.0");
    }

    Logger.log("Aba 'Comparativo Bruto com Notas Pelada' gerada com " + (linhas.length - 1) + " atletas.");
    Logger.log("========== FIM ==========");

  } catch (e) {
    Logger.log("ERRO: " + e.message);
    Logger.log(e.stack);
  }
}

function compararBrutoVsTratado() {
  try {
    Logger.log("========== INÍCIO: compararBrutoVsTratado ==========");

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) throw new Error("Planilha ativa não encontrada.");

    // Acessar as abas
    var sheetRanking = ss.getSheetByName("Ranking");
    if (!sheetRanking) throw new Error("Aba 'Ranking' não encontrada. Execute recalcularRanking() primeiro.");
    var sheetMedias = ss.getSheetByName("Médias Finais");
    if (!sheetMedias) throw new Error("Aba 'Médias Finais' não encontrada. Execute gerarDadosFinaisCompletos() primeiro.");

    var dadosRanking = sheetRanking.getDataRange().getValues();
    var dadosMedias = sheetMedias.getDataRange().getValues();

    if (dadosRanking.length < 2) throw new Error("Aba 'Ranking' está vazia.");
    if (dadosMedias.length < 2) throw new Error("Aba 'Médias Finais' está vazia.");

    // Índices das colunas (mesma ordem nas duas abas)
    var idxAtleta = 0;
    var idxVotos = 1;
    var idxPosModa = 2;
    var idxMediaTec = 3;
    var idxMediaVel = 4;
    var idxMediaMov = 5;
    var idxMedianaTec = 6;
    var idxMedianaVel = 7;
    var idxMedianaMov = 8;
    var idxModaTec = 9;
    var idxModaVel = 10;
    var idxModaMov = 11;
    var idxCVTec = 12;
    var idxCVVel = 13;
    var idxCVMov = 14;

    // Função para converter posição de texto para sigla
    function posToSigla(posTexto) {
      var mapa = { "Defensor": "D", "Meia": "M", "Atacante": "A" };
      return mapa[posTexto] || posTexto;
    }

    // Função para arredondar para uma casa decimal mantendo número
    function round1(num) {
      return (num !== null && !isNaN(num)) ? Math.round(num * 10) / 10 : null;
    }

    // Construir mapa dos dados brutos por atleta
    var brutos = {};
    for (var i = 1; i < dadosRanking.length; i++) {
      var row = dadosRanking[i];
      var atleta = String(row[idxAtleta] || "").trim();
      if (!atleta) continue;
      brutos[atleta] = {
        votos: row[idxVotos],
        pos: posToSigla(String(row[idxPosModa] || "").trim()),
        mediaTec: round1(Number(row[idxMediaTec])),
        mediaVel: round1(Number(row[idxMediaVel])),
        mediaMov: round1(Number(row[idxMediaMov])),
        medianaTec: round1(Number(row[idxMedianaTec])),
        medianaVel: round1(Number(row[idxMedianaVel])),
        medianaMov: round1(Number(row[idxMedianaMov])),
        modaTec: round1(Number(row[idxModaTec])),
        modaVel: round1(Number(row[idxModaVel])),
        modaMov: round1(Number(row[idxModaMov])),
        cvTec: round1(Number(row[idxCVTec])),
        cvVel: round1(Number(row[idxCVVel])),
        cvMov: round1(Number(row[idxCVMov]))
      };
    }

    // Construir mapa dos dados tratados por atleta
    var tratados = {};
    for (var i = 1; i < dadosMedias.length; i++) {
      var row = dadosMedias[i];
      var atleta = String(row[idxAtleta] || "").trim();
      if (!atleta) continue;
      tratados[atleta] = {
        votos: row[idxVotos],
        pos: posToSigla(String(row[idxPosModa] || "").trim()),
        mediaTec: round1(Number(row[idxMediaTec])),
        mediaVel: round1(Number(row[idxMediaVel])),
        mediaMov: round1(Number(row[idxMediaMov])),
        medianaTec: round1(Number(row[idxMedianaTec])),
        medianaVel: round1(Number(row[idxMedianaVel])),
        medianaMov: round1(Number(row[idxMedianaMov])),
        modaTec: round1(Number(row[idxModaTec])),
        modaVel: round1(Number(row[idxModaVel])),
        modaMov: round1(Number(row[idxModaMov])),
        cvTec: round1(Number(row[idxCVTec])),
        cvVel: round1(Number(row[idxCVVel])),
        cvMov: round1(Number(row[idxCVMov]))
      };
    }

    // Lista de todos os atletas (união dos dois conjuntos)
    var todosAtletas = {};
    Object.keys(brutos).forEach(function(a) { todosAtletas[a] = true; });
    Object.keys(tratados).forEach(function(a) { todosAtletas[a] = true; });
    var atletasLista = Object.keys(todosAtletas).sort();

    // Montar cabeçalho
    var cabecalho = [
      "Atleta",
      "Votos (Bruto)",
      "Votos (Tratado)",
      "Pos (Bruto)",
      "Pos (Tratado)"
    ];

    var metricas = ["Média", "Mediana", "Moda", "CV"];
    var criterios = ["Técnica", "Velocidade", "Movimentação"];
    var campos = ["media", "mediana", "moda", "cv"];

    for (var m = 0; m < metricas.length; m++) {
      for (var c = 0; c < criterios.length; c++) {
        var met = metricas[m];
        var crit = criterios[c];
        cabecalho.push(met + " " + crit + " (Bruto)");
        cabecalho.push(met + " " + crit + " (Tratado)");
        cabecalho.push("Dif " + met + " " + crit);
      }
    }

    var linhas = [cabecalho];

    // Para cada atleta, preencher linha
    for (var a = 0; a < atletasLista.length; a++) {
      var atleta = atletasLista[a];
      var b = brutos[atleta];
      var t = tratados[atleta];

      var linha = [
        atleta,
        b ? b.votos : "-",
        t ? t.votos : "-",
        b ? b.pos : "-",
        t ? t.pos : "-"
      ];

      // Para cada métrica e critério, adicionar bruto, tratado, diferença
      for (var m = 0; m < campos.length; m++) {
        for (var c = 0; c < criterios.length; c++) {
          var campo = campos[m];
          var suffix = (c === 0 ? "Tec" : (c === 1 ? "Vel" : "Mov"));
          var chave = campo + suffix; // ex: mediaTec, medianaVel, etc.

          var valBruto = b ? b[chave] : null;
          var valTratado = t ? t[chave] : null;
          var diff = (valBruto !== null && valTratado !== null) ? round1(valTratado - valBruto) : null;

          function v(val) { return val !== null ? val : "-"; }
          linha.push(v(valBruto), v(valTratado), v(diff));
        }
      }

      linhas.push(linha);
    }

    // Criar ou limpar a aba de saída
    var sheetSaida = ss.getSheetByName("Comparativo Bruto vs Tratado");
    if (!sheetSaida) {
      sheetSaida = ss.insertSheet("Comparativo Bruto vs Tratado");
    } else {
      sheetSaida.clearContents();
    }

    sheetSaida.getRange(1, 1, linhas.length, cabecalho.length).setValues(linhas);

    // Aplicar formatação numérica às colunas de valores (a partir da coluna 6)
    if (linhas.length > 1) {
      var totalCols = cabecalho.length; // 5 + 3*12 = 41
      var rangeNumerica = sheetSaida.getRange(2, 6, linhas.length - 1, totalCols - 5);
      rangeNumerica.setNumberFormat("0.0");
    }

    Logger.log("Aba 'Comparativo Bruto vs Tratado' gerada com " + (linhas.length - 1) + " atletas.");
    Logger.log("========== FIM ==========");

  } catch (e) {
    Logger.log("ERRO: " + e.message);
    Logger.log(e.stack);
  }
}

function getOrCreateSheet(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (name === "Respostas") sheet.appendRow(["Data", "Avaliador", "Atleta", "Posição", "Nota Técnica", "Velocidade", "Movimentação"]);
    if (name === "Controle")  sheet.appendRow(["Data", "Avaliador", "Status"]);
    if (name === "Rascunho")  sheet.appendRow(["Data", "Avaliador", "DraftJSON"]);
    if (name === "Ranking")   sheet.appendRow([
      "Atleta",
      "Nº Votos",
      "Posição (Moda)",
      "Média Técnica",
      "Média Velocidade",
      "Média Movimentação",
      "Mediana Técnica",
      "Mediana Velocidade",
      "Mediana Movimentação",
      "Moda Técnica",
      "Moda Velocidade",
      "Moda Movimentação",
      "CV Técnica (%)",
      "CV Velocidade (%)",
      "CV Movimentação (%)"
    ]);
  }
  return sheet;
}