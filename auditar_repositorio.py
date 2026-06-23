#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Auditoria local — Avaliação de Atletas 2026.2.

Uso:
    python auditar_repositorio.py
    python auditar_repositorio.py --strict

Retorno:
    0 = contrato operacional aprovado
    1 = uma ou mais falhas encontradas

A auditoria é somente leitura. `pagina_avaliacao.html` é legado e não integra
as rotas operacionais validadas.
"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

EXPECTED_ROUND = "2026_2"
EXPECTED_VERSION = "2026_2-2026-06-19-versionamento"

PANEL_FILE = "churrasco-2025-07.jpg"
DESKTOP_FILE = "background-avaliacao-atletas-2026-2.png"
MOBILE_FILE = "background-avaliacao-atletas-2026-2-mobile-portrait.png"

REQUIRED_FILES = (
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
)

ACTIVE_TEXT_FILES = (
    "index.html",
    "APPS_SCRIPT_2026_2.gs",
    "DIAGNOSTICO_2026_2.gs",
    "status.html",
    "pagina_encerramento.html",
    "README.md",
    "CONTRATO_OPERACIONAL_2026_2.md",
    "CHECKLIST_PUBLICACAO_2026_2.md",
)

ADMIN_IMAGE_ROUTINES = {
    "prepararImagemFundo2026_2": PANEL_FILE,
    "prepararBackgroundPagina2026_2": DESKTOP_FILE,
    "prepararBackgroundPaginaMobilePortrait2026_2": MOBILE_FILE,
}

IMAGE_CONSUMERS = (
    "index.html",
    "status.html",
    "pagina_encerramento.html",
    "DIAGNOSTICO_2026_2.gs",
)


class Audit:
    def __init__(self, strict: bool = False) -> None:
        self.strict = strict
        self.failures: list[str] = []
        self.warnings: list[str] = []

    def section(self, title: str) -> None:
        print(f"\n{title}\n{'-' * len(title)}")

    def ok(self, message: str) -> None:
        print(f"[OK] {message}")

    def fail(self, message: str) -> None:
        print(f"[FALHA] {message}")
        self.failures.append(message)

    def warn(self, message: str) -> None:
        print(f"[AVISO] {message}")
        self.warnings.append(message)
        if self.strict:
            self.failures.append(f"AVISO tratado como falha: {message}")


def root_dir() -> Path:
    script = Path(__file__).resolve()
    return script.parent.parent if script.parent.name.lower() == "scripts" else script.parent


def read(root: Path, relative: str) -> str:
    path = root / relative
    if not path.is_file():
        return ""
    return path.read_text(encoding="utf-8", errors="replace")


def check_pattern(
    audit: Audit,
    content: str,
    pattern: str,
    success: str,
    failure: str | None = None,
    flags: int = re.MULTILINE,
) -> bool:
    if re.search(pattern, content, flags=flags):
        audit.ok(success)
        return True
    audit.fail(failure or success)
    return False


def extract(content: str, pattern: str) -> str | None:
    match = re.search(pattern, content, flags=re.MULTILINE)
    return match.group(1) if match else None


def function_block(content: str, function_name: str) -> str:
    match = re.search(
        rf"function\s+{re.escape(function_name)}\s*\([^)]*\)\s*\{{",
        content,
    )
    if not match:
        return ""

    start = match.start()
    brace_start = content.find("{", match.end() - 1)
    depth = 0
    quote = ""
    escaped = False
    line_comment = False
    block_comment = False

    for index in range(brace_start, len(content)):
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


def assigned_function_block(content: str, function_name: str) -> str:
    match = re.search(
        rf"(?:window\.)?{re.escape(function_name)}\s*=\s*async\s*\([^)]*\)\s*=>\s*\{{",
        content,
    )
    if not match:
        return ""

    start = match.start()
    brace_start = content.find("{", match.end() - 1)
    depth = 0
    quote = ""
    escaped = False

    for index in range(brace_start, len(content)):
        char = content[index]
        if quote:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == quote:
                quote = ""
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


