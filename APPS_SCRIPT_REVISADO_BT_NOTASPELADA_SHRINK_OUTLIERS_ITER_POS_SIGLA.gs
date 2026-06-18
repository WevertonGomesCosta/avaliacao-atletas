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

/** Normaliza posição para sigla: A, M ou D (aceita texto e variações). */
function normalizarPosicao_(pos) {
  if (pos === null || pos === undefined) return "";
  var s = String(pos).trim();
  if (!s) return "";
  s = s.toLowerCase();
  // remove acentos básicos
  s = s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;

  // aceita já sigla
  if (s === 'a' || s === 'atacante' || s === 'ata' || s === 'forward') return 'A';
  if (s === 'm' || s === 'meia' || s === 'meio' || s === 'mid' || s === 'meio-campo' || s === 'meiocampo') return 'M';
  if (s === 'd' || s === 'defensor' || s === 'defesa' || s === 'zagueiro' || s === 'def') return 'D';

  // fallback: primeira letra se for válida
  var c = s.charAt(0).toUpperCase();
  return POSICOES_VALIDAS[c] ? c : "";
}


// ─── Estatísticas (escopo global) ─────────────────────────────────

function round2_(n) {
  if (typeof n !== 'number' || isNaN(n)) return 0;
  return Math.round(n * 100) / 100;
}

/** Converte número respeitando vírgula decimal (pt-BR). */
function parseNumber_(v) {
  if (v === null || v === undefined) return NaN;
  if (typeof v === 'number') return v;
  var s = String(v).trim();
  if (!s) return NaN;
  // troca "4,5" -> "4.5"
  s = s.replace(/\./g, '').replace(',', '.'); // remove separador de milhar e ajusta decimal
  var n = Number(s);
  return isNaN(n) ? NaN : n;
}

function quantile_(arr, q) {
  var a = arr.slice().sort(function(x, y) { return x - y; });
  var pos = (a.length - 1) * q;
  var base = Math.floor(pos);
  var rest = pos - base;
  if (a[base + 1] !== undefined) return a[base] + rest * (a[base + 1] - a[base]);
  return a[base];
}

function iqrBounds_(vals, k) {
  var q1 = quantile_(vals, 0.25);
  var q3 = quantile_(vals, 0.75);
  var iqr = q3 - q1;
  return {
    q1: q1,
    q3: q3,
    iqr: iqr,
    low: q1 - k * iqr,
    high: q3 + k * iqr
  };
}

/**
 * Remove outliers por IQR, iterando até estabilizar.
 * Retorna removidos com os limites usados em cada iteração (diagnóstico).
 */
function removerOutliersIQRIterativoDetalhado_(rows, key, k, maxIter, minN) {
  k = (k === undefined ? 1.5 : k);
  maxIter = (maxIter === undefined ? 5 : maxIter);
  minN = (minN === undefined ? 6 : minN);

  var kept = rows.slice();
  var removed = [];

  for (var it = 0; it < maxIter; it++) {
    var vals = kept
      .map(function(r) { return parseNumber_(r[key]); })
      .filter(function(x) { return isFinite(x); });

    if (vals.length < minN) break;

    var b = iqrBounds_(vals, k);

    var newKept = [];
    var removedThisIter = [];

    for (var i = 0; i < kept.length; i++) {
      var v = parseNumber_(kept[i][key]);
      if (!isFinite(v)) {
        newKept.push(kept[i]);
        continue;
      }
      if (v < b.low || v > b.high) {
        removedThisIter.push({
          row: kept[i],
          low: b.low,
          high: b.high,
          q1: b.q1,
          q3: b.q3,
          iqr: b.iqr,
          iter: it + 1
        });
      } else {
        newKept.push(kept[i]);
      }
    }

    if (removedThisIter.length === 0) break;

    removed = removed.concat(removedThisIter);
    kept = newKept;
  }

  return { kept: kept, removed: removed };
}

/**
 * Remove outliers por IQR iterativo agrupando por atleta.
 * rows devem ter campo "atleta" e campo numérico em "key".
 */
