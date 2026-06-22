#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Auditoria local — Avaliação de Atletas 2026.2

Uso:
    python auditar_repositorio.py
    python auditar_repositorio.py --strict

Retorno:
    0 = auditoria aprovada
    1 = auditoria com falhas

Escopo:
    - valida o contrato operacional implementado na rodada 2026.2;
    - não executa o Apps Script nem altera arquivos;
    - pagina_avaliacao.html permanece classificada como legado;
    - a ausência do executável Node.js não reprova a auditoria: nesse caso,
      permanecem ativas as verificações estruturais internas.
"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Iterable


EXPECTED_VERSION = "2026_2-2026-06-19-versionamento"
EXPECTED_ROUND = "2026_2"

PANEL_BACKGROUND_FILE = "churrasco-2025-07.jpg"
PAGE_BACKGROUND_FILE = "background-avaliacao-atletas-2026-2.png"
MOBILE_BACKGROUND_FILE = "background-avaliacao-atletas-2026-2-mobile-portrait.png"

BACKGROUND_ASSETS = {
    PANEL_BACKGROUND_FILE: "w1600",
    PAGE_BACKGROUND_FILE: "w2000",
    MOBILE_BACKGROUND_FILE: "w1600",
}

ADMIN_SHARING_FUNCTIONS = {
    "prepararImagemFundo2026_2": PANEL_BACKGROUND_FILE,
    "prepararBackgroundPagina2026_2": PAGE_BACKGROUND_FILE,
    "prepararBackgroundPaginaMobilePortrait2026_2": MOBILE_BACKGROUND_FILE,
}

REQUIRED_FILES = [
    "index.html",
    "APPS_SCRIPT_2026_2.gs",
    "DIAGNOSTICO_2026_2.gs",
    "status.html",
    "pagina_encerramento.html",
    "README.md",
    "CONTRATO_OPERACIONAL_2026_2.md",
    "CHECKLIST_PUBLICACAO_2026_2.md",
    ".gitignore",
    ".gitattributes",
    ".editorconfig",
]

ACTIVE_OPERATIONAL_FILES = {
    "index.html",
    "APPS_SCRIPT_2026_2.gs",
    "DIAGNOSTICO_2026_2.gs",
    "status.html",
    "pagina_encerramento.html",
    "README.md",
    "CONTRATO_OPERACIONAL_2026_2.md",
    "CHECKLIST_PUBLICACAO_2026_2.md",
    ".gitignore",
    ".gitattributes",
    ".editorconfig",
}

LEGACY_FILES = {
    "pagina_avaliacao.html",
}

FORBIDDEN_GLOBAL_PATTERNS = [
    (r"\bABA_EVENTOS\b", "Referência à constante antiga ABA_EVENTOS"),
    (r"\blogEvent\b", "Referência ao fluxo antigo logEvent"),
]

EXCLUDED_DIRS = {
    ".git",
    ".Rproj.user",
    ".cache",
    "tmp",
    "temp",
    "__pycache__",
    "node_modules",
    "repo_update_background_readonly_2026_2",
    "repo_update_config_linhas_2026_2",
    "repo_update_correcao_final_2026_2",
    "repo_update_governanca_2026_2",
    "repo_update_gitignore_2026_2",
    "repo_update_no_eventos",
    "repo_update_pagina_encerramento_drive",
    "repo_update_status_operacional_2026_2",
    "repo_update_versionamento_2026_2",
    "repo_update_auditoria_local_2026_2",
    "repo_update_auditoria_python_2026_2",
    "repo_update_auditoria_python_v2_2026_2",
}

TEXT_SUFFIXES = {
    ".html",
    ".gs",
    ".md",
    ".ps1",
    ".py",
    ".js",
    ".css",
    ".json",
    ".txt",
    ".yml",
    ".yaml",
}

TEXT_FILENAMES = {
    ".gitignore",
    ".gitattributes",
    ".editorconfig",
}


class Audit:
    def __init__(self, strict: bool = False) -> None:
        self.strict = strict
        self.failures: list[str] = []
        self.warnings: list[str] = []

    def ok(self, message: str) -> None:
        print(f"[OK] {message}")

    def warn(self, message: str) -> None:
        print(f"[AVISO] {message}")
        self.warnings.append(message)
        if self.strict:
            self.failures.append(f"AVISO tratado como falha: {message}")

    def fail(self, message: str) -> None:
        print(f"[FALHA] {message}")
        self.failures.append(message)

    def section(self, title: str) -> None:
        print()
        print(title)
        print("-" * len(title))