def strip_markdown_fenced_blocks(content: str) -> str:
    """Remove logicamente blocos fenced Markdown, preservando quebras de linha."""
    output: list[str] = []
    in_fence = False
    fence_char = ""
    fence_length = 0

    for line in content.splitlines(keepends=True):
        marker = re.match(r"^[ \t]{0,3}(`{3,}|~{3,})", line)
        if marker:
            token = marker.group(1)
            if not in_fence:
                in_fence = True
                fence_char = token[0]
                fence_length = len(token)
            elif token[0] == fence_char and len(token) >= fence_length:
                in_fence = False
                fence_char = ""
                fence_length = 0
            output.append("\n" if line.endswith("\n") else "")
            continue

        output.append("\n" if in_fence and line.endswith("\n") else ("" if in_fence else line))

    return "".join(output)


def audit_files(audit: Audit, root: Path) -> None:
    audit.section("1. Arquivos obrigatórios")
    for relative in REQUIRED_FILES:
        if (root / relative).is_file():
            audit.ok(f"Arquivo encontrado: {relative}")
        else:
            audit.fail(f"Arquivo obrigatório ausente: {relative}")


def audit_residues(audit: Audit, root: Path) -> None:
    audit.section("2. Resíduos proibidos nas rotas ativas")
    found = False
    for relative in ACTIVE_TEXT_FILES:
        content = read(root, relative)
        for pattern, label in (
            (r"\bABA_EVENTOS\b", "ABA_EVENTOS"),
            (r"\blogEvent\b", "logEvent"),
        ):
            if re.search(pattern, content):
                audit.fail(f"Resíduo {label} encontrado em {relative}.")
                found = True

        for number, line in enumerate(content.splitlines(), start=1):
            if "COLE_AQUI" not in line:
                continue
            if "includes('COLE_AQUI')" in line or 'includes("COLE_AQUI")' in line:
                continue
            audit.fail(f"Placeholder COLE_AQUI encontrado em {relative}:{number}.")
            found = True

        if "fotos/churrasco-2025-07.jpg" in content:
            audit.fail(f"Dependência local antiga de imagem encontrada em {relative}.")
            found = True

    if not found:
        audit.ok("Nenhum resíduo proibido encontrado nas rotas ativas.")


def audit_version(audit: Audit, root: Path) -> None:
    audit.section("3. Rodada e versão")
    app = read(root, "APPS_SCRIPT_2026_2.gs")
    pages = {
        "index.html": read(root, "index.html"),
        "status.html": read(root, "status.html"),
        "pagina_encerramento.html": read(root, "pagina_encerramento.html"),
    }

    round_value = extract(app, r"RODADA:\s*['\"]([^'\"]+)['\"]")
    if round_value == EXPECTED_ROUND:
        audit.ok(f"Rodada do backend: {EXPECTED_ROUND}")
    else:
        audit.fail(f"Rodada do backend divergente: {round_value!r}.")

    backend_version = extract(app, r"VERSAO_OPERACIONAL:\s*['\"]([^'\"]+)['\"]")
    if backend_version == EXPECTED_VERSION:
        audit.ok(f"Versão do backend: {EXPECTED_VERSION}")
    else:
        audit.fail(f"Versão do backend divergente: {backend_version!r}.")

    for relative, content in pages.items():
        version = extract(content, r"EXPECTED_BACKEND_VERSION\s*=\s*['\"]([^'\"]+)['\"]")
        if version == EXPECTED_VERSION:
            audit.ok(f"Versão correta em {relative}.")
        else:
            audit.fail(f"Versão divergente ou ausente em {relative}: {version!r}.")

    for relative in (
        "README.md",
        "CONTRATO_OPERACIONAL_2026_2.md",
        "CHECKLIST_PUBLICACAO_2026_2.md",
    ):
        if EXPECTED_VERSION in read(root, relative):
            audit.ok(f"{relative} registra a versão operacional.")
        else:
            audit.fail(f"{relative} não registra a versão operacional.")

    check_pattern(
        audit,
        app,
        r"if\s*\(\s*p\.ping\s*!==\s*undefined\s*\)\s*return\s+json_\(\s*versaoOperacional2026_2\(\)\s*\)",
        "Endpoint ping retorna versaoOperacional2026_2().",
    )


