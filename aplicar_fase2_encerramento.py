#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Aplica a Fase 2 do encerramento seguro.

Pré-condição: `aplicar_fase1_encerramento.py` já foi executado.
Altera somente arquivos locais do repositório:
- APPS_SCRIPT_2026_2.gs
- auditar_repositorio.py

Não executa Apps Script, não acessa planilhas e não publica implantação.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT / "APPS_SCRIPT_2026_2.gs"
AUDITOR = ROOT / "auditar_repositorio.py"
PHASE1_MARKER = "COLLECTION_STATE_PROPERTY"
PHASE2_MARKER = "OFFICIAL_XLSX_FILE_ID_PROPERTY"


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"Âncora {label!r}: esperado 1 ocorrência, encontrado {count}.")
    return text.replace(old, new, 1)


def apply_app(text: str) -> str:
    if PHASE1_MARKER not in text:
        raise RuntimeError("A Fase 1 não foi aplicada em APPS_SCRIPT_2026_2.gs.")
    if PHASE2_MARKER in text:
        print("Fase 2 já aplicada em APPS_SCRIPT_2026_2.gs.")
        return text

    text = replace_once(
        text,
        "  COLLECTION_REPORT_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_COLLECTION_REPORT',\n"
        "  ARQUIVO_XLSX: 'AvaliacaoAtletas_2026_2.xlsx'",
        "  COLLECTION_REPORT_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_COLLECTION_REPORT',\n"
        "  OFFICIAL_XLSX_FILE_ID_PROPERTY: 'AVALIACAO_ATLETAS_2026_2_OFFICIAL_XLSX_FILE_ID',\n"
        "  ARQUIVO_XLSX: 'AvaliacaoAtletas_2026_2.xlsx'",
        "propriedade do XLSX oficial",
    )

    helpers = r'''

function snapshotSheet2026_2_(sheet) {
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

function restoreSheetSnapshot2026_2_(sheet, snapshot) {
  if (!snapshot || !snapshot.rows || !snapshot.columns) return;
  sheet.clearContents();
  var range = sheet.getRange(1, 1, snapshot.rows, snapshot.columns);
  range.setValues(snapshot.values);
  range.setNumberFormats(snapshot.numberFormats);
}

function getDriveFileOrNull2026_2_(fileId) {
  fileId = String(fileId || '').trim();
  if (!fileId) return null;
  try { return DriveApp.getFileById(fileId); }
  catch (err) { return null; }
}

function exportOfficialXlsx2026_2_() {
  var ss = getOperationalSpreadsheet_();
  var sourceFileId = ss.getId();
  var exportUrl = 'https://www.googleapis.com/drive/v3/files/' + sourceFileId +
    '/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var response = UrlFetchApp.fetch(exportUrl, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });
  var code = response.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Falha ao exportar XLSX. HTTP ' + code + ': ' + response.getContentText());
  }

  var properties = PropertiesService.getScriptProperties();
  var propertyKey = CONFIG_2026_2.OFFICIAL_XLSX_FILE_ID_PROPERTY;
  var previousFileId = String(properties.getProperty(propertyKey) || '').trim();
  var previousFile = getDriveFileOrNull2026_2_(previousFileId);
  var previousWasTrashed = false;
  var newFile = null;

  try {
    var blob = response.getBlob().setName(CONFIG_2026_2.ARQUIVO_XLSX);
    newFile = DriveApp.createFile(blob);

    if (previousFile && previousFile.getId() !== newFile.getId() && !previousFile.isTrashed()) {
      previousFile.setTrashed(true);
      previousWasTrashed = true;
    }

    properties.setProperty(propertyKey, newFile.getId());

    return {
      url: newFile.getUrl(),
      fileId: newFile.getId(),
      previousFileId: previousFileId,
      previousWasTrashed: previousWasTrashed,
      replaced: Boolean(previousFileId && previousFileId !== newFile.getId())
    };
  } catch (err) {
    if (newFile) {
      try { newFile.setTrashed(true); }
      catch (cleanupErr) { Logger.log('Falha ao remover XLSX incompleto: ' + cleanupErr.message); }
    }
    if (previousFile && previousWasTrashed) {
      try { previousFile.setTrashed(false); }
      catch (restoreErr) { Logger.log('Falha ao restaurar XLSX anterior: ' + restoreErr.message); }
    }
    if (previousFileId) properties.setProperty(propertyKey, previousFileId);
    else properties.deleteProperty(propertyKey);
    throw err;
  }
}

function rollbackOfficialXlsx2026_2_(exportResult) {
  if (!exportResult) return;
  var properties = PropertiesService.getScriptProperties();
  var propertyKey = CONFIG_2026_2.OFFICIAL_XLSX_FILE_ID_PROPERTY;
  var newFile = getDriveFileOrNull2026_2_(exportResult.fileId);
  var previousFile = getDriveFileOrNull2026_2_(exportResult.previousFileId);

  if (newFile && !newFile.isTrashed()) newFile.setTrashed(true);
  if (previousFile && exportResult.previousWasTrashed && previousFile.isTrashed()) {
    previousFile.setTrashed(false);
  }

  if (exportResult.previousFileId) {
    properties.setProperty(propertyKey, exportResult.previousFileId);
  } else {
    properties.deleteProperty(propertyKey);
  }
}
'''

    text = replace_once(
        text,
        "function countCurrentRoundResponses2026_2_() {",
        helpers + "\nfunction countCurrentRoundResponses2026_2_() {",
        "helpers transacionais da fase 2",
    )

    old_vars = """  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  var stateChanged = false;
  var startedAt = new Date();"""
    new_vars = """  var lock = LockService.getScriptLock();
  var lockAcquired = false;
  var stateChanged = false;
  var rankingSheet = null;
  var rankingSnapshot = null;
  var xlsxExportResult = null;
  var startedAt = new Date();"""
    text = replace_once(text, old_vars, new_vars, "variáveis transacionais do encerramento")

    old_processing = """    var ss = getOperationalSpreadsheet_();
    ensureOperationalStructure_(ss);
    recalcularRanking2026_2_();
    var xlsxUrl = exportarPlanilhaXlsx2026_2();

    var ranking = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RANKING);"""
    new_processing = """    var ss = getOperationalSpreadsheet_();
    ensureOperationalStructure_(ss);
    rankingSheet = ensureOperationalSheet_(ss, CONFIG_2026_2.ABA_RANKING);
    rankingSnapshot = snapshotSheet2026_2_(rankingSheet);

    recalcularRanking2026_2_();
    xlsxExportResult = exportOfficialXlsx2026_2_();

    var ranking = rankingSheet;"""
    text = replace_once(text, old_processing, new_processing, "snapshot, ranking e exportação oficial")

    text = replace_once(
        text,
        "      xlsxUrl: xlsxUrl\n    };",
        "      xlsxUrl: xlsxExportResult.url,\n"
        "      xlsxFileId: xlsxExportResult.fileId,\n"
        "      xlsxSubstituido: xlsxExportResult.replaced\n"
        "    };",
        "metadados do XLSX no relatório",
    )

    old_catch_start = """  } catch (err) {
    if (lockAcquired && stateChanged) {
      var failedAt = new Date();"""
    new_catch_start = """  } catch (err) {
    var rollbackErrors = [];
    if (lockAcquired && stateChanged) {
      if (xlsxExportResult) {
        try { rollbackOfficialXlsx2026_2_(xlsxExportResult); }
        catch (xlsxRollbackErr) { rollbackErrors.push('XLSX: ' + (xlsxRollbackErr.message || String(xlsxRollbackErr))); }
      }
      if (rankingSheet && rankingSnapshot) {
        try { restoreSheetSnapshot2026_2_(rankingSheet, rankingSnapshot); }
        catch (rankingRollbackErr) { rollbackErrors.push('Ranking: ' + (rankingRollbackErr.message || String(rankingRollbackErr))); }
      }
      var failedAt = new Date();"""
    text = replace_once(text, old_catch_start, new_catch_start, "rollback antes do estado de erro")

    text = replace_once(
        text,
        "        message: err.message || String(err)\n      };",
        "        message: (err.message || String(err)) +\n"
        "          (rollbackErrors.length ? ' | Falhas no rollback: ' + rollbackErrors.join('; ') : '')\n"
        "      };",
        "registro das falhas de rollback",
    )

    old_export = """function exportarPlanilhaXlsx2026_2() {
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
}"""
    new_export = """function exportarPlanilhaXlsx2026_2() {
  var collection = getCollectionState2026_2_();
  if (collection.estado !== COLLECTION_STATES_2026_2.ENCERRADA) {
    throw new Error('A exportação manual do XLSX exige a coleta encerrada.');
  }
  var result = exportOfficialXlsx2026_2_();
  Logger.log('Arquivo XLSX oficial: ' + result.url);
  return result.url;
}"""
    text = replace_once(text, old_export, new_export, "compatibilidade segura da exportação manual")

    required = [
        "OFFICIAL_XLSX_FILE_ID_PROPERTY",
        "function snapshotSheet2026_2_(sheet)",
        "function restoreSheetSnapshot2026_2_(sheet, snapshot)",
        "function exportOfficialXlsx2026_2_()",
        "function rollbackOfficialXlsx2026_2_(exportResult)",
        "rankingSnapshot = snapshotSheet2026_2_(rankingSheet)",
        "xlsxExportResult = exportOfficialXlsx2026_2_()",
        "rollbackOfficialXlsx2026_2_(xlsxExportResult)",
        "restoreSheetSnapshot2026_2_(rankingSheet, rankingSnapshot)",
        "xlsxFileId: xlsxExportResult.fileId",
        "A exportação manual do XLSX exige a coleta encerrada.",
    ]
    missing = [token for token in required if token not in text]
    if missing:
        raise RuntimeError("Validação da Fase 2 falhou; tokens ausentes: " + ", ".join(missing))

    return text