def repo_root() -> Path:
    current = Path(__file__).resolve()
    if current.parent.name.lower() == "scripts":
        return current.parent.parent
    return current.parent


def read_text(path: Path) -> str:
    if not path.exists():
        return ""
    try:
        return path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return path.read_text(encoding="utf-8", errors="replace")


def rel(path: Path, root: Path) -> str:
    try:
        return str(path.relative_to(root)).replace("\\", "/")
    except ValueError:
        return str(path)


def repository_text_files(root: Path) -> Iterable[Path]:
    script_path = Path(__file__).resolve()

    for path in root.rglob("*"):
        if not path.is_file():
            continue

        relative_parts = set(path.relative_to(root).parts)
        if relative_parts & EXCLUDED_DIRS:
            continue

        if path.resolve() == script_path:
            continue

        if path.suffix.lower() in TEXT_SUFFIXES or path.name in TEXT_FILENAMES:
            yield path


def extract_first(content: str, pattern: str) -> str | None:
    match = re.search(pattern, content, flags=re.MULTILINE)
    return match.group(1) if match else None


def balanced_block(content: str, open_brace: int, start: int) -> str:
    if open_brace < 0:
        return ""

    depth = 0
    quote = ""
    escaped = False
    line_comment = False
    block_comment = False

    for index in range(open_brace, len(content)):
        char = content[index]
        next_char = content[index + 1] if index + 1 < len(content) else ""

        if line_comment:
            if char == "\n":
                line_comment = False
            continue

        if block_comment:
            if char == "*" and next_char == "/":
                block_comment = False
            continue

        if quote:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == quote:
                quote = ""
            continue

        if char == "/" and next_char == "/":
            line_comment = True
            continue
        if char == "/" and next_char == "*":
            block_comment = True
            continue
        if char in {"'", '"', "`"}:
            quote = char
            continue

        if char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return content[start : index + 1]

    return content[start:]


def function_block(content: str, function_name: str) -> str:
    pattern = rf"function\s+{re.escape(function_name)}\s*\([^)]*\)\s*\{{"
    match = re.search(pattern, content)
    if not match:
        return ""

    open_brace = content.find("{", match.end() - 1)
    return balanced_block(content, open_brace, match.start())


def assigned_function_block(content: str, function_name: str) -> str:
    pattern = (
        rf"(?:window\.)?{re.escape(function_name)}\s*=\s*"
        rf"(?:async\s*)?(?:function\s*)?\([^)]*\)\s*=>?\s*\{{"
    )
    match = re.search(pattern, content)
    if not match:
        pattern = (
            rf"(?:window\.)?{re.escape(function_name)}\s*=\s*"
            rf"(?:async\s*)?\([^)]*\)\s*=>\s*\{{"
        )
        match = re.search(pattern, content)
    if not match:
        return ""

    open_brace = content.find("{", match.end() - 1)
    return balanced_block(content, open_brace, match.start())


def assert_file_exists(audit: Audit, root: Path, file_path: str) -> None:
    path = root / file_path
    if path.is_file():
        audit.ok(f"Arquivo obrigatório encontrado: {file_path}")
    else:
        audit.fail(f"Arquivo obrigatório ausente: {file_path}")


def assert_contains(
    audit: Audit,
    root: Path,
    file_path: str,
    pattern: str,
    description: str,
    flags: int = re.MULTILINE,
) -> None:
    content = read_text(root / file_path)
    if re.search(pattern, content, flags=flags):
        audit.ok(description)
    else:
        audit.fail(f"{description} não encontrado em {file_path}")


def audit_required_files(audit: Audit, root: Path) -> None:
    audit.section("1. Arquivos obrigatórios")
    for file_path in REQUIRED_FILES:
        assert_file_exists(audit, root, file_path)