def audit_images(audit: Audit, root: Path) -> None:
    audit.section("4. Imagens e permissões")
    app = read(root, "APPS_SCRIPT_2026_2.gs")

    check_pattern(
        audit,
        app,
        r"backgroundUrl:\s*getDriveImageUrlByFileName_\(\s*backgroundFileName\s*,\s*backgroundSize\s*\)",
        "Endpoint background usa nome exato e tamanho solicitado.",
    )

    for name in (
        "doGet",
        "getDrivePhotoMap_",
        "getDriveImageUrlByFileName_",
        "getDriveImageUrlByBaseName_",
    ):
        block = function_block(app, name)
        if not block:
            audit.fail(f"Função de leitura ausente: {name}().")
        elif "setSharing" in block:
            audit.fail(f"Função de leitura {name}() altera permissão do Drive.")
        else:
            audit.ok(f"{name}() permanece somente leitura quanto a permissões.")

    for name, file_name in ADMIN_IMAGE_ROUTINES.items():
        block = function_block(app, name)
        if not block:
            audit.fail(f"Rotina administrativa ausente: {name}().")
        elif block.count("setSharing") != 1:
            audit.fail(f"{name}() deve conter exatamente um setSharing().")
        elif file_name not in block:
            audit.fail(f"{name}() não prepara {file_name}.")
        else:
            audit.ok(f"{name}() prepara somente {file_name}.")

    if app.count("setSharing") == len(ADMIN_IMAGE_ROUTINES):
        audit.ok("setSharing() está restrito às três rotinas administrativas.")
    else:
        audit.fail(
            f"Quantidade de setSharing() divergente: {app.count('setSharing')}; esperado: 3."
        )

    for relative in IMAGE_CONSUMERS:
        content = read(root, relative)
        for file_name in (PANEL_FILE, DESKTOP_FILE, MOBILE_FILE):
            if file_name in content:
                audit.ok(f"{relative} referencia {file_name}.")
            else:
                audit.fail(f"{relative} não referencia {file_name}.")

    index = read(root, "index.html")
    check_pattern(
        audit,
        index,
        r"PAGE_BACKGROUND_MOBILE_FILE\s*=\s*['\"]" + re.escape(MOBILE_FILE) + r"['\"]",
        "Frontend define o background mobile portrait.",
    )
    check_pattern(
        audit,
        index,
        r"const\s+primary\s*=\s*mobile\s*\?\s*PAGE_BACKGROUND_MOBILE_FILE\s*:\s*PAGE_BACKGROUND_FILE",
        "Frontend seleciona background global conforme o viewport.",
    )


def audit_status(audit: Audit, root: Path) -> None:
    audit.section("5. Status público")
    status = read(root, "status.html")

    for pattern, label in (
        (r"apiGet\(\s*['\"]ping=1['\"]\s*\)", "ping"),
        (r"apiGet\(\s*['\"]athletes=1['\"]\s*\)", "atletas"),
        (r"['\"]background=['\"]\s*\+\s*encodeURIComponent\(asset\.file\)", "background dinâmico"),
        (r"['\"]&size=['\"]\s*\+\s*encodeURIComponent\(asset\.size\)", "tamanho da imagem"),
    ):
        check_pattern(audit, status, pattern, f"status.html verifica {label}.")

    for file_name, size in (
        (PANEL_FILE, "w1600"),
        (DESKTOP_FILE, "w2000"),
        (MOBILE_FILE, "w1600"),
    ):
        pattern = (
            rf"file:\s*['\"]{re.escape(file_name)}['\"]"
            rf"[\s\S]{{0,180}}size:\s*['\"]{size}['\"]"
        )
        check_pattern(
            audit,
            status,
            pattern,
            f"status.html associa {file_name} a {size}.",
        )

    sensitive = re.search(
        r"\bapiPost\s*\(|action\s*:\s*['\"](?:auth|saveDraft|clearDraft|submitVotes|getDraft|getDefaults|checkFinalized)['\"]|\bsessionToken\b",
        status,
    )
    if sensitive:
        audit.fail("status.html referencia endpoint autenticado ou de escrita.")
    else:
        audit.ok("status.html usa apenas endpoints públicos de leitura.")

    if "loadImage(result.backgroundUrl" in status and "loadImage(athleteWithPhoto.fotoUrl" in status:
        audit.ok("status.html testa o carregamento real das imagens.")
    else:
        audit.fail("status.html não testa o carregamento real das imagens.")