function removerOutliersPorJogadorDetalhado_(rows, key, k, maxIter, minN) {
  var grupos = {};
  for (var i = 0; i < rows.length; i++) {
    var at = String(rows[i].atleta || "");
    if (!grupos[at]) grupos[at] = [];
    grupos[at].push(rows[i]);
  }

  var keptAll = [];
  var removedAll = [];

  var nomes = Object.keys(grupos);
  for (var g = 0; g < nomes.length; g++) {
    var nome = nomes[g];
    var res = removerOutliersIQRIterativoDetalhado_(grupos[nome], key, k, maxIter, minN);
    keptAll = keptAll.concat(res.kept);
    // anexar atleta no diagnóstico (segurança)
    for (var r = 0; r < res.removed.length; r++) {
      res.removed[r].atleta = nome;
    }
    removedAll = removedAll.concat(res.removed);
  }

  return { kept: keptAll, removed: removedAll };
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
    var p = normalizarPosicao_(arr[i]);
    if (!p) continue;
    freq[p] = (freq[p] !== undefined ? freq[p] : 0) + 1;
  }
  var keys = Object.keys(freq);
  if (!keys.length) return "";
  var maxFreq = 0;
  for (var j = 0; j < keys.length; j++) {
    if (freq[keys[j]] > maxFreq) maxFreq = freq[keys[j]];
  }
  var winners = [];
  for (var k = 0; k < keys.length; k++) {
    if (freq[keys[k]] === maxFreq) winners.push(keys[k]);
  }
  winners.sort(); // determinístico
  return winners[0]; // sempre D/M/A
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

  try {
    updateRanking_(ss);
  } catch (rankErr) {
    Logger.log("updateRanking_ erro: " + rankErr.message);
  }

  // Atualiza as demais abas (opcional – pode aumentar o tempo de resposta)
  try {
    calcularConsistenciaAvaliadoresPorCriterio();
  } catch (e) {
    Logger.log("Erro na consistência: " + e.message);
  }

  try {
    gerarDadosFinaisCompletos();
  } catch (e) {
    Logger.log("Erro nos dados finais: " + e.message);
  }

  // Executa a comparação com a planilha de notas
  try {
    compararComPlanilhaNotasUsandoMediasFinais();
  } catch (compErr) {
    Logger.log("compararComPlanilhaNotasUsandoMediasFinais erro (votos já salvos): " + compErr.message);
  }

  try {
    compararBrutoComPlanilhaNotas();
  } catch (e) {
    Logger.log("Erro na comparação bruta: " + e.message);
  }

  try {
    compararBrutoVsTratado();
  } catch (e) {
    Logger.log("Erro na comparação bruto vs tratado: " + e.message);
  }

  return createJsonResponse({
    status:      "sucesso",
    message:     "Golaço! Dados salvos.",
    savedAt:     toIsoString(ts),
    votosValidos: rowsToInsert.length
  });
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
// 6. Sobre essas avaliações, aplicar filtro de outliers por IQR (ITERATIVO)
//    Importante: após remover outliers, recalcula IQR e verifica novamente,
//    pois a distribuição muda (especialmente com poucos votos).
//    Estratégia: remove por atleta e por critério, em sequência (Técnica -> Vel -> Mov).
// -----------------------------------------------------------------
var avaliacoesTratadas = avaliacoesPosExclusao.slice();
var outliers = [];

// 6.1 Técnica (nota)
var rTec = removerOutliersPorJogadorDetalhado_(avaliacoesTratadas, "nota", 1.5, 5, 6);
avaliacoesTratadas = rTec.kept;
for (var o1 = 0; o1 < rTec.removed.length; o1++) {
  var item1 = rTec.removed[o1];
  outliers.push({
    timestamp: item1.row.timestamp,
    avaliador: item1.row.avaliador,
    atleta: item1.row.atleta,
    criterio: "Técnica",
    valor: item1.row.nota,
    limiteInf: item1.low,
    limiteSup: item1.high,
    iteracao: item1.iter
  });
}

// 6.2 Velocidade
var rVel = removerOutliersPorJogadorDetalhado_(avaliacoesTratadas, "velocidade", 1.5, 5, 6);
avaliacoesTratadas = rVel.kept;
for (var o2 = 0; o2 < rVel.removed.length; o2++) {
  var item2 = rVel.removed[o2];
  outliers.push({
    timestamp: item2.row.timestamp,
    avaliador: item2.row.avaliador,
    atleta: item2.row.atleta,
    criterio: "Velocidade",
    valor: item2.row.velocidade,
    limiteInf: item2.low,
    limiteSup: item2.high,
    iteracao: item2.iter
  });
}

// 6.3 Movimentação
var rMov = removerOutliersPorJogadorDetalhado_(avaliacoesTratadas, "movimentacao", 1.5, 5, 6);
avaliacoesTratadas = rMov.kept;
for (var o3 = 0; o3 < rMov.removed.length; o3++) {
  var item3 = rMov.removed[o3];
  outliers.push({
    timestamp: item3.row.timestamp,
    avaliador: item3.row.avaliador,
    atleta: item3.row.atleta,
    criterio: "Movimentação",
    valor: item3.row.movimentacao,
    limiteInf: item3.low,
    limiteSup: item3.high,
    iteracao: item3.iter
  });
}