def apply_auditor(text: str) -> str:
    if "def audit_closure(" in text:
        print("Auditoria específica do encerramento já aplicada.")
        return text

    audit_function = r'''

def audit_closure(audit: Audit, root: Path) -> None:
    audit.section("10. Encerramento seguro")
    app = read(root, "APPS_SCRIPT_2026_2.gs")

    checks = (
        (r"COLLECTION_STATE_PROPERTY:\s*['\"]", "Backend define propriedade do estado da coleta."),
        (r"OFFICIAL_XLSX_FILE_ID_PROPERTY:\s*['\"]", "Backend define propriedade do XLSX oficial."),
        (r"p\.collectionStatus\s*!==\s*undefined[\s\S]{0,120}getPublicCollectionState2026_2_", "GET expõe somente o estado público da coleta."),
        (r"coleta:\s*getPublicCollectionState2026_2_\(\)", "Ping usa o estado público da coleta."),
        (r"function\s+assertCollectionOpen2026_2_", "Backend possui gate de coleta aberta."),
        (r"assertCollectionOpen2026_2_\(['\"]autenticar ou criar credencial['\"]\)", "Autenticação é bloqueada após o encerramento."),
        (r"assertCollectionOpen2026_2_\(['\"]salvar rascunho['\"]\)", "Salvamento de rascunho é bloqueado após o encerramento."),
        (r"assertCollectionOpen2026_2_\(['\"]remover rascunho['\"]\)", "Remoção de rascunho é bloqueada após o encerramento."),
        (r"assertCollectionOpen2026_2_\(['\"]enviar votos['\"]\)", "Novos votos são bloqueados após o encerramento."),
        (r"var\s+stateChanged\s*=\s*false", "Encerramento distingue trava adquirida de estado alterado."),
        (r"if\s*\(\s*lockAcquired\s*&&\s*stateChanged\s*\)", "Timeout de trava não altera o estado da coleta."),
        (r"relatorio:\s*null", "Reabertura remove o relatório anterior."),
        (r"rankingSnapshot\s*=\s*snapshotSheet2026_2_\(rankingSheet\)", "Encerramento cria snapshot do ranking."),
        (r"restoreSheetSnapshot2026_2_\(rankingSheet,\s*rankingSnapshot\)", "Falha restaura o ranking anterior."),
        (r"xlsxExportResult\s*=\s*exportOfficialXlsx2026_2_\(\)", "Encerramento gera o XLSX oficial."),
        (r"rollbackOfficialXlsx2026_2_\(xlsxExportResult\)", "Falha restaura o XLSX oficial anterior."),
        (r"properties\.setProperty\(propertyKey,\s*newFile\.getId\(\)\)", "ID do XLSX oficial é persistido."),
        (r"previousFile\.setTrashed\(true\)", "XLSX oficial anterior é arquivado na substituição."),
        (r"A exportação manual do XLSX exige a coleta encerrada\.", "Exportação manual exige coleta encerrada."),
    )
    for pattern, label in checks:
        check_pattern(audit, app, pattern, label)

    public_block = function_block(app, "getPublicCollectionState2026_2_")
    if not public_block:
        audit.fail("getPublicCollectionState2026_2_() ausente.")
    elif re.search(r"\berro\b|ultimoRelatorio|xlsxUrl|xlsxFileId", public_block):
        audit.fail("Estado público expõe erro, relatório ou identificador do XLSX.")
    else:
        audit.ok("Estado público não expõe dados administrativos.")

    submit_block = function_block(app, "submitVotes_")
    idempotent_at = submit_block.find("idempotent: true")
    gate_at = submit_block.find("assertCollectionOpen2026_2_('enviar votos')")
    if 0 <= idempotent_at < gate_at:
        audit.ok("Retorno idempotente permanece disponível após o fechamento.")
    else:
        audit.fail("Gate da coleta pode impedir o retorno idempotente de submissão finalizada.")

    closure_block = function_block(app, "encerrarVotacao2026_2")
    snapshot_at = closure_block.find("snapshotSheet2026_2_(rankingSheet)")
    ranking_at = closure_block.find("recalcularRanking2026_2_()")
    export_at = closure_block.find("exportOfficialXlsx2026_2_()")
    if 0 <= snapshot_at < ranking_at < export_at:
        audit.ok("Ordem transacional: snapshot, ranking e XLSX.")
    else:
        audit.fail("Ordem transacional do encerramento está incorreta.")
'''

    text = replace_once(
        text,
        "\ndef audit_syntax(audit: Audit, root: Path) -> None:\n    audit.section(\"10. Sintaxe e integridade\")",
        audit_function + "\n\ndef audit_syntax(audit: Audit, root: Path) -> None:\n    audit.section(\"11. Sintaxe e integridade\")",
        "inserção da auditoria de encerramento",
    )
    text = replace_once(
        text,
        'audit.section("11. Higiene Git")',
        'audit.section("12. Higiene Git")',
        "renumeração da higiene Git",
    )
    text = replace_once(
        text,
        "    audit_filter(audit, root)\n    audit_syntax(audit, root)",
        "    audit_filter(audit, root)\n    audit_closure(audit, root)\n    audit_syntax(audit, root)",
        "chamada da auditoria de encerramento",
    )
    return text


def main() -> None:
    if not APP.is_file() or not AUDITOR.is_file():
        raise RuntimeError("APPS_SCRIPT_2026_2.gs ou auditar_repositorio.py não encontrado.")

    app_original = APP.read_text(encoding="utf-8")
    auditor_original = AUDITOR.read_text(encoding="utf-8")
    app_new = apply_app(app_original)
    auditor_new = apply_auditor(auditor_original)

    APP.write_text(app_new, encoding="utf-8", newline="\n")
    AUDITOR.write_text(auditor_new, encoding="utf-8", newline="\n")

    print("Fase 2 aplicada em APPS_SCRIPT_2026_2.gs e auditar_repositorio.py.")
    print("Nenhuma função foi executada e nenhuma implantação foi publicada.")


if __name__ == "__main__":
    main()
