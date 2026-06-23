#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Aplica a Fase 1 do encerramento seguro em APPS_SCRIPT_2026_2.gs.

A transformação é determinística e falha se qualquer âncora esperada divergir.
Não executa Apps Script, não acessa planilhas e não publica a implantação.
"""

from pathlib import Path

TARGET = Path(__file__).resolve().parent / "APPS_SCRIPT_2026_2.gs"
MARKER = "COLLECTION_STATE_PROPERTY"


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"Âncora {label!r}: esperado 1 ocorrência, encontrado {count}.")
    return text.replace(old, new, 1)


def main() -> None:
    if not TARGET.is_file():
        raise RuntimeError(f"Arquivo não encontrado: {TARGET}")

    text = TARGET.read_text(encoding="utf-8")
    if MARKER in text:
        print("Fase 1 já aplicada; nenhuma alteração realizada.")
        return

    text = replace_once(
        text,
        "  REQUEST_RESULT_TTL_SECONDS: 600,\n  ARQUIVO_XLSX: 'AvaliacaoAtletas_2026_2.xlsx'",
        "  REQUEST_RESULT_TTL_SECONDS: 600,\n"
        "  COLLECTION_STATE_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_COLLECTION_STATE',\n"
        "  COLLECTION_STARTED_AT_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_COLLECTION_STARTED_AT',\n"
        "  COLLECTION_ENDED_AT_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_COLLECTION_ENDED_AT',\n"
        "  COLLECTION_ERROR_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_COLLECTION_ERROR',\n"
        "  COLLECTION_REPORT_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_COLLECTION_REPORT',\n"
        "  ARQUIVO_XLSX: 'AvaliacaoAtletas_2026_2.xlsx'",
        "configuração das propriedades",
    )

    helpers = r'''

var COLLECTION_STATES_2026_2 = {
  ABERTA: 'aberta',
  ENCERRANDO: 'encerrando',
  ENCERRADA: 'encerrada',
  ERRO: 'erro'
};

function parseStoredJson2026_2_(raw) {
  if (!raw) return null;
  try { return JSON.parse(raw); }
  catch (err) { return null; }
}

function setOptionalScriptProperty2026_2_(properties, key, value) {
  if (value === undefined) return;
  if (value === null || String(value) === '') properties.deleteProperty(key);
  else properties.setProperty(key, String(value));
}

function getCollectionState2026_2_() {
  var properties = PropertiesService.getScriptProperties();
  var state = String(properties.getProperty(CONFIG_2026_2.COLLECTION_STATE_PROPERTY) || COLLECTION_STATES_2026_2.ABERTA);
  var validStates = Object.keys(COLLECTION_STATES_2026_2).map(function(key) {
    return COLLECTION_STATES_2026_2[key];
  });
  if (validStates.indexOf(state) < 0) state = COLLECTION_STATES_2026_2.ERRO;

  return {
    status: 'ok',
    rodada: CONFIG_2026_2.RODADA,
    estado: state,
    aberta: state === COLLECTION_STATES_2026_2.ABERTA,
    iniciadoEm: properties.getProperty(CONFIG_2026_2.COLLECTION_STARTED_AT_PROPERTY) || '',
    encerradoEm: properties.getProperty(CONFIG_2026_2.COLLECTION_ENDED_AT_PROPERTY) || '',
    erro: properties.getProperty(CONFIG_2026_2.COLLECTION_ERROR_PROPERTY) || '',
    ultimoRelatorio: parseStoredJson2026_2_(properties.getProperty(CONFIG_2026_2.COLLECTION_REPORT_PROPERTY))
  };
}

function getPublicCollectionState2026_2_() {
  var collection = getCollectionState2026_2_();
  return {
    status: collection.status,
    rodada: collection.rodada,
    estado: collection.estado,
    aberta: collection.aberta,
    iniciadoEm: collection.iniciadoEm,
    encerradoEm: collection.encerradoEm
  };
}

function setCollectionState2026_2_(state, details) {
  var allowed = Object.keys(COLLECTION_STATES_2026_2).map(function(key) {
    return COLLECTION_STATES_2026_2[key];
  });
  if (allowed.indexOf(state) < 0) throw new Error('Estado de coleta inválido: ' + state + '.');

  details = details || {};
  var properties = PropertiesService.getScriptProperties();
  properties.setProperty(CONFIG_2026_2.COLLECTION_STATE_PROPERTY, state);
  setOptionalScriptProperty2026_2_(properties, CONFIG_2026_2.COLLECTION_STARTED_AT_PROPERTY, details.iniciadoEm);
  setOptionalScriptProperty2026_2_(properties, CONFIG_2026_2.COLLECTION_ENDED_AT_PROPERTY, details.encerradoEm);
  setOptionalScriptProperty2026_2_(properties, CONFIG_2026_2.COLLECTION_ERROR_PROPERTY, details.erro);

  if (details.relatorio !== undefined) {
    if (details.relatorio === null) properties.deleteProperty(CONFIG_2026_2.COLLECTION_REPORT_PROPERTY);
    else properties.setProperty(CONFIG_2026_2.COLLECTION_REPORT_PROPERTY, JSON.stringify(details.relatorio));
  }

  return getCollectionState2026_2_();
}

function assertCollectionOpen2026_2_(operation) {
  var collection = getCollectionState2026_2_();
  if (!collection.aberta) {
    throw new Error(
      'A coleta 2026.2 não está aberta para ' + String(operation || 'esta operação') +
      '. Estado atual: ' + collection.estado + '.'
    );
  }
  return collection;
}

function countCurrentRoundResponses2026_2_() {
  var ss = getOperationalSpreadsheet_();
  var sheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RESPOSTAS);
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var values = sheet.getRange(2, 8, last - 1, 1).getValues();
  var count = 0;
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0] || '') === CONFIG_2026_2.RODADA) count++;
  }
  return count;
}
'''

    text = replace_once(
        text,
        "var JSONP_CALLBACK_ = '';\n\nfunction doGet(e) {",
        "var JSONP_CALLBACK_ = '';" + helpers + "\nfunction doGet(e) {",
        "inserção dos helpers de estado",
    )

    text = replace_once(
        text,
        "    if (p.ping !== undefined) return json_(versaoOperacional2026_2());\n    if (p.athletes !== undefined)",
        "    if (p.ping !== undefined) return json_(versaoOperacional2026_2());\n"
        "    if (p.collectionStatus !== undefined) return json_(getPublicCollectionState2026_2_());\n"
        "    if (p.athletes !== undefined)",
        "endpoint público do estado",
    )

    text = replace_once(
        text,
        "function handleAuth_(ss, avaliadorRaw, avaliadorKey, data) {\n  var codigo = String(data.codigo || '');",
        "function handleAuth_(ss, avaliadorRaw, avaliadorKey, data) {\n"
        "  assertCollectionOpen2026_2_('autenticar ou criar credencial');\n"
        "  var codigo = String(data.codigo || '');",
        "bloqueio da autenticação",
    )

    text = replace_once(
        text,
        "      } else if (data.action === 'clearDraft') {\n        deleteDraftRow_(ss, avaliadorKey);",
        "      } else if (data.action === 'clearDraft') {\n"
        "        assertCollectionOpen2026_2_('remover rascunho');\n"
        "        deleteDraftRow_(ss, avaliadorKey);",
        "bloqueio da remoção do rascunho",
    )

    text = replace_once(
        text,
        "function saveDraft_(ss, avaliadorRaw, avaliadorKey, state) {\n  var sheet = ensureOperationalSheet_",
        "function saveDraft_(ss, avaliadorRaw, avaliadorKey, state) {\n"
        "  assertCollectionOpen2026_2_('salvar rascunho');\n"
        "  var sheet = ensureOperationalSheet_",
        "bloqueio do salvamento do rascunho",
    )

    text = replace_once(
        text,
        "  if (findControleRow_(sheetControle, avaliadorKey) > 0) {\n    return { status: 'erro', message: 'Você já enviou seus votos nesta rodada.' };\n  }",
        "  assertCollectionOpen2026_2_('enviar votos');\n\n"
        "  if (findControleRow_(sheetControle, avaliadorKey) > 0) {\n"
        "    return { status: 'erro', message: 'Você já enviou seus votos nesta rodada.' };\n"
        "  }",
        "bloqueio de novas submissões",
    )

    old_close = """function encerrarVotacao2026_2() {
  var ss = getOperationalSpreadsheet_();
  ensureOperationalStructure_(ss);
  recalcularRanking2026_2_();
  exportarPlanilhaXlsx2026_2();
  Logger.log('Encerramento 2026.2 concluído.');
}"""

    new_close = r'''function statusColeta2026_2() {
  var result = getCollectionState2026_2_();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function reabrirColeta2026_2() {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  try {
    lock.waitLock(30000);
    lockAcquired = true;
    var result = setCollectionState2026_2_(COLLECTION_STATES_2026_2.ABERTA, {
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

function encerrarVotacao2026_2() {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  var stateChanged = false;
  var startedAt = new Date();

  try {
    lock.waitLock(30000);
    lockAcquired = true;

    var current = getCollectionState2026_2_();
    if (current.estado === COLLECTION_STATES_2026_2.ENCERRANDO) {
      throw new Error('Já existe um encerramento em andamento.');
    }

    setCollectionState2026_2_(COLLECTION_STATES_2026_2.ENCERRANDO, {
      iniciadoEm: toIsoString_(startedAt),
      encerradoEm: '',
      erro: ''
    });
    stateChanged = true;

    var ss = getOperationalSpreadsheet_();
    ensureOperationalStructure_(ss);
    recalcularRanking2026_2_();
    var xlsxUrl = exportarPlanilhaXlsx2026_2();

    var ranking = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RANKING);
    var completedAt = new Date();
    var report = {
      status: 'sucesso',
      rodada: CONFIG_2026_2.RODADA,
      estado: COLLECTION_STATES_2026_2.ENCERRADA,
      iniciadoEm: toIsoString_(startedAt),
      encerradoEm: toIsoString_(completedAt),
      avaliadoresFinalizados: countCurrentRoundVotes_(),
      respostasRegistradas: countCurrentRoundResponses2026_2_(),
      atletasNoRanking: Math.max(0, ranking.getLastRow() - 1),
      xlsxUrl: xlsxUrl
    };

    setCollectionState2026_2_(COLLECTION_STATES_2026_2.ENCERRADA, {
      iniciadoEm: report.iniciadoEm,
      encerradoEm: report.encerradoEm,
      erro: '',
      relatorio: report
    });

    Logger.log(JSON.stringify(report, null, 2));
    return report;
  } catch (err) {
    if (lockAcquired && stateChanged) {
      var failedAt = new Date();
      var errorReport = {
        status: 'erro',
        rodada: CONFIG_2026_2.RODADA,
        estado: COLLECTION_STATES_2026_2.ERRO,
        iniciadoEm: toIsoString_(startedAt),
        encerradoEm: toIsoString_(failedAt),
        message: err.message || String(err)
      };
      setCollectionState2026_2_(COLLECTION_STATES_2026_2.ERRO, {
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
}'''

    text = replace_once(text, old_close, new_close, "rotina de encerramento")

    text = replace_once(
        text,
        "    backend: 'APPS_SCRIPT_2026_2.gs'\n  };",
        "    backend: 'APPS_SCRIPT_2026_2.gs',\n"
        "    coleta: getPublicCollectionState2026_2_()\n"
        "  };",
        "estado público no ping",
    )

    required = [
        "function getCollectionState2026_2_()",
        "function getPublicCollectionState2026_2_()",
        "function reabrirColeta2026_2()",
        "function encerrarVotacao2026_2()",
        "assertCollectionOpen2026_2_('enviar votos')",
        "p.collectionStatus !== undefined) return json_(getPublicCollectionState2026_2_())",
        "coleta: getPublicCollectionState2026_2_()",
        "var stateChanged = false;",
        "if (lockAcquired && stateChanged)",
        "relatorio: null",
    ]
    missing = [token for token in required if token not in text]
    if missing:
        raise RuntimeError("Validação final falhou; tokens ausentes: " + ", ".join(missing))

    forbidden = [
        "p.collectionStatus !== undefined) return json_(getCollectionState2026_2_())",
        "coleta: getCollectionState2026_2_()",
    ]
    present_forbidden = [token for token in forbidden if token in text]
    if present_forbidden:
        raise RuntimeError(
            "Validação final falhou; estado administrativo exposto publicamente: "
            + ", ".join(present_forbidden)
        )

    TARGET.write_text(text, encoding="utf-8", newline="\n")
    print("Fase 1 corrigida aplicada em APPS_SCRIPT_2026_2.gs.")
    print("Nenhuma função foi executada e nenhuma implantação foi publicada.")


if __name__ == "__main__":
    main()