// Resultado final tratado
var avaliacoesFinais = avaliacoesTratadas;

Logger.log("Avaliações finais (após outliers iterativos): " + avaliacoesFinais.length);
Logger.log("Outliers removidos (iterativo): " + outliers.length);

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
    var cabOut = ["timestamp", "avaliador", "atleta", "critério", "valor", "limite inferior", "limite superior", "iteracao"];
    var linhasOut = outliers.map(function(o) {
      return [o.timestamp, o.avaliador, o.atleta, o.criterio, o.valor, o.limiteInf, o.limiteSup, (o.iteracao || "")];
    });
    linhasOut.unshift(cabOut);
    sheetOut.getRange(1, 1, linhasOut.length, 8).setValues(linhasOut);

    
    // 7.5 Aba "Ratings (Bradley-Terry)" — ratings por comparação par-a-par (robusto a enviesamento)
    try {
      gerarRatingsBradleyTerryFromAvaliacoes_(ss, avaliacoesFinais);
    } catch (btErr) {
      Logger.log("gerarRatingsBradleyTerryFromAvaliacoes_ erro: " + (btErr && btErr.message ? btErr.message : btErr));
    }

    // 7.6 Aba "Notas pelada" (BT) — formato plug-and-play para o app Streamlit
    // Colunas: Nome | Nota | Posição | Velocidade | Movimentação
    try {
      gerarAbaNotasPeladaBT_(ss);
    } catch (npErr) {
      Logger.log("gerarAbaNotasPeladaBT_ erro: " + (npErr && npErr.message ? npErr.message : npErr));
    }

Logger.log("Processo concluído. Abas geradas: Dados Finais, Médias Finais, Avaliadores Removidos, Outliers Removidos (pós-exclusão), Ratings (Bradley-Terry), Notas pelada");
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
    function posToSigla(posTexto) { return normalizarPosicao_(posTexto) || String(posTexto || "").trim(); }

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
    function posToSigla(posTexto) { return normalizarPosicao_(posTexto) || String(posTexto || "").trim(); }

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

// ────────────────────────────────────────────────────────────────
// Bradley–Terry ratings (par-a-par) a partir das avaliações tratadas
// ────────────────────────────────────────────────────────────────

/**
 * Gera a aba "Ratings (Bradley-Terry)" com:
 * - Posição = Moda (código D/M/A) a partir das avaliações tratadas
 * - Técnica/Vel/Mov estimados via Bradley–Terry (comparações por avaliador)
 * - Escalas finais já prontas para o sorteador:
 *    Técnica: 1–10 | Velocidade: 1–5 | Movimentação: 1–5
 *
 * Entrada: lista de objetos {timestamp, avaliador, atleta, posicao, nota, velocidade, movimentacao}
 */