def audit_forbidden_terms(audit: Audit, root: Path) -> None:
    audit.section("2. Termos proibidos e resíduos operacionais")

    found_failure = False

    for path in repository_text_files(root):
        relative = rel(path, root)
        if relative in LEGACY_FILES:
            continue

        content = read_text(path)
        for pattern, description in FORBIDDEN_GLOBAL_PATTERNS:
            if re.search(pattern, content):
                audit.fail(f"{description} encontrado em {relative}")
                found_failure = True

    for path in repository_text_files(root):
        relative = rel(path, root)
        if relative in LEGACY_FILES:
            continue

        content = read_text(path)
        for line_no, line in enumerate(content.splitlines(), start=1):
            if "COLE_AQUI" not in line:
                continue
            allowed_guard = "includes('COLE_AQUI')" in line or 'includes("COLE_AQUI")' in line
            if allowed_guard:
                audit.ok(f"COLE_AQUI aparece apenas como guarda defensiva em {relative}:{line_no}")
            else:
                audit.fail(f"Placeholder COLE_AQUI não substituído em {relative}:{line_no}")
                found_failure = True

    old_local_background = "fotos/churrasco-2025-07.jpg"
    for path in repository_text_files(root):
        relative = rel(path, root)
        content = read_text(path)
        if old_local_background not in content:
            continue

        if relative in LEGACY_FILES:
            audit.ok(f"Dependência local antiga restrita ao legado reconhecido: {relative}")
        elif relative in ACTIVE_OPERATIONAL_FILES:
            audit.fail(f"Dependência local antiga da imagem encontrada em arquivo operacional: {relative}")
            found_failure = True
        else:
            audit.fail(f"Dependência local antiga da imagem encontrada em arquivo não classificado: {relative}")
            found_failure = True

    if not found_failure:
        audit.ok("Nenhum termo proibido operacional encontrado.")


def audit_versions(audit: Audit, root: Path) -> None:
    audit.section("3. Consistência de rodada e versão")

    app = read_text(root / "APPS_SCRIPT_2026_2.gs")
    index = read_text(root / "index.html")
    status = read_text(root / "status.html")
    encerramento = read_text(root / "pagina_encerramento.html")

    round_value = extract_first(app, r"""RODADA:\s*['"]([^'"]+)['"]""")
    if round_value == EXPECTED_ROUND:
        audit.ok(f"Rodada correta no backend: {round_value}")
    else:
        audit.fail(f"Rodada divergente no backend: encontrado '{round_value}', esperado '{EXPECTED_ROUND}'")

    versions = {
        "APPS_SCRIPT_2026_2.gs": extract_first(app, r"""VERSAO_OPERACIONAL:\s*['"]([^'"]+)['"]"""),
        "index.html": extract_first(index, r"""EXPECTED_BACKEND_VERSION\s*=\s*['"]([^'"]+)['"]"""),
        "status.html": extract_first(status, r"""EXPECTED_BACKEND_VERSION\s*=\s*['"]([^'"]+)['"]"""),
        "pagina_encerramento.html": extract_first(encerramento, r"""EXPECTED_BACKEND_VERSION\s*=\s*['"]([^'"]+)['"]"""),
    }

    for file_path, version in versions.items():
        if not version:
            audit.fail(f"Versão operacional não encontrada em {file_path}")
        elif version != EXPECTED_VERSION:
            audit.fail(f"Versão divergente em {file_path}: encontrado '{version}', esperado '{EXPECTED_VERSION}'")
        else:
            audit.ok(f"Versão correta em {file_path}: {version}")

    assert_contains(
        audit,
        root,
        "APPS_SCRIPT_2026_2.gs",
        r"if\s*\(\s*p\.ping\s*!==\s*undefined\s*\)\s*return\s+json_\(\s*versaoOperacional2026_2\(\)\s*\)",
        "Endpoint ping usa versaoOperacional2026_2()",
    )

    for file_path in [
        "README.md",
        "CONTRATO_OPERACIONAL_2026_2.md",
        "CHECKLIST_PUBLICACAO_2026_2.md",
    ]:
        content = read_text(root / file_path)
        if EXPECTED_VERSION in content:
            audit.ok(f"{file_path} contém a versão operacional esperada.")
        else:
            audit.fail(f"{file_path} não contém a versão operacional esperada.")