def audit_diagnostic(audit: Audit, root: Path) -> None:
    audit.section("6. Diagnóstico somente leitura")
    app = read(root, "APPS_SCRIPT_2026_2.gs")
    diagnostic = read(root, "DIAGNOSTICO_2026_2.gs")

    wrapper = function_block(app, "diagnostico2026_2")
    if not wrapper:
        audit.fail("diagnostico2026_2() ausente.")
    elif "return diagnosticoSomenteLeitura2026_2();" not in wrapper:
        audit.fail("diagnostico2026_2() não redireciona ao diagnóstico seguro.")
    elif "ensureOperationalStructure_" in wrapper or "ensureOperationalSheet_" in wrapper:
        audit.fail("diagnostico2026_2() ainda contém preparação mutante.")
    else:
        audit.ok("diagnostico2026_2() redireciona exclusivamente à rotina segura.")

    block = function_block(diagnostic, "diagnosticoSomenteLeitura2026_2")
    if not block:
        audit.fail("diagnosticoSomenteLeitura2026_2() ausente.")
        return

    mutation_pattern = (
        r"\bensureOperationalStructure_\s*\(|\bensureOperationalSheet_\s*\(|"
        r"\.setValue(?:s)?\s*\(|\.appendRow\s*\(|\.insertSheet\s*\(|"
        r"\.deleteRow\s*\(|\.clear(?:Contents)?\s*\(|\.setSharing\s*\("
    )
    if re.search(mutation_pattern, diagnostic):
        audit.fail("DIAGNOSTICO_2026_2.gs contém operação potencialmente mutante.")
    else:
        audit.ok("DIAGNOSTICO_2026_2.gs não contém operações de escrita conhecidas.")

    for token in ("readOnly: true", "ABA_SUBMISSOES", PANEL_FILE, DESKTOP_FILE, MOBILE_FILE):
        if token in diagnostic:
            audit.ok(f"Diagnóstico cobre {token}.")
        else:
            audit.fail(f"Diagnóstico não cobre {token}.")


def audit_submission(audit: Audit, root: Path) -> None:
    audit.section("7. Confirmação e idempotência da submissão")
    app = read(root, "APPS_SCRIPT_2026_2.gs")
    index = read(root, "index.html")

    checks = (
        (app, r"ABA_SUBMISSOES:\s*['\"]Submissoes['\"]", "Backend define a aba Submissoes."),
        (app, r"p\.requestStatus\s*!==\s*undefined", "GET oferece requestStatus."),
        (app, r"storeRequestResult_\(\s*requestId\s*,\s*result\s*\)", "POST registra resultado por requestId."),
        (app, r"data\.submissionId\s*\|\|\s*(?:''|\"\")", "POST encaminha submissionId."),
        (app, r"function\s+submitVotes_\([^)]*submissionIdRaw", "submitVotes_() recebe submissionId."),
        (app, r"findSubmissionRow_\(\s*sheetSubmissoes\s*,\s*submissionId\s*\)", "Backend consulta submissão existente."),
        (app, r"idempotent:\s*true", "Backend retorna sucesso idempotente."),
        (app, r"rollbackSubmissionWrites_\(\s*sheetRespostas\s*,\s*sheetControle\s*,\s*submissionId\s*\)", "Backend remove escrita parcial."),
        (app, r"deleteDraftRow_\(\s*ss\s*,\s*avaliadorKey\s*\)", "Backend remove rascunho após sucesso."),
        (app, r"['\"]submission_id['\"]", "Cabeçalhos registram submission_id."),
        (index, r"waitForRequestResult\(\s*requestId", "Frontend aguarda confirmação do requestId."),
        (index, r"if\s*\(\s*!activeSubmissionId\s*\)\s*activeSubmissionId\s*=\s*generateRequestId\(\)", "Frontend preserva a submissionId ativa."),
        (index, r"submissionId:\s*activeSubmissionId", "Frontend envia submissionId ao backend."),
    )
    for content, pattern, label in checks:
        check_pattern(audit, content, pattern, label)

    block = assigned_function_block(index, "executeSubmit")
    if not block:
        audit.fail("executeSubmit não encontrado.")
        return

    confirmation = block.find("await apiPost")
    final_screen = block.find("document.getElementById('step3').classList.remove('hidden')")
    if 0 <= confirmation < final_screen:
        audit.ok("Tela final é exibida somente após a confirmação do backend.")
    else:
        audit.fail("Tela final pode ser exibida antes da confirmação do backend.")