function gerarRatingsBradleyTerryFromAvaliacoes_(ss, avaliacoesFinais) {
  if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Planilha ativa não encontrada.");

  if (!Array.isArray(avaliacoesFinais) || avaliacoesFinais.length === 0) {
    throw new Error("Avaliações finais vazias. Execute gerarDadosFinaisCompletos() antes.");
  }

  // Agrupa por avaliador (para gerar comparações só dentro do mesmo avaliador)
  var porAvaliador = {};
  var posicoesPorAtleta = {};
  var votosPorAtleta = {};

  for (var i = 0; i < avaliacoesFinais.length; i++) {
    var av = avaliacoesFinais[i];
    var avaliador = String(av.avaliador || "").trim();
    var atleta    = String(av.atleta || "").trim();
    if (!avaliador || !atleta) continue;

    if (!porAvaliador[avaliador]) porAvaliador[avaliador] = [];
    porAvaliador[avaliador].push(av);

    if (!posicoesPorAtleta[atleta]) posicoesPorAtleta[atleta] = [];
    if (av.posicao) posicoesPorAtleta[atleta].push(String(av.posicao).trim());

    votosPorAtleta[atleta] = (votosPorAtleta[atleta] || 0) + 1;
  }

  // Wins matrices: winsTec[winner][loser] = count
  var winsTec = {};
  var winsVel = {};
  var winsMov = {};

  function incWin_(wins, w, l) {
    if (!wins[w]) wins[w] = {};
    wins[w][l] = (wins[w][l] || 0) + 1;
  }

  function buildPairwise_(entries, key, wins) {
    // entries: lista do mesmo avaliador
    // key: 'nota'|'velocidade'|'movimentacao'
    // ignora nulos e empates
    var filtered = [];
    for (var k = 0; k < entries.length; k++) {
      var e = entries[k];
      var val = e[key];
      if (val === null || val === undefined) continue;
      var num = parseNumber_(val);
      if (isNaN(num)) continue;
      filtered.push({ atleta: String(e.atleta || "").trim(), v: num });
    }
    if (filtered.length < 2) return;

    for (var a = 0; a < filtered.length; a++) {
      for (var b = a + 1; b < filtered.length; b++) {
        var A = filtered[a], B = filtered[b];
        if (!A.atleta || !B.atleta || A.atleta === B.atleta) continue;
        if (A.v === B.v) continue; // empate: ignora (mais estável)
        if (A.v > B.v) incWin_(wins, A.atleta, B.atleta);
        else           incWin_(wins, B.atleta, A.atleta);
      }
    }
  }

  var avaliadores = Object.keys(porAvaliador);
  for (var j = 0; j < avaliadores.length; j++) {
    var list = porAvaliador[avaliadores[j]];
    buildPairwise_(list, "nota", winsTec);
    buildPairwise_(list, "velocidade", winsVel);
    buildPairwise_(list, "movimentacao", winsMov);
  }

  // Jogadores universo (união entre todos os critérios + posições)
  var atletasSet = {};
  function addAllPlayers_(wins) {
    var wKeys = Object.keys(wins);
    for (var i1 = 0; i1 < wKeys.length; i1++) {
      var w = wKeys[i1];
      atletasSet[w] = true;
      var losers = Object.keys(wins[w] || {});
      for (var i2 = 0; i2 < losers.length; i2++) atletasSet[losers[i2]] = true;
    }
  }
  addAllPlayers_(winsTec);
  addAllPlayers_(winsVel);
  addAllPlayers_(winsMov);
  var posKeys = Object.keys(posicoesPorAtleta);
  for (var p = 0; p < posKeys.length; p++) atletasSet[posKeys[p]] = true;

  var atletas = Object.keys(atletasSet);
  atletas.sort();

  // Fit BT para cada critério
  var fitTec = fitBradleyTerryMM_(atletas, winsTec);
  var fitVel = fitBradleyTerryMM_(atletas, winsVel);
  var fitMov = fitBradleyTerryMM_(atletas, winsMov);

  // Escalas finais
  var tecScaled = scaleFromLogAbilityRobust_(atletas, fitTec.logAbility, 1, 10, 5, 95);
  var velScaled = scaleFromLogAbilityRobust_(atletas, fitVel.logAbility, 1, 5, 5, 95);
  var movScaled = scaleFromLogAbilityRobust_(atletas, fitMov.logAbility, 1, 5, 5, 95);

  // Monta saída
  var header = [
    "Atleta",
    "Nº Votos",
    "Posição (Moda - código)",
    "BT Técnica (1-10)",
    "BT Velocidade (1-5)",
    "BT Movimentação (1-5)",
    "H Técnica (log)",
    "H Vel (log)",
    "H Mov (log)",
    "Comparações Técnica",
    "Comparações Velocidade",
    "Comparações Movimentação"
  ];

  var rows = [header];

  for (var idx = 0; idx < atletas.length; idx++) {
    var nome = atletas[idx];

    var posModa = modePosCode_(posicoesPorAtleta[nome] || []);
    var votos   = votosPorAtleta[nome] || 0;

    rows.push([
      nome,
      votos,
      posModa,

      round2_(tecScaled[nome]),
      round2_(velScaled[nome]),
      round2_(movScaled[nome]),

      round2_(fitTec.logAbility[nome]),
      round2_(fitVel.logAbility[nome]),
      round2_(fitMov.logAbility[nome]),

      fitTec.comparisons[nome] || 0,
      fitVel.comparisons[nome] || 0,
      fitMov.comparisons[nome] || 0
    ]);
  }

  // Ordena por BT Técnica desc
  if (rows.length > 1) {
    rows = [rows[0]].concat(rows.slice(1).sort(function(a, b) { return b[3] - a[3]; }));
  }

  var sheet = ss.getSheetByName("Ratings (Bradley-Terry)");
  if (!sheet) sheet = ss.insertSheet("Ratings (Bradley-Terry)");
  else sheet.clearContents();

  sheet.getRange(1, 1, rows.length, header.length).setValues(rows);

  // Formatação numérica
  if (rows.length > 1) {
    sheet.getRange(2, 4, rows.length - 1, 6).setNumberFormat("0.00"); // BT + log
  }
}

/**
 * Ajuste Bradley–Terry via algoritmo MM.
 * players: array de nomes
 * wins: { winner: { loser: count } }
 *
 * Retorna:
 * - ability[nome] (w_i)
 * - logAbility[nome] (log(w_i))
 * - comparisons[nome] = Σ_j (n_ij + n_ji)
 */