def audit_backgrounds(audit: Audit, root: Path) -> None:
    audit.section("4. Backgrounds e permissões do Drive")

    app = read_text(root / "APPS_SCRIPT_2026_2.gs")
    index = read_text(root / "index.html")
    status = read_text(root / "status.html")
    diagnostic = read_text(root / "DIAGNOSTICO_2026_2.gs")
    encerramento = read_text(root / "pagina_encerramento.html")

    assert_contains(
        audit,
        root,
        "APPS_SCRIPT_2026_2.gs",
        r"backgroundUrl:\s*getDriveImageUrlByFileName_\(\s*backgroundFileName\s*,\s*backgroundSize\s*\)",
        "Endpoint background usa getDriveImageUrlByFileName_() com nome exato",
    )

    for function_name in [
        "doGet",
        "getDrivePhotoMap_",
        "getDriveImageUrlByFileName_",
        "getDriveImageUrlByBaseName_",
    ]:
        block = function_block(app, function_name)
        if not block:
            audit.fail(f"Função de leitura {function_name}() não encontrada.")
        elif "setSharing" in block:
            audit.fail(f"{function_name}() contém setSharing(); leitura pública não é somente leitura.")
        else:
            audit.ok(f"{function_name}() não altera permissões do Drive.")

    total_sharing = app.count("setSharing")
    expected_total = len(ADMIN_SHARING_FUNCTIONS)

    for function_name, file_name in ADMIN_SHARING_FUNCTIONS.items():
        block = function_block(app, function_name)
        if not block:
            audit.fail(f"Rotina administrativa {function_name}() não encontrada.")
            continue

        if block.count("setSharing") != 1:
            audit.fail(f"{function_name}() deve conter exatamente uma chamada setSharing().")
        elif file_name not in block:
            audit.fail(f"{function_name}() não referencia o arquivo esperado {file_name}.")
        else:
            audit.ok(f"{function_name}() prepara exclusivamente o recurso {file_name}.")

    if total_sharing == expected_total:
        audit.ok(f"setSharing() aparece exatamente {expected_total} vezes, restrito às rotinas administrativas.")
    else:
        audit.fail(f"setSharing() aparece {total_sharing} vezes; esperado: {expected_total}.")

    consumers = {
        "index.html": index,
        "status.html": status,
        "DIAGNOSTICO_2026_2.gs": diagnostic,
        "pagina_encerramento.html": encerramento,
    }

    for file_name, expected_size in BACKGROUND_ASSETS.items():
        for consumer_name, content in consumers.items():
            if file_name in content:
                audit.ok(f"{consumer_name} referencia {file_name}.")
            else:
                audit.fail(f"{consumer_name} não referencia {file_name}.")

        size_pattern = rf"""file:\s*['"]{re.escape(file_name)}['"][\s\S]{{0,160}}size:\s*['"]{re.escape(expected_size)}['"]"""
        if re.search(size_pattern, status):
            audit.ok(f"status.html testa {file_name} com o tamanho operacional {expected_size}.")
        else:
            audit.fail(f"status.html não associa {file_name} ao tamanho {expected_size}.")

    assert_contains(
        audit,
        root,
        "index.html",
        r"""PAGE_BACKGROUND_MOBILE_FILE\s*=\s*['"]""" + re.escape(MOBILE_BACKGROUND_FILE) + r"""['"]""",
        "index.html define background mobile portrait",
    )
    assert_contains(
        audit,
        root,
        "index.html",
        r"const\s+primary\s*=\s*mobile\s*\?\s*PAGE_BACKGROUND_MOBILE_FILE\s*:\s*PAGE_BACKGROUND_FILE",
        "index.html seleciona o background global conforme o viewport",
    )


def audit_status_page(audit: Audit, root: Path) -> None:
    audit.section("5. Status público")

    status = read_text(root / "status.html")

    required_public_checks = [
        (r"""apiGet\(\s*['"]ping=1['"]\s*\)""", "ping"),
        (r"""apiGet\(\s*['"]athletes=1['"]\s*\)""", "atletas"),
        (r"""['"]background=['"]\s*\+\s*encodeURIComponent\(asset\.file\)""", "background dinâmico"),
        (r"""['"]&size=['"]\s*\+\s*encodeURIComponent\(asset\.size\)""", "tamanho de background"),
    ]

    for pattern, label in required_public_checks:
        if re.search(pattern, status):
            audit.ok(f"status.html executa verificação pública de {label}.")
        else:
            audit.fail(f"status.html não executa verificação pública de {label}.")

    sensitive_patterns = [
        r"\bapiPost\s*\(",
        r"""action\s*:\s*['"](?:auth|saveDraft|clearDraft|submitVotes|getDraft|getDefaults|checkFinalized)['"]""",
        r"\bsessionToken\b",
        r"\bcreateIfMissing\b",
    ]

    sensitive_found = [pattern for pattern in sensitive_patterns if re.search(pattern, status)]
    if sensitive_found:
        audit.fail("status.html contém referência a endpoint autenticado ou de escrita.")
    else:
        audit.ok("status.html permanece restrito a endpoints públicos de leitura.")

    if "loadImage(result.backgroundUrl" in status and "loadImage(athleteWithPhoto.fotoUrl" in status:
        audit.ok("status.html valida o carregamento real de backgrounds e foto de atleta.")
    else:
        audit.fail("status.html não valida o carregamento real das imagens retornadas.")


