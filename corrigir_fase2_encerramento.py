#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Corrige incrementalmente a Fase 2 já aplicada.

Correções:
- adiciona ScriptLock à exportação manual do XLSX;
- amplia a auditoria específica para exigir essa trava;
- define arquivos Python com LF em .gitattributes;
- normaliza os arquivos Python da raiz para LF.

Não executa Apps Script, não acessa planilhas e não publica implantação.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT / "APPS_SCRIPT_2026_2.gs"
AUDITOR = ROOT / "auditar_repositorio.py"
GITATTRIBUTES = ROOT / ".gitattributes"
MARKER = "A exportação manual do XLSX exige a coleta encerrada."
LOCK_MARKER = "Exportação manual usa trava exclusiva."


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"Âncora {label!r}: esperado 1 ocorrência, encontrado {count}.")
    return text.replace(old, new, 1)


def patch_app(text: str) -> str:
    old = """function exportarPlanilhaXlsx2026_2() {
  var collection = getCollectionState2026_2_();
  if (collection.estado !== COLLECTION_STATES_2026_2.ENCERRADA) {
    throw new Error('A exportação manual do XLSX exige a coleta encerrada.');
  }
  var result = exportOfficialXlsx2026_2_();
  Logger.log('Arquivo XLSX oficial: ' + result.url);
  return result.url;
}"""
    new = """function exportarPlanilhaXlsx2026_2() {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    lock.waitLock(30000);
    lockAcquired = true;

    var collection = getCollectionState2026_2_();
    if (collection.estado !== COLLECTION_STATES_2026_2.ENCERRADA) {
      throw new Error('A exportação manual do XLSX exige a coleta encerrada.');
    }

    var result = exportOfficialXlsx2026_2_();
    Logger.log('Arquivo XLSX oficial: ' + result.url);
    return result.url;
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}"""

    if old in text:
        return replace_once(text, old, new, "wrapper da exportação manual")
    if new in text:
        print("Trava da exportação manual já aplicada.")
        return text
    if MARKER not in text:
        raise RuntimeError("Fase 2 não identificada no Apps Script.")
    raise RuntimeError("Wrapper da exportação manual diverge do formato esperado.")


def patch_auditor(text: str) -> str:
    if LOCK_MARKER not in text:
        anchor = """    public_block = function_block(app, \"getPublicCollectionState2026_2_\")"""
        insertion = """    manual_export_block = function_block(app, \"exportarPlanilhaXlsx2026_2\")
    if not manual_export_block:
        audit.fail(\"exportarPlanilhaXlsx2026_2() ausente.\")
    elif (
        \"LockService.getScriptLock()\" in manual_export_block
        and \"lock.waitLock(30000)\" in manual_export_block
        and \"lock.releaseLock()\" in manual_export_block
    ):
        audit.ok(\"Exportação manual usa trava exclusiva.\")
    else:
        audit.fail(\"Exportação manual não está protegida por trava exclusiva.\")

    public_block = function_block(app, \"getPublicCollectionState2026_2_\")"""
        text = replace_once(text, anchor, insertion, "auditoria da trava manual")

    py_check = '        (".gitattributes", r"\\*\\.py text eol=lf", "Python padronizado em LF."),\n'
    if py_check not in text:
        anchor = '        (".gitattributes", r"\\*\\.gs text eol=lf", "Apps Script padronizado em LF."),\n'
        text = replace_once(text, anchor, anchor + py_check, "auditoria de LF para Python")

    return text


def patch_gitattributes(text: str) -> str:
    rule = "*.py text eol=lf\n"
    if rule in text:
        return text
    return replace_once(
        text,
        "*.gs text eol=lf\n",
        "*.gs text eol=lf\n" + rule,
        "regra LF para Python",
    )


def normalize_python_files() -> list[str]:
    normalized: list[str] = []
    for path in sorted(ROOT.glob("*.py")):
        content = path.read_text(encoding="utf-8")
        path.write_text(content, encoding="utf-8", newline="\n")
        normalized.append(path.name)
    return normalized


def main() -> None:
    for path in (APP, AUDITOR, GITATTRIBUTES):
        if not path.is_file():
            raise RuntimeError(f"Arquivo obrigatório não encontrado: {path.name}")

    app_new = patch_app(APP.read_text(encoding="utf-8"))
    auditor_new = patch_auditor(AUDITOR.read_text(encoding="utf-8"))
    attributes_new = patch_gitattributes(GITATTRIBUTES.read_text(encoding="utf-8"))

    APP.write_text(app_new, encoding="utf-8", newline="\n")
    AUDITOR.write_text(auditor_new, encoding="utf-8", newline="\n")
    GITATTRIBUTES.write_text(attributes_new, encoding="utf-8", newline="\n")
    normalized = normalize_python_files()

    print("Correção incremental da Fase 2 aplicada.")
    print("Python normalizado em LF: " + ", ".join(normalized))
    print("Nenhuma função foi executada e nenhuma implantação foi publicada.")


if __name__ == "__main__":
    main()