/**
 * Cria/atualiza a aba "Notas pelada" no formato plug-and-play para o app Streamlit.
 * Fonte: aba "Ratings (Bradley-Terry)" (gerada por gerarRatingsBradleyTerryFromAvaliacoes_).
 *
 * Saída (colunas):
 *   Nome | Nota | Posição | Velocidade | Movimentação
 *
 * Mapeamento:
 *   Nota         = "BT Técnica (1-10)"
 *   Velocidade   = "BT Velocidade (1-5)"
 *   Movimentação = "BT Movimentação (1-5)"
 *   Posição      = "Posição (Moda - código)"
 */
function gerarAbaNotasPeladaBT_(ss) {
  if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Planilha ativa não encontrada.");

  // Fonte 1: ratings Bradley–Terry (habilidade relativa)
  var shBT = ss.getSheetByName("Ratings (Bradley-Terry)");
  if (!shBT) throw new Error('Aba "Ratings (Bradley-Terry)" não encontrada. Rode gerarDadosFinaisCompletos() primeiro.');
  var btVals = shBT.getDataRange().getValues();
  if (!btVals || btVals.length < 2) throw new Error('Aba "Ratings (Bradley-Terry)" vazia.');

  // Fonte 2: estatísticas de referência (medianas e CV dos dados tratados)
  var shRef = ss.getSheetByName("Médias Finais");
  if (!shRef) throw new Error('Aba "Médias Finais" não encontrada. Rode gerarDadosFinaisCompletos() primeiro.');
  var refVals = shRef.getDataRange().getValues();
  if (!refVals || refVals.length < 2) throw new Error('Aba "Médias Finais" vazia.');

  // ── helpers de colunas
  function hdrMap_(hdrRow) {
    var m = {};
    for (var i = 0; i < hdrRow.length; i++) {
      var k = String(hdrRow[i] || "").trim();
      if (k) m[k] = i;
    }
    return m;
  }

  var btHdr = hdrMap_(btVals[0]);
  var rfHdr = hdrMap_(refVals[0]);

  function colReq_(map, name, sheetLabel) {
    if (!(name in map)) throw new Error('Coluna "' + name + '" não encontrada em ' + sheetLabel + '.');
    return map[name];
  }

  // BT
  var ixBTNome = colReq_(btHdr, "Atleta", 'Ratings (Bradley-Terry)');
  var ixBTPos  = colReq_(btHdr, "Posição (Moda - código)", 'Ratings (Bradley-Terry)');
  var ixBTNota = colReq_(btHdr, "BT Técnica (1-10)", 'Ratings (Bradley-Terry)');
  var ixBTVel  = colReq_(btHdr, "BT Velocidade (1-5)", 'Ratings (Bradley-Terry)');
  var ixBTMov  = colReq_(btHdr, "BT Movimentação (1-5)", 'Ratings (Bradley-Terry)');

  // Referência (tratado)
  var ixRFNome = colReq_(rfHdr, "Atleta", "Médias Finais");
  var ixRFVotos = colReq_(rfHdr, "Nº Votos", "Médias Finais");
  var ixRFPos  = colReq_(rfHdr, "Posição (Moda)", "Médias Finais");
  var ixRFMedNota = colReq_(rfHdr, "Mediana Técnica", "Médias Finais");
  var ixRFMedVel  = colReq_(rfHdr, "Mediana Velocidade", "Médias Finais");
  var ixRFMedMov  = colReq_(rfHdr, "Mediana Movimentação", "Médias Finais");
  var ixRFCVNota  = colReq_(rfHdr, "CV Técnica (%)", "Médias Finais");
  var ixRFCVVel   = colReq_(rfHdr, "CV Velocidade (%)", "Médias Finais");
  var ixRFCVMov   = colReq_(rfHdr, "CV Movimentação (%)", "Médias Finais");

  // ── indexa referência por atleta (nome normalizado)
  var refByKey = {};
  for (var r = 1; r < refVals.length; r++) {
    var row = refVals[r];
    var nome = row[ixRFNome];
    if (!nome) continue;
    var key = normalizeName(nome);

    refByKey[key] = {
      nome: nome,
      votos: parseNumber_(row[ixRFVotos]),
      pos: String(row[ixRFPos] || "").trim().toUpperCase(),
      medNota: parseNumber_(row[ixRFMedNota]),
      medVel:  parseNumber_(row[ixRFMedVel]),
      medMov:  parseNumber_(row[ixRFMedMov]),
      cvNota:  parseNumber_(row[ixRFCVNota]),
      cvVel:   parseNumber_(row[ixRFCVVel]),
      cvMov:   parseNumber_(row[ixRFCVMov])
    };
  }

  // ── funções de confiança / shrinkage
  // Objetivo: BT ajusta a referência, mas não pode "explodir" a escala.
  function clamp_(x, a, b) { return Math.max(a, Math.min(b, x)); }

  function confFromVotesCv_(votos, cvPercent) {
    // votos: mais votos => mais confiança
    // cv: mais discordância => menos confiança
    var v = isFinite(votos) ? votos : 0;
    var c = isFinite(cvPercent) ? cvPercent : 25; // se não tem, assume moderada incerteza
    // votos: 0..8+ → 0..1 (raiz pra crescer rápido no começo)
    var confV = clamp_(Math.sqrt(v / 8), 0, 1);
    // cv: 0..25+ → 1..0
    var confC = clamp_(1 - (c / 25), 0, 1);
    return confV * confC;
  }

  // Pesos-base: técnica mais influenciada por BT; vel/mov menos (escala curta)
  var BASE_BT_NOTA = 0.30;
  var BASE_BT_VEL  = 0.20;
  var BASE_BT_MOV  = 0.20;

  // Limites de desvio permitido vs referência (anti-“fuga”)
  var DELTA_MAX_NOTA = 1.5; // em escala 1–10
  var DELTA_MAX_VEL  = 1.0; // em escala 1–5
  var DELTA_MAX_MOV  = 1.0;

  function blend_(refVal, btVal, wBt, minV, maxV, deltaMax) {
    var hasRef = isFinite(refVal);
    var hasBt  = isFinite(btVal);
    if (!hasRef && !hasBt) return "";
    if (!hasRef) return round2_(clamp_(btVal, minV, maxV));
    if (!hasBt)  return round2_(clamp_(refVal, minV, maxV));

    var v = (1 - wBt) * refVal + wBt * btVal;

    // trava desvio máximo em relação à referência
    var lo = refVal - deltaMax;
    var hi = refVal + deltaMax;
    v = clamp_(v, lo, hi);

    // clamp final à escala
    v = clamp_(v, minV, maxV);
    return round2_(v);
  }

  // ── gera output no formato do app
  var out = [["Nome", "Nota", "Posição", "Velocidade", "Movimentação"]];

  for (var i = 1; i < btVals.length; i++) {
    var row = btVals[i];
    var nomeBT = row[ixBTNome];
    if (!nomeBT) continue;

    var key = normalizeName(nomeBT);
    var ref = refByKey[key] || null;

    // posição: preferir moda da referência; fallback para BT
    var pos = ref ? String(ref.pos || "").trim().toUpperCase() : "";
    if (!POSICOES_VALIDAS[pos]) {
      pos = String(row[ixBTPos] || "").trim().toUpperCase();
      if (!POSICOES_VALIDAS[pos]) pos = "";
    }

    // valores
    var btNota = parseNumber_(row[ixBTNota]);
    var btVel  = parseNumber_(row[ixBTVel]);
    var btMov  = parseNumber_(row[ixBTMov]);

    var medNota = ref ? ref.medNota : NaN;
    var medVel  = ref ? ref.medVel  : NaN;
    var medMov  = ref ? ref.medMov  : NaN;

    var votos = ref ? ref.votos : 0;

    var wNota = BASE_BT_NOTA * (ref ? confFromVotesCv_(votos, ref.cvNota) : 0.5);
    var wVel  = BASE_BT_VEL  * (ref ? confFromVotesCv_(votos, ref.cvVel)  : 0.5);
    var wMov  = BASE_BT_MOV  * (ref ? confFromVotesCv_(votos, ref.cvMov)  : 0.5);

    // Garantia: BT nunca domina (mesmo com alta confiança)
    wNota = clamp_(wNota, 0, 0.35);
    wVel  = clamp_(wVel,  0, 0.25);
    wMov  = clamp_(wMov,  0, 0.25);

    var nota = blend_(medNota, btNota, wNota, 1, 10, DELTA_MAX_NOTA);
    var vel  = blend_(medVel,  btVel,  wVel,  1, 5,  DELTA_MAX_VEL);
    var mov  = blend_(medMov,  btMov,  wMov,  1, 5,  DELTA_MAX_MOV);

    out.push([nomeBT, nota, pos, vel, mov]);
  }

  // Ordena por Nota desc, depois Nome
  if (out.length > 2) {
    var header = out[0];
    var body = out.slice(1);
    body.sort(function(a, b) {
      var na = parseNumber_(a[1]);
      var nb = parseNumber_(b[1]);
      if (!isFinite(na)) na = -Infinity;
      if (!isFinite(nb)) nb = -Infinity;
      if (nb !== na) return nb - na;
      return String(a[0]).localeCompare(String(b[0]));
    });
    out = [header].concat(body);
  }

  var dst = ss.getSheetByName("Notas pelada");
  if (!dst) dst = ss.insertSheet("Notas pelada");
  else dst.clearContents();

  dst.getRange(1, 1, out.length, out[0].length).setValues(out);

  // Formatação numérica (mantém 1 casa)
  if (out.length > 1) {
    dst.getRange(2, 2, out.length - 1, 1).setNumberFormat("0.0"); // Nota
    dst.getRange(2, 4, out.length - 1, 2).setNumberFormat("0.0"); // Vel/Mov
  }

  // Tenta colocar como primeira aba (facilita upload pelo pd.read_excel sem sheet_name)
  try {
    ss.setActiveSheet(dst);
    ss.moveActiveSheet(1);
  } catch (e) {
    Logger.log("Aviso: não foi possível mover a aba 'Notas pelada' para a primeira posição: " + e);
  }
}