def audit_draft(audit: Audit, root: Path) -> None:
    audit.section("8. Rascunho e recuperação")
    index = read(root, "index.html")

    match = re.search(r"DRAFT_RETRY_DELAYS_MS\s*=\s*\[([^\]]+)\]", index)
    delays = [int(value) for value in re.findall(r"\d+", match.group(1))] if match else []
    expected = [5000, 15000, 45000, 120000]
    if delays == expected:
        audit.ok(f"Backoff do rascunho: {delays}.")
    else:
        audit.fail(f"Backoff divergente: {delays}; esperado: {expected}.")

    checks = (
        (r"retryIndex\s*>=\s*DRAFT_RETRY_DELAYS_MS\.length", "Autosave pausa após esgotar tentativas."),
        (r"draftRetryTimer\s*=\s*setTimeout\([\s\S]{0,240}delayMs\s*\)", "Retry usa o atraso progressivo."),
        (r"pauseDraftAutoSave\(['\"]💾 Sessão inválida ou expirada", "Sessão inválida interrompe o autosave."),
        (r"window\.saveDraftManual\s*=\s*async\s*\(\)\s*=>\s*\{[\s\S]{0,260}resetDraftRetryState\(\)", "Salvamento manual reinicia o retry."),
        (r"verifyDraftSaved\(\s*expectedHash\s*\)", "Salvamento é verificado por leitura posterior."),
        (r"clearRemoteDraftWithVerification\(\s*name\s*,\s*6\s*\)", "Novo início confirma a remoção do rascunho anterior."),
    )
    for pattern, label in checks:
        check_pattern(audit, index, pattern, label)

    retry_block = function_block(index, "scheduleDraftRetry")
    if not retry_block:
        audit.fail("scheduleDraftRetry() ausente.")
    elif re.search(r"setTimeout\([\s\S]*?,\s*0\s*\)", retry_block):
        audit.fail("scheduleDraftRetry() usa reagendamento imediato de 0 ms.")
    else:
        audit.ok("scheduleDraftRetry() não usa reagendamento de 0 ms.")


def audit_filter(audit: Audit, root: Path) -> None:
    audit.section("9. Filtro no fluxo normal")
    index = read(root, "index.html")

    positions = [
        index.find('id="listWrapper"'),
        index.find('id="filterWrapper"'),
        index.find('id="playersSection"'),
        index.find('id="goalkeepersSection"'),
    ]
    if min(positions) >= 0 and positions == sorted(positions):
        audit.ok("Ordem estrutural: listWrapper, filtro, jogadores e goleiros.")
    else:
        audit.fail("Filtro não está na ordem estrutural esperada.")

    tag = re.search(r"<div\s+id=['\"]filterWrapper['\"][^>]*>", index)
    if tag and not re.search(r"\b(?:fixed|sticky)\b", tag.group(0)):
        audit.ok("filterWrapper não recebe classe fixed/sticky.")
    else:
        audit.fail("filterWrapper recebe classe fixed/sticky ou está ausente.")

    css_blocks = re.findall(r"([^{}]*#filterWrapper[^{}]*)\{([^{}]*)\}", index, flags=re.DOTALL)
    if not css_blocks:
        audit.fail("Regras CSS de #filterWrapper ausentes.")
    elif any(re.search(r"position\s*:\s*(?:fixed|sticky)\b", body) for _, body in css_blocks):
        audit.fail("#filterWrapper usa position fixed/sticky.")
    else:
        audit.ok("#filterWrapper não usa position fixed/sticky.")


def inline_scripts(html: str) -> list[str]:
    return [
        match.group(1)
        for match in re.finditer(
            r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>",
            html,
            flags=re.IGNORECASE,
        )
    ]


