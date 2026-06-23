#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Auditoria unificada e somente leitura — Avaliação de Atletas 2026.2.

Uso:
  python auditar_repositorio.py
  python auditar_repositorio.py --strict
  python auditar_repositorio.py pre-encerramento
  python auditar_repositorio.py publico --expected-state aberta
  python auditar_repositorio.py completo --strict --expected-state aberta
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener

ROUND = "2026_2"
VERSION = "2026_2-2026-06-19-versionamento"
STATUS_URL = "https://wevertongomescosta.github.io/avaliacao-atletas/status.html"
PANEL = "churrasco-2025-07.jpg"
DESKTOP = "background-avaliacao-atletas-2026-2.png"
MOBILE = "background-avaliacao-atletas-2026-2-mobile-portrait.png"
BACKGROUNDS = ((PANEL, "w1600"), (DESKTOP, "w2000"), (MOBILE, "w1600"))

DOCS = {"README.md", "CONTRATO_OPERACIONAL_2026_2.md", "CHECKLIST_PUBLICACAO_2026_2.md"}
OLD_PY = {"auditar_pre_encerramento.py", "validar_implantacao_publica_2026_2.py"}
REQUIRED = (
    "index.html", "APPS_SCRIPT_2026_2.gs", "DIAGNOSTICO_2026_2.gs",
    "PRE_ENCERRAMENTO_2026_2.gs", "status.html", "instrucoes.html",
    "pagina_encerramento.html", "pagina_avaliacao.html", *sorted(DOCS),
    "auditar_repositorio.py", ".gitignore", ".gitattributes", ".editorconfig",
)
ACTIVE = (
    "index.html", "APPS_SCRIPT_2026_2.gs", "DIAGNOSTICO_2026_2.gs",
    "PRE_ENCERRAMENTO_2026_2.gs", "status.html", "instrucoes.html",
    "pagina_encerramento.html", *sorted(DOCS),
)
HTML_PAGES = ("index.html", "status.html", "instrucoes.html", "pagina_encerramento.html", "pagina_avaliacao.html")
PUBLIC_FIELDS = {"status", "rodada", "estado", "aberta", "iniciadoEm", "encerradoEm"}
PRIVATE_FIELDS = {"erro", "ultimoRelatorio", "xlsxUrl", "xlsxFileId", "xlsxSubstituido"}
MAGIC = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n", b"GIF87a", b"GIF89a", b"RIFF")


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


def read(root: Path, name: str) -> str:
    path = root / name
    return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else ""


def regex(audit: Audit, text: str, pattern: str, label: str, flags: int = re.M) -> bool:
    if re.search(pattern, text, flags):
        audit.ok(label)
        return True
    audit.fail(label)
    return False


def token(audit: Audit, text: str, value: str, label: str) -> bool:
    if value in text:
        audit.ok(label)
        return True
    audit.fail(label)
    return False


def const(text: str, name: str) -> str:
    match = re.search(rf"\bconst\s+{re.escape(name)}\s*=\s*['\"]([^'\"]+)['\"]", text)
    return match.group(1) if match else ""


def function_block(text: str, name: str) -> str:
    match = re.search(rf"function\s+{re.escape(name)}\s*\([^)]*\)\s*\{{", text)
    if not match:
        return ""
    start, brace = match.start(), text.find("{", match.end() - 1)
    depth, quote, escaped, line_comment, block_comment = 0, "", False, False, False
    for index in range(brace, len(text)):
        char = text[index]
        nxt = text[index + 1] if index + 1 < len(text) else ""
        if line_comment:
            line_comment = char != "\n"
            continue
        if block_comment:
            if char == "*" and nxt == "/":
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
        if char == "/" and nxt == "/":
            line_comment = True
        elif char == "/" and nxt == "*":
            block_comment = True
        elif char in {"'", '"', "`"}:
            quote = char
        elif char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return text[start:index + 1]
    return text[start:]


def assigned_block(text: str, name: str) -> str:
    match = re.search(rf"(?:window\.)?{re.escape(name)}\s*=\s*async\s*\([^)]*\)\s*=>\s*\{{", text)
    if not match:
        return ""
    start, brace = match.start(), text.find("{", match.end() - 1)
    depth, quote, escaped = 0, "", False
    for index in range(brace, len(text)):
        char = text[index]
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
        elif char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return text[start:index + 1]
    return text[start:]