def audit_diagnostic(audit: Audit, root: Path) -> None:
    audit.section("6. Diagnóstico administrativo somente leitura")

    app = read_text(root / "APPS_SCRIPT_2026_2.gs")
    diagnostic = read_text(root / "DIAGNOSTICO_2026_2.gs")

    wrapper = function_block(app, "diagnostico2026_2")
    if not wrapper:
        audit.fail("Wrapper diagnostico2026_2() não encontrado no backend.")
    elif (
        "return diagnosticoSomenteLeitura2026_2();" in wrapper
        and "ensureOperationalStructure_" not in wrapper
        and "ensureOperationalSheet_" not in wrapper
    ):
        audit.ok("diagnostico2026_2() redireciona exclusivamente ao diagnóstico seguro.")
    else:
        audit.fail("diagnostico2026_2() não está restrito ao diagnóstico somente leitura.")

    diagnostic_block = function_block(diagnostic, "diagnosticoSomenteLeitura2026_2")
    if not diagnostic_block:
        audit.fail("diagnosticoSomenteLeitura2026_2() não encontrado.")
        return

    forbidden_mutations = [
        r"\bensureOperationalStructure_\s*\(",
        r"\bensureOperationalSheet_\s*\(",
        r"\.setValue\s*\(",
        r"\.setValues\s*\(",
        r"\.appendRow\s*\(",
        r"\.insertSheet\s*\(",
        r"\.deleteRow\s*\(",
        r"\.clear(?:Contents)?\s*\(",
        r"\.setSharing\s*\(",
    ]

    found = [pattern for pattern in forbidden_mutations if re.search(pattern, diagnostic)]
    if found:
        audit.fail("DIAGNOSTICO_2026_2.gs contém operação potencialmente mutante: " + ", ".join(found))
    else:
        audit.ok("DIAGNOSTICO_2026_2.gs não contém operações de escrita conhecidas.")

    if "readOnly: true" in diagnostic_block:
        audit.ok("Diagnóstico declara explicitamente readOnly: true.")
    else:
        audit.fail("Diagnóstico não declara readOnly: true.")

    for required_reference in [
        "ABA_SUBMISSOES",
        PANEL_BACKGROUND_FILE,
        PAGE_BACKGROUND_FILE,
        MOBILE_BACKGROUND_FILE,
    ]:
        if required_reference in diagnostic:
            audit.ok(f"Diagnóstico cobre {required_reference}.")
        else:
            audit.fail(f"Diagnóstico não cobre {required_reference}.")