function fitBradleyTerryMM_(players, wins) {
  var n = players.length;
  var idx = {};
  for (var i = 0; i < n; i++) idx[players[i]] = i;

  // Matriz de comparações e vitórias por jogador
  var winsOut = {};
  var comps   = {};
  for (var i2 = 0; i2 < n; i2++) { winsOut[players[i2]] = 0; comps[players[i2]] = 0; }

  // Função para obter n_ij
  function n_ij_(iName, jName) {
    return (wins[iName] && wins[iName][jName]) ? wins[iName][jName] : 0;
  }

  // Pré-calcula total de vitórias e comparações por jogador
  for (var a = 0; a < n; a++) {
    var iName = players[a];
    var totalW = 0;
    var totalC = 0;
    for (var b = 0; b < n; b++) {
      if (a === b) continue;
      var jName = players[b];
      var nij = n_ij_(iName, jName);
      var nji = n_ij_(jName, iName);
      totalW += nij;
      totalC += (nij + nji);
    }
    winsOut[iName] = totalW;
    comps[iName]   = totalC;
  }

  // Inicialização das habilidades
  var w = {};
  for (var k = 0; k < n; k++) w[players[k]] = 1.0;

  var MAX_IT = 200;
  var EPS = 1e-12;
  var TOL = 1e-7;
  var ALPHA = 0.5; // suavização (evita colapso de jogadores com poucas comparações)

  for (var it = 0; it < MAX_IT; it++) {
    var maxRelChange = 0;

    var wNew = {};
    for (var a2 = 0; a2 < n; a2++) {
      var iN = players[a2];

      // se não teve comparações, mantém 1
      if ((comps[iN] || 0) === 0) {
        wNew[iN] = 1.0;
        continue;
      }

      var denom = 0;
      for (var b2 = 0; b2 < n; b2++) {
        if (a2 === b2) continue;
        var jN = players[b2];
        var nij2 = n_ij_(iN, jN);
        var nji2 = n_ij_(jN, iN);
        var nijTot = nij2 + nji2;
        if (nijTot === 0) continue;
        denom += (nijTot) / (w[iN] + w[jN] + EPS);
      }

      var num = winsOut[iN] || 0;
      var denomReg = denom + (ALPHA * (n - 1) / 2);
      var numReg   = (num + ALPHA);
      wNew[iN] = denomReg > 0 ? (numReg / denomReg) : w[iN];
      if (wNew[iN] < EPS) wNew[iN] = EPS;
    }

    // Normaliza para evitar explosão numérica (produto/escala irrelevante no BT)
    var mean = 0;
    for (var t = 0; t < n; t++) mean += wNew[players[t]];
    mean = mean / Math.max(1, n);
    if (mean > 0) {
      for (var t2 = 0; t2 < n; t2++) wNew[players[t2]] = wNew[players[t2]] / mean;
    }

    for (var u = 0; u < n; u++) {
      var nameU = players[u];
      var rel = Math.abs(wNew[nameU] - w[nameU]) / (w[nameU] + EPS);
      if (rel > maxRelChange) maxRelChange = rel;
      w[nameU] = wNew[nameU];
    }

    if (maxRelChange < TOL) break;
  }

  var logW = {};
  for (var i3 = 0; i3 < n; i3++) {
    var nm = players[i3];
    logW[nm] = Math.log(w[nm] + EPS);
  }

  return {
    ability: w,
    logAbility: logW,
    comparisons: comps
  };
}