def inline_scripts(html: str) -> list[str]:
    return re.findall(r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>", html, flags=re.I)


def node_check(source: str) -> tuple[bool, str]:
    node = shutil.which("node")
    if not node:
        return True, ""
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as handle:
        handle.write(source)
        path = Path(handle.name)
    try:
        result = subprocess.run([node, "--check", str(path)], capture_output=True, text=True, timeout=20, check=False)
        return result.returncode == 0, (result.stderr or result.stdout).strip()
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, str(exc)
    finally:
        path.unlink(missing_ok=True)


def audit_files(audit: Audit, root: Path) -> None:
    audit.section("1. Arquivos e fonte documental")
    for name in REQUIRED:
        audit.ok(f"Arquivo encontrado: {name}") if (root / name).is_file() else audit.fail(f"Arquivo obrigatório ausente: {name}")
    markdown = {path.name for path in root.glob("*.md") if path.is_file()}
    if markdown == DOCS:
        audit.ok("Somente README, contrato e checklist permanecem como documentos Markdown.")
    else:
        if markdown - DOCS:
            audit.fail(f"Documentos Markdown concorrentes: {sorted(markdown - DOCS)}.")
        if DOCS - markdown:
            audit.fail(f"Documentos normativos ausentes: {sorted(DOCS - markdown)}.")
    for name in sorted(OLD_PY):
        audit.ok(f"Script consolidado: {name}.") if not (root / name).exists() else audit.fail(f"Script Python redundante presente: {name}.")


def audit_residues(audit: Audit, root: Path) -> None:
    audit.section("2. Resíduos proibidos")
    found = False
    for name in ACTIVE:
        text = read(root, name)
        for pattern, label in ((r"\bABA_EVENTOS\b", "ABA_EVENTOS"), (r"\blogEvent\b", "logEvent")):
            if re.search(pattern, text):
                audit.fail(f"Resíduo {label} em {name}.")
                found = True
        for number, line in enumerate(text.splitlines(), 1):
            if "COLE_AQUI" in line and "includes('COLE_AQUI')" not in line and 'includes("COLE_AQUI")' not in line:
                audit.fail(f"Placeholder COLE_AQUI em {name}:{number}.")
                found = True
        if "fotos/churrasco-2025-07.jpg" in text:
            audit.fail(f"Dependência local antiga de imagem em {name}.")
            found = True
        for old in OLD_PY:
            if old in text:
                audit.fail(f"Referência ao script removido {old} em {name}.")
                found = True
    if not found:
        audit.ok("Nenhum resíduo proibido encontrado.")


def audit_version(audit: Audit, root: Path) -> None:
    audit.section("3. Rodada e versão")
    app = read(root, "APPS_SCRIPT_2026_2.gs")
    round_value = re.search(r"RODADA:\s*['\"]([^'\"]+)['\"]", app)
    version_value = re.search(r"VERSAO_OPERACIONAL:\s*['\"]([^'\"]+)['\"]", app)
    audit.ok(f"Rodada do backend: {ROUND}.") if round_value and round_value.group(1) == ROUND else audit.fail("Rodada do backend divergente.")
    audit.ok(f"Versão do backend: {VERSION}.") if version_value and version_value.group(1) == VERSION else audit.fail("Versão do backend divergente.")
    for name in ("index.html", "status.html", "pagina_encerramento.html"):
        value = const(read(root, name), "EXPECTED_BACKEND_VERSION")
        audit.ok(f"Versão correta em {name}.") if value == VERSION else audit.fail(f"Versão divergente ou ausente em {name}: {value!r}.")
    for name in sorted(DOCS):
        token(audit, read(root, name), VERSION, f"{name} registra a versão operacional.")
    regex(audit, app, r"p\.ping\s*!==\s*undefined[\s\S]{0,100}versaoOperacional2026_2\(\)", "Endpoint ping retorna a versão operacional.")


def audit_images(audit: Audit, root: Path) -> None:
    audit.section("4. Imagens, fundos e permissões")
    app = read(root, "APPS_SCRIPT_2026_2.gs")
    regex(audit, app, r"backgroundUrl:\s*getDriveImageUrlByFileName_\(\s*backgroundFileName\s*,\s*backgroundSize\s*\)", "Endpoint background usa nome e tamanho solicitados.")
    for name in ("doGet", "getDrivePhotoMap_", "getDriveImageUrlByFileName_", "getDriveImageUrlByBaseName_"):
        block = function_block(app, name)
        if not block:
            audit.fail(f"Função de leitura ausente: {name}().")
        elif "setSharing" in block:
            audit.fail(f"{name}() altera permissão do Drive.")
        else:
            audit.ok(f"{name}() permanece somente leitura.")
    admin = {
        "prepararImagemFundo2026_2": PANEL,
        "prepararBackgroundPagina2026_2": DESKTOP,
        "prepararBackgroundPaginaMobilePortrait2026_2": MOBILE,
    }
    for name, image in admin.items():
        block = function_block(app, name)
        if block and block.count("setSharing") == 1 and image in block:
            audit.ok(f"{name}() prepara somente {image}.")
        else:
            audit.fail(f"{name}() diverge do contrato de imagem/permissão.")
    audit.ok("setSharing() restrito às rotinas administrativas.") if app.count("setSharing") == 3 else audit.fail("Quantidade de setSharing() divergente.")
    for name in HTML_PAGES:
        text = read(root, name)
        token(audit, text, DESKTOP, f"{name} referencia o fundo desktop.")
        token(audit, text, MOBILE, f"{name} referencia o fundo mobile.")
        if "max-width: 767px" in text or "max-width:767px" in text:
            audit.ok(f"{name} possui seleção responsiva.")
        else:
            audit.fail(f"{name} não possui seleção responsiva.")
    for name in ("index.html", "status.html"):
        text = read(root, name)
        regex(audit, text, r"mobile-page-bg-active::after", f"{name} define camada móvel fixa.")
        regex(audit, text, r"background-size:\s*cover", f"{name} usa cover no fundo móvel.")
        regex(audit, text, r"const\s+primary\s*=\s*mobile\s*\?\s*PAGE_BACKGROUND_MOBILE_FILE\s*:\s*PAGE_BACKGROUND_FILE", f"{name} escolhe o fundo pelo viewport.")
    for name in ("index.html", "status.html", "pagina_encerramento.html", "DIAGNOSTICO_2026_2.gs"):
        token(audit, read(root, name), PANEL, f"{name} referencia o painel oficial.")


def audit_status(audit: Audit, root: Path) -> None:
    audit.section("5. Status público")
    status = read(root, "status.html")
    for pattern, label in (
        (r"apiGet\(\s*['\"]ping=1['\"]\s*\)", "verifica ping"),
        (r"apiGet\(\s*['\"]athletes=1['\"]\s*\)", "verifica atletas"),
        (r"['\"]background=['\"]\s*\+\s*encodeURIComponent\(asset\.file\)", "verifica background dinâmico"),
        (r"['\"]&size=['\"]\s*\+\s*encodeURIComponent\(asset\.size\)", "verifica tamanho"),
    ):
        regex(audit, status, pattern, f"status.html {label}.")
    for filename, size in BACKGROUNDS:
        regex(audit, status, rf"file:\s*['\"]{re.escape(filename)}['\"][\s\S]{{0,180}}size:\s*['\"]{size}['\"]", f"status.html associa {filename} a {size}.")
    sensitive = re.search(r"\bapiPost\s*\(|action\s*:\s*['\"](?:auth|saveDraft|clearDraft|submitVotes|getDraft|getDefaults|checkFinalized)['\"]|\bsessionToken\b", status)
    audit.ok("status.html usa somente endpoints públicos de leitura.") if not sensitive else audit.fail("status.html contém rota autenticada ou de escrita.")
    token(audit, status, "loadImage(result.backgroundUrl", "status.html testa o carregamento real dos backgrounds.")
    token(audit, status, "loadImage(athleteWithPhoto.fotoUrl", "status.html testa uma foto real.")


def audit_diagnostic(audit: Audit, root: Path) -> None:
    audit.section("6. Diagnósticos somente leitura")
    app, diagnostic = read(root, "APPS_SCRIPT_2026_2.gs"), read(root, "DIAGNOSTICO_2026_2.gs")
    wrapper = function_block(app, "diagnostico2026_2")
    if wrapper and "return diagnosticoSomenteLeitura2026_2();" in wrapper and "ensureOperational" not in wrapper:
        audit.ok("diagnostico2026_2() redireciona exclusivamente à rotina segura.")
    else:
        audit.fail("diagnostico2026_2() diverge do contrato seguro.")
    mutations = r"ensureOperationalStructure_|ensureOperationalSheet_|\.setValues?\s*\(|\.appendRow\s*\(|\.insertSheet\s*\(|\.deleteRow\s*\(|\.clear(?:Contents)?\s*\(|\.setSharing\s*\("
    audit.ok("DIAGNOSTICO_2026_2.gs não contém escrita conhecida.") if not re.search(mutations, diagnostic) else audit.fail("DIAGNOSTICO_2026_2.gs contém operação mutante.")
    for value in ("readOnly: true", "ABA_SUBMISSOES", PANEL, DESKTOP, MOBILE):
        token(audit, diagnostic, value, f"Diagnóstico cobre {value}.")


def audit_submission(audit: Audit, root: Path) -> None:
    audit.section("7. Submissão, idempotência e rascunho")
    app, index = read(root, "APPS_SCRIPT_2026_2.gs"), read(root, "index.html")
    checks = (
        (app, r"ABA_SUBMISSOES:\s*['\"]Submissoes['\"]", "Backend define Submissoes."),
        (app, r"p\.requestStatus\s*!==\s*undefined", "GET oferece requestStatus."),
        (app, r"storeRequestResult_\(\s*requestId\s*,\s*result\s*\)", "POST registra requestId."),
        (app, r"function\s+submitVotes_\([^)]*submissionIdRaw", "submitVotes_() recebe submissionId."),
        (app, r"findSubmissionRow_\(\s*sheetSubmissoes\s*,\s*submissionId\s*\)", "Backend consulta submissão existente."),
        (app, r"idempotent:\s*true", "Backend retorna sucesso idempotente."),
        (app, r"rollbackSubmissionWrites_\(", "Backend possui rollback parcial."),
        (app, r"deleteDraftRow_\(\s*ss\s*,\s*avaliadorKey\s*\)", "Backend remove rascunho após sucesso."),
        (index, r"waitForRequestResult\(\s*requestId", "Frontend aguarda confirmação."),
        (index, r"submissionId:\s*activeSubmissionId", "Frontend envia submissionId."),
    )
    for text, pattern, label in checks:
        regex(audit, text, pattern, label)
    block = assigned_block(index, "executeSubmit")
    confirmation, final_screen = block.find("await apiPost"), block.find("document.getElementById('step3').classList.remove('hidden')")
    audit.ok("Tela final ocorre após confirmação.") if 0 <= confirmation < final_screen else audit.fail("Tela final pode anteceder confirmação.")
    match = re.search(r"DRAFT_RETRY_DELAYS_MS\s*=\s*\[([^\]]+)\]", index)
    delays = [int(item) for item in re.findall(r"\d+", match.group(1))] if match else []
    audit.ok(f"Backoff do rascunho: {delays}.") if delays == [5000, 15000, 45000, 120000] else audit.fail(f"Backoff divergente: {delays}.")
    for pattern, label in (
        (r"retryIndex\s*>=\s*DRAFT_RETRY_DELAYS_MS\.length", "Autosave pausa após esgotar tentativas."),
        (r"verifyDraftSaved\(\s*expectedHash\s*\)", "Salvamento é verificado por leitura."),
        (r"clearRemoteDraftWithVerification\(\s*name\s*,\s*6\s*\)", "Novo início confirma remoção remota."),
        (r"window\.saveDraftManual[\s\S]{0,300}resetDraftRetryState\(\)", "Salvamento manual reinicia retry."),
    ):
        regex(audit, index, pattern, label)


def audit_filter(audit: Audit, root: Path) -> None:
    audit.section("8. Filtro no fluxo normal")
    index = read(root, "index.html")
    positions = [index.find(f'id="{value}"') for value in ("listWrapper", "filterWrapper", "playersSection", "goalkeepersSection")]
    audit.ok("Ordem estrutural do filtro aprovada.") if min(positions) >= 0 and positions == sorted(positions) else audit.fail("Ordem estrutural do filtro divergente.")
    tag = re.search(r"<div\s+id=['\"]filterWrapper['\"][^>]*>", index)
    audit.ok("filterWrapper não recebe fixed/sticky.") if tag and not re.search(r"\b(?:fixed|sticky)\b", tag.group(0)) else audit.fail("filterWrapper fixo/sticky ou ausente.")
    css = re.findall(r"([^{}]*#filterWrapper[^{}]*)\{([^{}]*)\}", index, flags=re.S)
    audit.ok("#filterWrapper não usa position fixed/sticky.") if css and not any(re.search(r"position\s*:\s*(?:fixed|sticky)", body) for _, body in css) else audit.fail("#filterWrapper usa posição proibida ou está sem CSS.")


def audit_closure(audit: Audit, root: Path) -> None:
    audit.section("9. Encerramento seguro")
    app = read(root, "APPS_SCRIPT_2026_2.gs")
    checks = (
        (r"COLLECTION_STATE_PROPERTY:\s*['\"]", "Estado da coleta definido."),
        (r"OFFICIAL_XLSX_FILE_ID_PROPERTY:\s*['\"]", "ID do XLSX oficial definido."),
        (r"getPublicCollectionState2026_2_", "Estado público separado."),
        (r"function\s+assertCollectionOpen2026_2_", "Gate de coleta aberta presente."),
        (r"assertCollectionOpen2026_2_\(['\"]autenticar ou criar credencial", "Autenticação bloqueada após encerramento."),
        (r"assertCollectionOpen2026_2_\(['\"]salvar rascunho", "Rascunho bloqueado após encerramento."),
        (r"assertCollectionOpen2026_2_\(['\"]enviar votos", "Votos bloqueados após encerramento."),
        (r"var\s+stateChanged\s*=\s*false", "Mudança de estado rastreada."),
        (r"if\s*\(\s*lockAcquired\s*&&\s*stateChanged\s*\)", "Timeout não altera estado."),
        (r"rankingSnapshot\s*=\s*snapshotSheet2026_2_", "Snapshot do ranking criado."),
        (r"restoreSheetSnapshot2026_2_", "Rollback do ranking presente."),
        (r"xlsxExportResult\s*=\s*exportOfficialXlsx2026_2_", "XLSX oficial gerado."),
        (r"rollbackOfficialXlsx2026_2_", "Rollback do XLSX presente."),
        (r"previousFile\.setTrashed\(true\)", "XLSX anterior arquivado."),
        (r"A exportação manual do XLSX exige a coleta encerrada\.", "Exportação manual exige encerramento."),
    )
    for pattern, label in checks:
        regex(audit, app, pattern, label)
    export = function_block(app, "exportarPlanilhaXlsx2026_2")
    audit.ok("Exportação manual usa trava exclusiva.") if all(value in export for value in ("LockService.getScriptLock()", "lock.waitLock(30000)", "lock.releaseLock()")) else audit.fail("Exportação manual sem trava completa.")
    public = function_block(app, "getPublicCollectionState2026_2_")
    audit.ok("Estado público não expõe dados administrativos.") if public and not re.search(r"\berro\b|ultimoRelatorio|xlsxUrl|xlsxFileId", public) else audit.fail("Estado público expõe dados administrativos.")
    submit = function_block(app, "submitVotes_")
    audit.ok("Idempotência precede o gate de fechamento.") if 0 <= submit.find("idempotent: true") < submit.find("assertCollectionOpen2026_2_('enviar votos')") else audit.fail("Ordem idempotência/gate divergente.")
    closure = function_block(app, "encerrarVotacao2026_2")
    order = [closure.find(value) for value in ("snapshotSheet2026_2_(rankingSheet)", "recalcularRanking2026_2_()", "exportOfficialXlsx2026_2_()")]
    audit.ok("Ordem transacional snapshot/ranking/XLSX aprovada.") if min(order) >= 0 and order == sorted(order) else audit.fail("Ordem transacional divergente.")


def audit_pre(audit: Audit, root: Path, title: str = "10. Auditor pré-encerramento") -> None:
    audit.section(title)
    js = read(root, "PRE_ENCERRAMENTO_2026_2.gs")
    if not js:
        audit.fail("PRE_ENCERRAMENTO_2026_2.gs ausente.")
        return
    mutations = r"\.setValues?\s*\(|\.appendRow\s*\(|\.insertSheet\s*\(|\.deleteRow\s*\(|\.clear(?:Contents)?\s*\(|\.setSharing\s*\(|\.setTrashed\s*\(|\.createFile\s*\(|\.setProperty\s*\(|\.deleteProperty\s*\(|LockService\.getScriptLock\s*\("
    audit.ok("Auditor pré-encerramento não contém escrita nem trava.") if not re.search(mutations, js) else audit.fail("Auditor pré-encerramento contém escrita ou trava.")
    for value, label in (
        ("function auditoriaPreEncerramento2026_2()", "Função principal presente."),
        ("readOnly:true", "Relatório declara somente leitura."),
        ("autorizadoExecutarEncerramento:false", "Autorização automática permanece falsa."),
        ("prontoParaSolicitarAutorizacao", "Prontidão separada da autorização."),
        ("getCollectionState2026_2_()", "Estado administrativo conferido."),
        ("getOperationalSpreadsheet_()", "Planilha operacional lida."),
        ("readCurrentAthletes_()", "Fonte de atletas lida."),
        ("ABA_RESPOSTAS", "Respostas conferidas."),
        ("ABA_CONTROLE", "Controle conferido."),
        ("ABA_SUBMISSOES", "Submissões conferidas."),
        ("ABA_RASCUNHO", "Rascunhos conferidos."),
        ("z==='processando'", "Processamentos pendentes bloqueiam prontidão."),
        ("autoavaliação", "Autoavaliação detectada."),
        ("submission_id", "IDs cruzados."),
        ("respostasEsperadas", "Total esperado calculado."),
        ("snapshotEstavel", "Snapshot estável exigido."),
        ("computeDigest", "Fingerprint calculado."),
        ("anomalias", "Anomalias retornadas."),
        ("warnings", "Avisos retornados."),
    ):
        token(audit, js, value, label)
    contract, checklist = read(root, "CONTRATO_OPERACIONAL_2026_2.md"), read(root, "CHECKLIST_PUBLICACAO_2026_2.md")
    token(audit, contract, "A auditoria nunca autoriza automaticamente o encerramento.", "Contrato proíbe autorização automática.")
    token(audit, contract, "auditoriaPreEncerramento2026_2()", "Contrato identifica a função.")
    token(audit, checklist, "python auditar_repositorio.py pre-encerramento", "Checklist usa o modo unificado.")
    token(audit, checklist, "autorizadoExecutarEncerramento = false", "Checklist exige autorização falsa.")


def audit_syntax_git(audit: Audit, root: Path) -> None:
    audit.section("11. Sintaxe e higiene Git")
    for name in ACTIVE:
        text = read(root, name)
        if re.search(r"^<<<<<<<(?: .*)?$|^>>>>>>>(?: .*)?$", text, flags=re.M):
            audit.fail(f"Marcador de conflito em {name}.")
    node = shutil.which("node")
    if node:
        sources = [(name, read(root, name)) for name in ("APPS_SCRIPT_2026_2.gs", "DIAGNOSTICO_2026_2.gs", "PRE_ENCERRAMENTO_2026_2.gs")]
        for name in ("index.html", "status.html", "instrucoes.html", "pagina_encerramento.html"):
            sources.extend((f"{name}#script-{index}", source) for index, source in enumerate(inline_scripts(read(root, name)), 1))
        for label, source in sources:
            valid, detail = node_check(source)
            audit.ok(f"Sintaxe JavaScript aprovada: {label}.") if valid else audit.fail(f"Sintaxe inválida em {label}: {detail}")
    else:
        audit.ok("Node.js indisponível; checks contratuais permanecem ativos.")
    for name, pattern, label in (
        (".gitattributes", r"\*\.html text eol=lf", "HTML em LF."),
        (".gitattributes", r"\*\.gs text eol=lf", "Apps Script em LF."),
        (".gitattributes", r"\*\.py text eol=lf", "Python em LF."),
        (".gitattributes", r"\*\.zip binary", "ZIP binário."),
        (".editorconfig", r"end_of_line\s*=\s*lf", ".editorconfig define LF."),
        (".gitignore", r"\*\.zip", ".gitignore ignora ZIP."),
        (".gitignore", r"\*credenciais\*", ".gitignore ignora credenciais."),
        (".gitignore", r"\.Rproj\.user", ".gitignore preserva RStudio."),
    ):
        regex(audit, read(root, name), pattern, label)
    trailing = [f"{name}:{number}" for name in (*ACTIVE, "auditar_repositorio.py") for number, line in enumerate(read(root, name).splitlines(), 1) if line.rstrip(" \t") != line]
    audit.ok("Nenhum espaço em branco no fim de linha.") if not trailing else audit.fail(f"Trailing whitespace: {trailing[:20]}.")


class Http:
    def __init__(self, timeout: float) -> None:
        self.timeout = timeout
        self.opener = build_opener()

    def raw(self, url: str, limit: int = 8_000_000) -> tuple[int, str, dict[str, str], bytes]:
        request = Request(url, headers={"User-Agent": "avaliacao-atletas-auditor/2026.2", "Cache-Control": "no-cache"}, method="GET")
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                body = response.read(limit + 1)
                if len(body) > limit:
                    raise RuntimeError(f"Resposta excede {limit} bytes: {url}")
                return response.status, response.geturl(), {key.lower(): value for key, value in response.headers.items()}, body
        except HTTPError as exc:
            raise RuntimeError(f"HTTP {exc.code} em {url}: {exc.read(300)!r}") from exc
        except URLError as exc:
            raise RuntimeError(f"Falha de rede em {url}: {exc.reason}") from exc

    def text(self, url: str) -> tuple[int, str, dict[str, str], str]:
        status, final_url, headers, body = self.raw(url, 4_000_000)
        match = re.search(r"charset=([^;\s]+)", headers.get("content-type", ""), flags=re.I)
        charset = match.group(1) if match else "utf-8"
        try:
            text = body.decode(charset, errors="replace")
        except LookupError:
            text = body.decode("utf-8", errors="replace")
        return status, final_url, headers, text


class AppsScript:
    def __init__(self, url: str, http: Http) -> None:
        self.url, self.http = url.rstrip("?"), http

    def get(self, **params: object) -> dict[str, object]:
        callback = "auditorCallback"
        query = {**params, "callback": callback, "_": int(time.time() * 1000)}
        _, _, _, text = self.http.text(f"{self.url}?{urlencode(query)}")
        match = re.match(rf"^{callback}\s*\((.*)\)\s*;?\s*$", text.strip(), flags=re.S)
        if not match:
            raise RuntimeError(f"JSONP inválido: {text[:250]!r}")
        value = json.loads(match.group(1))
        if not isinstance(value, dict):
            raise RuntimeError("JSONP não contém objeto.")
        if value.get("error"):
            raise RuntimeError(str(value["error"]))
        return value


def state_check(audit: Audit, value: object, label: str, expected: str) -> None:
    if not isinstance(value, dict):
        audit.fail(f"{label} não retornou estado.")
        return
    private = sorted(PRIVATE_FIELDS & set(value))
    audit.ok(f"{label} não expõe campos administrativos.") if not private else audit.fail(f"{label} expõe {private}.")
    extra = sorted(set(value) - PUBLIC_FIELDS)
    if extra:
        audit.warn(f"{label} contém campos públicos adicionais: {extra}.")
    audit.ok(f"{label} referencia {ROUND}.") if value.get("rodada") == ROUND else audit.fail(f"{label} retornou rodada divergente.")
    state = value.get("estado")
    audit.ok(f"{label} retornou {state!r}.") if expected == "qualquer" or state == expected else audit.fail(f"{label}: estado {state!r}, esperado {expected!r}.")
    audit.ok(f"{label} mantém coerência estado/aberta.") if value.get("aberta") is (state == "aberta") else audit.fail(f"{label} apresenta incoerência estado/aberta.")


def image_check(http: Http, url: str) -> tuple[bool, str]:
    status, final_url, headers, body = http.raw(url, 12_000_000)
    content_type = headers.get("content-type", "").lower()
    valid = status == 200 and content_type.startswith("image/") and len(body) >= 512 and any(body.startswith(item) for item in MAGIC)
    return valid, f"HTTP {status}; {content_type or 'sem content-type'}; {len(body)} bytes; {final_url}"


def audit_public(audit: Audit, root: Path, args: argparse.Namespace) -> None:
    audit.section("1. Contrato local da validação pública")
    index, status, app = read(root, "index.html"), read(root, "status.html"), read(root, "APPS_SCRIPT_2026_2.gs")
    for name, text in (("index.html", index), ("status.html", status), ("APPS_SCRIPT_2026_2.gs", app)):
        audit.ok(f"{name} encontrado.") if text else audit.fail(f"{name} ausente.")
    url = args.apps_script_url or const(index, "APPS_SCRIPT_URL")
    audit.ok("URL ativa extraída.") if url.startswith("https://script.google.com/macros/s/") and url.endswith("/exec") else audit.fail("URL ativa inválida.")
    audit.ok(f"Versão local: {VERSION}.") if const(index, "EXPECTED_BACKEND_VERSION") == VERSION else audit.fail("Versão local divergente.")
    audit.ok("status.html usa a mesma implantação.") if url and url in status else audit.fail("status.html usa implantação divergente.")
    for value in ("COLLECTION_STATE_PROPERTY", "OFFICIAL_XLSX_FILE_ID_PROPERTY", "getPublicCollectionState2026_2_", "p.collectionStatus", "function encerrarVotacao2026_2()"):
        token(audit, app, value, f"Backend contém {value}.")
    audit.ok("status.html permanece somente leitura.") if not re.search(r"\bapiPost\s*\(|\baction\s*:", status) else audit.fail("status.html contém escrita.")
    if audit.failures or not url:
        return
    http, client = Http(args.timeout), AppsScript(url, Http(args.timeout))
    audit.section("2. Ping e estado público")
    try:
        ping = client.get(ping=1)
        audit.ok("ping retorna ok=true.") if ping.get("ok") is True else audit.fail("ping inválido.")
        audit.ok(f"Rodada publicada: {ROUND}.") if ping.get("rodada") == ROUND else audit.fail("Rodada publicada divergente.")
        audit.ok(f"Versão publicada: {VERSION}.") if ping.get("versao") == VERSION else audit.fail("Versão publicada divergente.")
        state_check(audit, ping.get("coleta"), "ping.coleta", args.expected_state)
        state_check(audit, client.get(collectionStatus=1), "collectionStatus", args.expected_state)
    except Exception as exc:
        audit.fail(f"Falha no estado público: {exc}")
    audit.section("3. Atletas, fotos e backgrounds")
    try:
        raw = client.get(athletes=1).get("athletes")
        if not isinstance(raw, list) or not raw:
            raise RuntimeError("Lista de atletas vazia.")
        athletes = [item for item in raw if isinstance(item, dict)]
        names = [str(item.get("nome", "")).strip() for item in athletes]
        audit.ok(f"{len(athletes)} atletas retornados.") if len(athletes) == len(raw) else audit.fail("Itens inválidos na lista.")
        audit.ok("Nomes presentes e sem duplicidade.") if all(names) and len(names) == len(set(names)) else audit.fail("Nomes ausentes ou duplicados.")
        photos = [(str(item.get("nome", "")), str(item.get("fotoUrl", ""))) for item in athletes if item.get("fotoUrl")]
        audit.ok(f"{len(photos)} atleta(s) com fotoUrl.") if photos else audit.fail("Nenhuma fotoUrl.")
        for name, url_image in photos[:max(1, args.fotos)]:
            valid, detail = image_check(http, url_image)
            audit.ok(f"Foto carregada: {name} ({detail}).") if valid else audit.fail(f"Foto inválida: {name} ({detail}).")
    except Exception as exc:
        audit.fail(f"Falha no endpoint de atletas: {exc}")
    for filename, size in BACKGROUNDS:
        try:
            url_image = str(client.get(background=filename, size=size).get("backgroundUrl", ""))
            valid, detail = image_check(http, url_image) if url_image else (False, "backgroundUrl ausente")
            audit.ok(f"{filename}: imagem carregada ({detail}).") if valid else audit.fail(f"{filename}: imagem inválida ({detail}).")
        except Exception as exc:
            audit.fail(f"{filename}: falha operacional: {exc}")
    audit.section("4. Página pública de status")
    try:
        code, final_url, headers, html = http.text(args.status_url)
        audit.ok(f"status.html responde HTTP 200: {final_url}") if code == 200 else audit.fail(f"status.html retornou HTTP {code}.")
        audit.ok("status.html retorna HTML.") if "text/html" in headers.get("content-type", "").lower() else audit.fail("status.html não retornou HTML.")
        token(audit, html, VERSION, "status.html contém a versão esperada.")
        for filename, size in BACKGROUNDS:
            audit.ok(f"status.html contém {filename} / {size}.") if filename in html and size in html else audit.fail(f"status.html não contém {filename} / {size}.")
    except Exception as exc:
        audit.fail(f"Falha ao carregar status.html: {exc}")


def run_local(audit: Audit, root: Path) -> None:
    print("\nAuditoria local unificada — Avaliação de Atletas 2026.2")
    print(f"Raiz: {root}")
    print(f"Modo estrito: {'sim' if audit.strict else 'não'}")
    audit_files(audit, root)
    audit_residues(audit, root)
    audit_version(audit, root)
    audit_images(audit, root)
    audit_status(audit, root)
    audit_diagnostic(audit, root)
    audit_submission(audit, root)
    audit_filter(audit, root)
    audit_closure(audit, root)
    audit_pre(audit, root)
    audit_syntax_git(audit, root)


def finish(audit: Audit, success: str) -> int:
    audit.section("Resultado")
    if audit.warnings:
        print("Avisos:")
        for item in audit.warnings:
            print(f"- {item}")
    if audit.failures:
        print(f"Falhas encontradas: {len(audit.failures)}")
        for item in audit.failures:
            print(f"- {item}")
        return 1
    print(success)
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Auditoria unificada do projeto Avaliação de Atletas 2026.2.")
    parser.add_argument("modo", nargs="?", choices=("local", "pre-encerramento", "publico", "completo"), default="local")
    parser.add_argument("--strict", action="store_true", help="trata avisos como falhas")
    parser.add_argument("--apps-script-url", default="")
    parser.add_argument("--status-url", default=STATUS_URL)
    parser.add_argument("--timeout", type=float, default=25.0)
    parser.add_argument("--fotos", type=int, default=3)
    parser.add_argument("--expected-state", choices=("aberta", "encerrando", "encerrada", "erro", "qualquer"), default="aberta")
    return parser.parse_args()


def main() -> int:
    args, root = parse_args(), root_dir()
    audit = Audit(strict=args.strict)
    if args.modo == "local":
        run_local(audit, root)
        return finish(audit, "Auditoria unificada aprovada. Nenhuma falha encontrada.")
    if args.modo == "pre-encerramento":
        print("\nAuditoria estática pré-encerramento — Avaliação de Atletas 2026.2")
        print(f"Raiz: {root}")
        audit_pre(audit, root, "1. Auditor pré-encerramento")
        return finish(audit, "Auditoria pré-encerramento aprovada. Nenhuma falha encontrada.")
    if args.modo == "publico":
        print("\nValidação pública somente leitura — Avaliação de Atletas 2026.2")
        print(f"Raiz: {root}")
        print(f"Estado esperado: {args.expected_state}")
        audit_public(audit, root, args)
        return finish(audit, "Validação pública aprovada. Nenhuma falha encontrada.")
    print("\nAuditoria completa — Avaliação de Atletas 2026.2")
    print(f"Raiz: {root}")
    print(f"Estado esperado: {args.expected_state}")
    run_local(audit, root)
    if not audit.failures:
        audit_public(audit, root, args)
    else:
        audit.warn("Validação pública não executada porque a auditoria local falhou.")
    return finish(audit, "Auditoria completa aprovada. Nenhuma falha encontrada.")


if __name__ == "__main__":
    raise SystemExit(main())