def audit_submission_contract(audit: Audit, root: Path) -> None:
    audit.section("7. Submissão, confirmação e idempotência")

    app = read_text(root / "APPS_SCRIPT_2026_2.gs")
    index = read_text(root / "index.html")

    checks = [
        (app, r"""ABA_SUBMISSOES:\s*['"]Submissoes['"]""", "Backend define a aba Submissoes."),
        (app, r"p\.requestStatus\s*!==\s*undefined", "GET oferece consulta de requestStatus."),
        (app, r"storeRequestResult_\(\s*requestId\s*,\s*result\s*\)", "POST armazena o resultado pelo requestId."),
        (app, r"""data\.submissionId\s*\|\|\s*['"][\'"]""", "POST encaminha submissionId ao fluxo final."),
        (app, r"function\s+submitVotes_\([^)]*submissionIdRaw", "submitVotes_() recebe identificador idempotente."),
        (app, r"findSubmissionRow_\(\s*sheetSubmissoes\s*,\s*submissionId\s*\)", "Backend consulta submissão existente."),
        (app, r"idempotent:\s*true", "Backend retorna sucesso idempotente para submissão já finalizada."),
        (app, r"rollbackSubmissionWrites_\(\s*sheetRespostas\s*,\s*sheetControle\s*,\s*submissionId\s*\)", "Backend remove escritas parciais pela submissionId."),
        (app, r"deleteDraftRow_\(\s*ss\s*,\s*avaliadorKey\s*\)", "Backend remove o rascunho após a escrita final."),
        (app, r"""['"]submission_id['"]""", "Cabeçalhos operacionais registram submission_id."),
        (index, r"waitForRequestResult\(\s*requestId", "Frontend aguarda confirmação do requestId."),
        (index, r"if\s*\(\s*!activeSubmissionId\s*\)\s*activeSubmissionId\s*=\s*generateRequestId\(\)", "Frontend conserva uma submissionId ativa durante a tentativa."),
        (index, r"submissionId:\s*activeSubmissionId", "Frontend envia a submissionId ao backend."),
    ]

    for content, pattern, description in checks:
        if re.search(pattern, content):
            audit.ok(description)
        else:
            audit.fail(description)

    submit_block = assigned_function_block(index, "executeSubmit")
    if not submit_block:
        audit.fail("Fluxo executeSubmit não encontrado no frontend.")
        return

    await_position = submit_block.find("await apiPost")
    final_position = submit_block.find("document.getElementById('step3').classList.remove('hidden')")
    if 0 <= await_position < final_position:
        audit.ok("Tela final é exibida somente após a confirmação do backend.")
    else:
        audit.fail("Tela final pode ser exibida antes da confirmação do backend.")


def audit_draft_contract(audit: Audit, root: Path) -> None:
    audit.section("8. Persistência e recuperação do rascunho")

    index = read_text(root / "index.html")

    retry_match = re.search(r"DRAFT_RETRY_DELAYS_MS\s*=\s*\[([^\]]+)\]", index)
    if not retry_match:
        audit.fail("Sequência DRAFT_RETRY_DELAYS_MS não encontrada.")
    else:
        delays = [int(value) for value in re.findall(r"\d+", retry_match.group(1))]
        expected = [5000, 15000, 45000, 120000]
        if delays == expected:
            audit.ok(f"Backoff do rascunho correto: {delays}.")
        else:
            audit.fail(f"Backoff do rascunho divergente: {delays}; esperado: {expected}.")

    required_patterns = [
        (r"retryIndex\s*>=\s*DRAFT_RETRY_DELAYS_MS\.length", "Autosave é pausado após esgotar as tentativas."),
        (r"draftRetryTimer\s*=\s*setTimeout\([\s\S]{0,220}delayMs\s*\)", "Nova tentativa usa o atraso progressivo calculado."),
        (r"""pauseDraftAutoSave\(['"]💾 Sessão inválida ou expirada""", "Sessão inválida interrompe o salvamento automático."),
        (r"""resetDraftRetryState\(\);[\s\S]{0,260}const\s+btn\s*=\s*document\.getElementById\(['"]saveDraftBtn['"]\)""", "Salvamento manual reinicia o estado de recuperação."),
        (r"verifyDraftSaved\(\s*expectedHash\s*\)", "Rascunho salvo é verificado por leitura posterior."),
        (r"clearRemoteDraftWithVerification\(\s*name\s*,\s*6\s*\)", "Início sem rascunho confirma a remoção remota."),
    ]

    for pattern, description in required_patterns:
        if re.search(pattern, index):
            audit.ok(description)
        else:
            audit.fail(description)

    retry_block = function_block(index, "scheduleDraftRetry")
    if not retry_block:
        audit.fail("Função scheduleDraftRetry() não encontrada.")
    elif re.search(r"setTimeout\([\s\S]*?,\s*0\s*\)", retry_block):
        audit.fail("scheduleDraftRetry() contém reagendamento automático de 0 ms.")
    else:
        audit.ok("scheduleDraftRetry() não usa reagendamento imediato de 0 ms.")


def css_selector_blocks(content: str, selector_fragment: str) -> list[tuple[str, str]]:
    blocks: list[tuple[str, str]] = []
    for match in re.finditer(r"([^{}]+)\{([^{}]*)\}", content, flags=re.DOTALL):
        selector = match.group(1).strip()
        body = match.group(2)
        if selector_fragment in selector:
            blocks.append((selector, body))
    return blocks