/**
 * Converte habilidades em escala final de forma ROBUSTA.
 * Usa log(habilidade) + corte por percentis para evitar colapso no mínimo/máximo.
 * - Se não houver variação, devolve o ponto médio.
 * - Se algum atleta não tiver valor finito, assume 0 (neutro).
 */
function scaleFromLogAbilityRobust_(players, logAbility, outMin, outMax, pLow, pHigh) {
  if (pLow === undefined) pLow = 5;
  if (pHigh === undefined) pHigh = 95;

  // coleta valores finitos
  var vals = [];
  for (var i = 0; i < players.length; i++) {
    var nm = players[i];
    var v = logAbility[nm];
    if (isFinite(v)) vals.push(v);
  }

  var mid = (outMin + outMax) / 2;
  if (vals.length < 2) {
    var scaled0 = {};
    for (var k = 0; k < players.length; k++) scaled0[players[k]] = mid;
    return scaled0;
  }

  vals.sort(function(a,b){ return a-b; });

  function percentile_(arr, p) {
    if (!arr.length) return 0;
    var pos = (p/100) * (arr.length - 1);
    var lo = Math.floor(pos);
    var hi = Math.ceil(pos);
    if (lo === hi) return arr[lo];
    var w = pos - lo;
    return arr[lo] * (1-w) + arr[hi] * w;
  }

  var loV = percentile_(vals, pLow);
  var hiV = percentile_(vals, pHigh);
  var denom = (hiV - loV);

  var scaled = {};
  for (var j = 0; j < players.length; j++) {
    var name = players[j];
    var x = logAbility[name];
    if (!isFinite(x)) x = 0; // neutro
    // clamp por percentil
    if (x < loV) x = loV;
    if (x > hiV) x = hiV;

    if (!isFinite(loV) || !isFinite(hiV) || denom === 0) {
      scaled[name] = mid;
    } else {
      var t = (x - loV) / denom; // 0..1
      scaled[name] = outMin + t * (outMax - outMin);
    }
  }
  return scaled;
}

