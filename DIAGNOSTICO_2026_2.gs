/**
 * Diagnóstico manual e estritamente somente leitura da rodada 2026.2.
 *
 * Este arquivo é aditivo e não substitui APPS_SCRIPT_2026_2.gs.
 * No editor do Google Apps Script, crie um novo arquivo chamado
 * "Diagnostico.gs", cole este conteúdo Raw e execute apenas:
 *
 *   diagnosticoSomenteLeitura2026_2()
 *
 * A rotina não cria abas, não altera cabeçalhos, não modifica permissões
 * do Drive e não grava qualquer valor nas planilhas.
 */

function diagnosticoSomenteLeitura2026_2() {
  var report = {
    rodada: CONFIG_2026_2.RODADA,
    versao: CONFIG_2026_2.VERSAO_OPERACIONAL,
    timestamp: toIsoString_(new Date()),
    sourceFile: 'DIAGNOSTICO_2026_2.gs',
    readOnly: true,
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
    addCheck(
      'Versão operacional',
      !!CONFIG_2026_2.VERSAO_OPERACIONAL,
      CONFIG_2026_2.VERSAO_OPERACIONAL || 'Versão ausente.'
    );

    var ss = getOperationalSpreadsheet_();
    var requiredSheets = [
      CONFIG_2026_2.ABA_RESPOSTAS,
      CONFIG_2026_2.ABA_CONTROLE,
      CONFIG_2026_2.ABA_RASCUNHO,
      CONFIG_2026_2.ABA_RANKING,
      CONFIG_2026_2.ABA_CREDENCIAIS,
      CONFIG_2026_2.ABA_SUBMISSOES
    ];

    for (var i = 0; i < requiredSheets.length; i++) {
      var sheetName = requiredSheets[i];
      var sheet = ss.getSheetByName(sheetName);
      addCheck(
        'Aba operacional: ' + sheetName,
        !!sheet,
        sheet ? 'Aba encontrada.' : 'Aba ausente.'
      );

      if (sheet) {
        var expected = diagnosticoExpectedHeaders2026_2_(sheetName);
        var inspection = diagnosticoInspectHeaders2026_2_(sheet, expected);
        addCheck('Cabeçalhos: ' + sheetName, inspection.ok, inspection.detail);
      }
    }

    addCheck(
      'Aba Eventos ausente',
      !ss.getSheetByName('Eventos'),
      ss.getSheetByName('Eventos')
        ? 'A aba Eventos existe, embora não faça parte do contrato operacional.'
        : 'Aba Eventos não encontrada, conforme o contrato atual.'
    );

    var atletas = readCurrentAthletes_();
    addCheck(
      'Atletas carregados da fonte',
      atletas.length > 0,
      atletas.length + ' atleta(s) encontrados na aba Notas pelada.'
    );

    var goleiros = atletas.filter(function(atleta) {
      return String(atleta.posicao || '').toUpperCase() === 'G';
    });
    addCheck(
      'Regra de goleiros por posição G',
      true,
      goleiros.length + ' goleiro(s) identificado(s) por posição G.'
    );

    var fotos = getDrivePhotoMap_();
    var nFotos = Object.keys(fotos).length;
    var atletasComFoto = atletas.filter(function(atleta) {
      return !!fotos[atleta.key];
    }).length;

    addCheck(
      'Fotos dinâmicas do Drive',
      nFotos > 0,
      nFotos + ' foto(s) mapeada(s) por nome normalizado.'
    );
    addCheck(
      'Ao menos um atleta com foto',
      atletasComFoto > 0,
      atletasComFoto + ' atleta(s) da fonte possuem foto correspondente.'
    );

    var assets = [
      {
        name: 'Painel compartilhado desktop/mobile',
        file: 'churrasco-2025-07.jpg',
        size: 'w1600'
      },
      {
        name: 'Fundo global desktop',
        file: 'background-avaliacao-atletas-2026-2.png',
        size: 'w2000'
      },
      {
        name: 'Fundo global mobile',
        file: 'background-avaliacao-atletas-2026-2-mobile-portrait.png',
        size: 'w1600'
      }
    ];

    for (var a = 0; a < assets.length; a++) {
      var asset = assets[a];
      var assetUrl = getDriveImageUrlByFileName_(asset.file, asset.size);
      addCheck(
        asset.name,
        !!assetUrl,
        assetUrl
          ? asset.file + ': URL retornada.'
          : asset.file + ': arquivo não encontrado ou sem URL.'
      );
    }

    var controle = ss.getSheetByName(CONFIG_2026_2.ABA_CONTROLE);
    if (controle) {
      var totalFinalizados = diagnosticoCountFinalizados2026_2_(controle);
      addCheck(
        'Contagem de finalizados',
        totalFinalizados >= 0,
        totalFinalizados + ' avaliador(es) finalizado(s) na rodada ' + CONFIG_2026_2.RODADA + '.'
      );
    }
  } catch (err) {
    addCheck(
      'Diagnóstico executado sem exceção',
      false,
      err && err.message ? err.message : String(err)
    );
  }

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

function diagnosticoExpectedHeaders2026_2_(name) {
  if (name === CONFIG_2026_2.ABA_RESPOSTAS) {
    return [
      'timestamp', 'avaliador', 'atleta_avaliado', 'posicao', 'nota',
      'velocidade', 'movimentacao', 'rodada', 'submission_id'
    ];
  }

  if (name === CONFIG_2026_2.ABA_CONTROLE) {
    return ['timestamp', 'avaliador', 'status', 'rodada', 'submission_id'];
  }

  if (name === CONFIG_2026_2.ABA_RASCUNHO) {
    return ['timestamp', 'avaliador', 'draft_json', 'rodada'];
  }

  if (name === CONFIG_2026_2.ABA_RANKING) {
    return [
      'Atleta', 'Nº Votos', 'Posição (Moda)',
      'Média Técnica', 'Média Velocidade', 'Média Movimentação',
      'Mediana Técnica', 'Mediana Velocidade', 'Mediana Movimentação',
      'Moda Técnica', 'Moda Velocidade', 'Moda Movimentação',
      'CV Técnica (%)', 'CV Velocidade (%)', 'CV Movimentação (%)'
    ];
  }

  if (name === CONFIG_2026_2.ABA_CREDENCIAIS) {
    return [
      'timestamp', 'avaliador', 'avaliador_key', 'salt',
      'codigo_hash', 'status', 'ultimo_login'
    ];
  }

  if (name === CONFIG_2026_2.ABA_SUBMISSOES) {
    return [
      'timestamp', 'submission_id', 'avaliador', 'avaliador_key',
      'status', 'rodada', 'votos_validos', 'message', 'updated_at'
    ];
  }

  return [];
}

function diagnosticoInspectHeaders2026_2_(sheet, expected) {
  if (!sheet || !expected || !expected.length) {
    return {
      ok: false,
      detail: 'Aba ou contrato de cabeçalhos ausente.'
    };
  }

  var lastColumn = sheet.getLastColumn();
  var width = Math.max(lastColumn, expected.length);
  var actual = lastColumn > 0
    ? sheet.getRange(1, 1, 1, width).getDisplayValues()[0]
    : [];

  var normalizedActual = actual.map(function(value) {
    return String(value || '').trim();
  });

  var ok = lastColumn === expected.length;
  for (var i = 0; i < expected.length; i++) {
    if (normalizedActual[i] !== expected[i]) ok = false;
  }

  return {
    ok: ok,
    detail: ok
      ? 'Cabeçalhos conferem exatamente com o contrato operacional.'
      : 'Esperado: ' + JSON.stringify(expected) +
        ' | Atual: ' + JSON.stringify(actual)
  };
}

function diagnosticoCountFinalizados2026_2_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  var values = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  var total = 0;

  for (var i = 0; i < values.length; i++) {
    if (
      isFinalizado_(values[i][2]) &&
      String(values[i][3] || '') === CONFIG_2026_2.RODADA
    ) {
      total++;
    }
  }

  return total;
}