def audit_filter_contract(audit: Audit, root: Path) -> None:
    audit.section("9. Posição do filtro na votação")

    index = read_text(root / "index.html")

    list_position = index.find('id="listWrapper"')
    filter_position = index.find('id="filterWrapper"')
    players_position = index.find('id="playersSection"')
    goalkeepers_position = index.find('id="goalkeepersSection"')

    if (
        min(list_position, filter_position, players_position, goalkeepers_position) >= 0
        and list_position < filter_position < players_position < goalkeepers_position
    ):
        audit.ok("Filtro está no fluxo normal, dentro de listWrapper e antes das seções.")
    else:
        audit.fail("Ordem estrutural esperada não encontrada: listWrapper -> filterWrapper -> playersSection -> goalkeepersSection.")

    opening_tag = re.search(r"<div\s+id=['\"]filterWrapper['\"][^>]*>", index)
    if opening_tag and not re.search(r"\b(?:fixed|sticky)\b", opening_tag.group(0)):
        audit.ok("filterWrapper não recebe classe utilitária fixed/sticky.")
    else:
        audit.fail("filterWrapper recebe classe fixed/sticky ou não foi encontrado.")

    filter_blocks = css_selector_blocks(index, "#filterWrapper")
    if not filter_blocks:
        audit.fail("Nenhuma regra CSS para #filterWrapper foi encontrada.")
    else:
        bad_blocks = [
            selector
            for selector, body in filter_blocks
            if re.search(r"position\s*:\s*(?:fixed|sticky)\b", body)
        ]
        if bad_blocks:
            audit.fail("#filterWrapper usa position fixed/sticky nas regras: " + ", ".join(bad_blocks))
        else:
            audit.ok("#filterWrapper não usa position fixed ou sticky.")


def strip_js_comments_and_strings(content: str) -> str:
    result: list[str] = []
    quote = ""
    escaped = False
    line_comment = False
    block_comment = False

    index = 0
    while index < len(content):
        char = content[index]
        next_char = content[index + 1] if index + 1 < len(content) else ""

        if line_comment:
            if char == "\n":
                line_comment = False
                result.append("\n")
            else:
                result.append(" ")
            index += 1
            continue

        if block_comment:
            if char == "*" and next_char == "/":
                result.extend([" ", " "])
                block_comment = False
                index += 2
            else:
                result.append("\n" if char == "\n" else " ")
                index += 1
            continue

        if quote:
            if escaped:
                escaped = False
                result.append(" ")
            elif char == "\\":
                escaped = True
                result.append(" ")
            elif char == quote:
                quote = ""
                result.append(" ")
            else:
                result.append("\n" if char == "\n" else " ")
            index += 1
            continue

        if char == "/" and next_char == "/":
            result.extend([" ", " "])
            line_comment = True
            index += 2
            continue
        if char == "/" and next_char == "*":
            result.extend([" ", " "])
            block_comment = True
            index += 2
            continue
        if char in {"'", '"', "`"}:
            quote = char
            result.append(" ")
            index += 1
            continue

        result.append(char)
        index += 1

    return "".join(result)


def delimiters_balanced(content: str) -> tuple[bool, str]:
    cleaned = strip_js_comments_and_strings(content)
    stack: list[tuple[str, int]] = []
    pairs = {")": "(", "]": "[", "}": "{"}

    for index, char in enumerate(cleaned):
        if char in "([{":
            stack.append((char, index))
        elif char in ")]}:":
            if char == ":":
                continue
            if not stack or stack[-1][0] != pairs[char]:
                return False, f"delimitador inesperado '{char}' na posição {index}"
            stack.pop()

    if stack:
        char, index = stack[-1]
        return False, f"delimitador '{char}' sem fechamento na posição {index}"

    return True, ""


def inline_scripts(html: str) -> list[str]:
    return [
        match.group(1)
        for match in re.finditer(
            r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>",
            html,
            flags=re.IGNORECASE,
        )
    ]