def node_check(source: str) -> tuple[bool, str]:
    node = shutil.which("node")
    if not node:
        return True, ""

    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".js", delete=False) as handle:
        handle.write(source)
        path = Path(handle.name)
    try:
        result = subprocess.run(
            [node, "--check", str(path)],
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
        return result.returncode == 0, (result.stderr or result.stdout).strip()
    except (OSError, subprocess.TimeoutExpired) as error:
        return False, str(error)
    finally:
        path.unlink(missing_ok=True)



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

    manual_export_block = function_block(app, "exportarPlanilhaXlsx2026_2")
    if not manual_export_block:
        audit.fail("exportarPlanilhaXlsx2026_2() ausente.")
    elif (
        "LockService.getScriptLock()" in manual_export_block
        and "lock.waitLock(30000)" in manual_export_block
        and "lock.releaseLock()" in manual_export_block
    ):
        audit.ok("Exportação manual usa trava exclusiva.")
    else:
        audit.fail("Exportação manual não está protegida por trava exclusiva.")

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


def audit_syntax(audit: Audit, root: Path) -> None:
    audit.section("11. Sintaxe e integridade")

    start_marker = re.compile(r"^" + re.escape("<" * 7) + r"(?: .*)?$", re.MULTILINE)
    end_marker = re.compile(r"^" + re.escape(">" * 7) + r"(?: .*)?$", re.MULTILINE)
    for relative in ACTIVE_TEXT_FILES:
        content = read(root, relative)
        inspected = strip_markdown_fenced_blocks(content) if relative.lower().endswith(".md") else content
        if start_marker.search(inspected) or end_marker.search(inspected):
            audit.fail(f"Marcador de conflito Git encontrado em {relative}.")

    node = shutil.which("node")
    if not node:
        audit.ok("Node.js indisponível; validações contratuais permanecem ativas.")
        return

    sources: list[tuple[str, str]] = [
        ("APPS_SCRIPT_2026_2.gs", read(root, "APPS_SCRIPT_2026_2.gs")),
        ("DIAGNOSTICO_2026_2.gs", read(root, "DIAGNOSTICO_2026_2.gs")),
    ]
    for relative in ("index.html", "status.html", "pagina_encerramento.html"):
        scripts = inline_scripts(read(root, relative))
        if not scripts:
            audit.fail(f"JavaScript inline ausente em {relative}.")
        for number, source in enumerate(scripts, start=1):
            sources.append((f"{relative}#script-{number}", source))

    for label, source in sources:
        valid, detail = node_check(source)
        if valid:
            audit.ok(f"Sintaxe JavaScript aprovada: {label}.")
        else:
            audit.fail(f"Sintaxe JavaScript inválida em {label}: {detail}")


def audit_git(audit: Audit, root: Path) -> None:
    audit.section("12. Higiene Git")
    checks = (
        (".gitattributes", r"\*\.html text eol=lf", "HTML padronizado em LF."),
        (".gitattributes", r"\*\.gs text eol=lf", "Apps Script padronizado em LF."),
        (".gitattributes", r"\*\.py text eol=lf", "Python padronizado em LF."),
        (".gitattributes", r"\*\.zip binary", "ZIP marcado como binário."),
        (".editorconfig", r"end_of_line\s*=\s*lf", ".editorconfig define LF."),
        (".gitignore", r"\*\.zip", ".gitignore ignora ZIP local."),
        (".gitignore", r"\*credenciais\*", ".gitignore ignora credenciais."),
        (".gitignore", r"\.Rproj\.user", ".gitignore preserva regra do RStudio."),
    )
    for relative, pattern, label in checks:
        check_pattern(audit, read(root, relative), pattern, label)


def main() -> int:
    parser = argparse.ArgumentParser(description="Auditoria do contrato operacional 2026.2.")
    parser.add_argument("--strict", action="store_true", help="trata avisos como falhas")
    args = parser.parse_args()

    root = root_dir()
    audit = Audit(strict=args.strict)
    print("\nAuditoria local — Avaliação de Atletas 2026.2")
    print(f"Raiz: {root}")
    print(f"Modo estrito: {'sim' if args.strict else 'não'}")

    audit_files(audit, root)
    audit_residues(audit, root)
    audit_version(audit, root)
    audit_images(audit, root)
    audit_status(audit, root)
    audit_diagnostic(audit, root)
    audit_submission(audit, root)
    audit_draft(audit, root)
    audit_filter(audit, root)
    audit_closure(audit, root)
    audit_syntax(audit, root)
    audit_git(audit, root)

    audit.section("Resultado")
    if audit.warnings:
        print("Avisos:")
        for warning in audit.warnings:
            print(f"- {warning}")
    if audit.failures:
        print(f"Falhas encontradas: {len(audit.failures)}")
        for failure in audit.failures:
            print(f"- {failure}")
        return 1

    print("Auditoria aprovada. Nenhuma falha encontrada.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