/**
 * (LEGADO) Converte habilidades (w_i) em escala final.
 * Mantido por compatibilidade, mas a recomendação é usar scaleFromLogAbilityRobust_.
 */
function scaleFromAbility_(players, ability, outMin, outMax) {
  var logA = {};
  for (var i = 0; i < players.length; i++) {
    var nm = players[i];
    var v = ability[nm];
    logA[nm] = isFinite(v) && v > 0 ? Math.log(v) : 0;
  }
  return scaleFromLogAbilityRobust_(players, logA, outMin, outMax, 5, 95);
}

/** Moda para posição, devolvendo o código D/M/A (não o label). */
function modePosCode_(arr) {
  if (!arr || !arr.length) return "";
  var freq = {};
  for (var i = 0; i < arr.length; i++) {
    var p = String(arr[i] || "").trim().toUpperCase();
    if (!p) continue;
    if (!POSICOES_VALIDAS[p]) continue;
    freq[p] = (freq[p] !== undefined ? freq[p] : 0) + 1;
  }
  var keys = Object.keys(freq);
  if (!keys.length) return "";
  var maxFreq = 0;
  for (var j = 0; j < keys.length; j++) if (freq[keys[j]] > maxFreq) maxFreq = freq[keys[j]];
  var winners = [];
  for (var k = 0; k < keys.length; k++) if (freq[keys[k]] === maxFreq) winners.push(keys[k]);
  winners.sort(); // desempate determinístico: A < D < M? Aqui alfabético.
  return winners[0];
}

/** Função manual: recalcula/gera a aba de ratings BT a partir da aba "Dados Finais". */
function gerarRatingsBradleyTerry() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("Dados Finais");
  if (!sheet) throw new Error("Aba 'Dados Finais' não encontrada. Execute gerarDadosFinaisCompletos() primeiro.");

  var data = sheet.getDataRange().getValues();
  if (data.length < 2) throw new Error("Aba 'Dados Finais' está vazia.");

  // Cabeçalho esperado: timestamp, avaliador, atleta, posicao, nota, velocidade, movimentacao
  var avaliacoes = [];
  for (var i = 1; i < data.length; i++) {
    var r = data[i];
    var av = {
      timestamp: r[0],
      avaliador: String(r[1] || "").trim(),
      atleta: String(r[2] || "").trim(),
      posicao: String(r[3] || "").trim(),
      nota: (r[4] === "" || r[4] === null || r[4] === undefined) ? null : Number(r[4]),
      velocidade: (r[5] === "" || r[5] === null || r[5] === undefined) ? null : Number(r[5]),
      movimentacao: (r[6] === "" || r[6] === null || r[6] === undefined) ? null : Number(r[6])
    };
    if (!av.avaliador || !av.atleta) continue;
    if (isNaN(av.nota)) av.nota = null;
    if (isNaN(av.velocidade)) av.velocidade = null;
    if (isNaN(av.movimentacao)) av.movimentacao = null;
    avaliacoes.push(av);
  }

  gerarRatingsBradleyTerryFromAvaliacoes_(ss, avaliacoes);
}