def run_node_check(source: str, suffix: str = ".js") -> tuple[bool, str]:
    node = shutil.which("node")
    if not node:
        return True, "Node.js não disponível; validação estrutural interna aplicada."

    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", suffix=suffix, delete=False) as handle:
        handle.write(source)
        temp_path = Path(handle.name)

    try:
        result = subprocess.run(
            [node, "--check", str(temp_path)],
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
        detail = (result.stderr or result.stdout or "").strip()
        return result.returncode == 0, detail
    except (OSError, subprocess.TimeoutExpired) as error:
        return False, str(error)
    finally:
        temp_path.unlink(missing_ok=True)


def audit_syntax(audit: Audit, root: Path) -> None:
    audit.section("10. Sintaxe e integridade estrutural")

    conflict_pattern = re.compile(r"^(?:<<<<<<<|=======|>>>>>>>)", re.MULTILINE)
    for path in repository_text_files(root):
        relative = rel(path, root)
        if conflict_pattern.search(read_text(path)):
            audit.fail(f"Marcador de conflito Git encontrado em {relative}.")

    sources: list[tuple[str, str]] = [
        ("APPS_SCRIPT_2026_2.gs", read_text(root / "APPS_SCRIPT_2026_2.gs")),
        ("DIAGNOSTICO_2026_2.gs", read_text(root / "DIAGNOSTICO_2026_2.gs")),
    ]

    for html_name in ["index.html", "status.html", "pagina_encerramento.html"]:
        scripts = inline_scripts(read_text(root / html_name))
        if not scripts:
            audit.fail(f"Nenhum JavaScript inline encontrado em {html_name}.")
            continue
        for index, source in enumerate(scripts, start=1):
            sources.append((f"{html_name}#script-{index}", source))

    node_available = shutil.which("node") is not None
    if node_available:
        audit.ok("Node.js disponível para validação sintática adicional.")
    else:
        audit.ok("Node.js ausente; será usada a validação estrutural interna.")

    for name, source in sources:
        balanced, detail = delimiters_balanced(source)
        if balanced:
            audit.ok(f"Delimitadores balanceados em {name}.")
        else:
            audit.fail(f"Falha estrutural em {name}: {detail}")
            continue

        if node_available:
            valid, node_detail = run_node_check(source)
            if valid:
                audit.ok(f"Node.js aprovou a sintaxe de {name}.")
            else:
                audit.fail(f"Node.js reprovou {name}: {node_detail}")


def audit_git_hygiene(audit: Audit, root: Path) -> None:
    audit.section("11. Higiene Git")

    assert_contains(audit, root, ".gitattributes", r"\*\.html text eol=lf", ".gitattributes padroniza HTML com LF")
    assert_contains(audit, root, ".gitattributes", r"\*\.gs text eol=lf", ".gitattributes padroniza Apps Script com LF")
    assert_contains(audit, root, ".gitattributes", r"\*\.zip binary", ".gitattributes marca ZIP como binário")
    assert_contains(audit, root, ".editorconfig", r"end_of_line\s*=\s*lf", ".editorconfig define LF")
    assert_contains(audit, root, ".gitignore", r"\*\.zip", ".gitignore ignora ZIPs locais")
    assert_contains(audit, root, ".gitignore", r"\*credenciais\*", ".gitignore ignora arquivos com credenciais no nome")
    assert_contains(audit, root, ".gitignore", r"\.Rproj\.user", ".gitignore preserva regra de RStudio")


def main() -> int:
    parser = argparse.ArgumentParser(description="Auditoria local do repositório Avaliação de Atletas 2026.2.")
    parser.add_argument("--strict", action="store_true", help="trata avisos como falhas")
    args = parser.parse_args()

    root = repo_root()
    audit = Audit(strict=args.strict)

    print()
    print("Auditoria local — Avaliação de Atletas 2026.2")
    print(f"Raiz do repositório: {root}")
    print(f"Modo estrito: {'sim' if args.strict else 'não'}")

    audit_required_files(audit, root)
    audit_forbidden_terms(audit, root)
    audit_versions(audit, root)
    audit_backgrounds(audit, root)
    audit_status_page(audit, root)
    audit_diagnostic(audit, root)
    audit_submission_contract(audit, root)
    audit_draft_contract(audit, root)
    audit_filter_contract(audit, root)
    audit_syntax(audit, root)
    audit_git_hygiene(audit, root)

    audit.section("Resultado da auditoria")

    if audit.warnings:
        print("\nAvisos:")
        for warning in audit.warnings:
            print(f"- {warning}")

    if audit.failures:
        print(f"\nFalhas encontradas: {len(audit.failures)}")
        for failure in audit.failures:
            print(f"- {failure}")
        return 1

    print("Auditoria aprovada. Nenhuma falha encontrada.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
