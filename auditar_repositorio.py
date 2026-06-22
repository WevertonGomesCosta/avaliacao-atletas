#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Auditoria local — Avaliação de Atletas 2026.2

Uso:
    python auditar_repositorio.py

Retorno:
    0 = auditoria aprovada
    1 = auditoria com falhas

Notas:
    - pagina_avaliacao.html é legado e não é rota ativa.
    - A string COLE_AQUI é permitida apenas como guarda defensiva em isConfigured().
"""

from __future__ import annotations

import argparse
import re
from pathlib import Path
from typing import Iterable


EXPECTED_VERSION = "2026_2-2026-06-22-diagnostico-v2"
EXPECTED_ROUND = "2026_2"
EXPECTED_BACKGROUND_PARAM = "background=churrasco-2025-07"
EXPECTED_BACKGROUND_LOCAL_OLD = "fotos/churrasco-2025-07.jpg"

REQUIRED_FILES = [
    "index.html",
    "APPS_SCRIPT_2026_2.gs",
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
    "status.html",
    "pagina_encerramento.html",
    "README.md",
    "CONTRATO_OPERACIONAL_2026_2.md",
    "CHECKLIST_PUBLICACAO_2026_2.md",
    ".gitignore",
    ".gitattributes",
    ".editorconfig",
}

FORBIDDEN_GLOBAL_PATTERNS = [
    (r"ABA_EVENTOS", "Referência à constante antiga ABA_EVENTOS"),
    (r"logEvent", "Referência ao fluxo antigo logEvent"),
]

ALLOWED_STATUS_PARAMS = {
    "ping=1",
    "background=churrasco-2025-07",
    "athletes=1",
}

EXCLUDED_DIRS = {
    ".git",
    ".Rproj.user",
    ".cache",
    "tmp",
    "temp",
    "__pycache__",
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
            # O script contém os padrões auditados nas próprias regras.
            continue

        if path.suffix.lower() in TEXT_SUFFIXES or path.name in TEXT_FILENAMES:
            yield path


def extract_first(content: str, pattern: str) -> str | None:
    match = re.search(pattern, content, flags=re.MULTILINE)
    if match:
        return match.group(1)
    return None


def function_block(content: str, function_name: str) -> str:
    pattern = rf"function\s+{re.escape(function_name)}\s*\([^)]*\)\s*\{{"
    match = re.search(pattern, content)
    if not match:
        return ""

    start = match.start()
    brace_start = content.find("{", match.end() - 1)
    if brace_start < 0:
        return ""

    depth = 0
    for i in range(brace_start, len(content)):
        char = content[i]
        if char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return content[start : i + 1]

    return content[start:]


def assert_file_exists(audit: Audit, root: Path, file_path: str) -> None:
    path = root / file_path
    if path.is_file():
        audit.ok(f"Arquivo obrigatório encontrado: {file_path}")
    else:
        audit.fail(f"Arquivo obrigatório ausente: {file_path}")


def assert_contains(audit: Audit, root: Path, file_path: str, pattern: str, description: str) -> None:
    content = read_text(root / file_path)
    if re.search(pattern, content, flags=re.MULTILINE):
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
        content = read_text(path)
        relative = rel(path, root)

        for pattern, description in FORBIDDEN_GLOBAL_PATTERNS:
            if re.search(pattern, content):
                audit.fail(f"{description} encontrado em {relative}")
                found_failure = True

    # COLE_AQUI: permitido apenas como guarda defensiva do tipo includes('COLE_AQUI').
    for path in repository_text_files(root):
        content = read_text(path)
        relative = rel(path, root)
        for line_no, line in enumerate(content.splitlines(), start=1):
            if "COLE_AQUI" not in line:
                continue
            allowed_guard = "includes('COLE_AQUI')" in line or 'includes("COLE_AQUI")' in line
            if allowed_guard:
                audit.ok(f"COLE_AQUI aparece apenas como guarda defensiva em {relative}:{line_no}")
            else:
                audit.fail(f"Placeholder COLE_AQUI não substituído em {relative}:{line_no}")
                found_failure = True

    # Dependência local antiga da imagem: falha em rotas ativas; aviso em legado.
    for path in repository_text_files(root):
        content = read_text(path)
        relative = rel(path, root)

        if EXPECTED_BACKGROUND_LOCAL_OLD not in content:
            continue

        if relative == "pagina_avaliacao.html":
            audit.warn(
                "Dependência local antiga encontrada em pagina_avaliacao.html, mas o arquivo está classificado como legado e não rota ativa."
            )
            continue

        if relative in ACTIVE_OPERATIONAL_FILES:
            audit.fail(f"Dependência local antiga da imagem de fundo encontrada em arquivo operacional: {relative}")
            found_failure = True
        else:
            audit.warn(f"Dependência local antiga da imagem de fundo encontrada em arquivo não operacional: {relative}")

    if not found_failure:
        audit.ok("Nenhum termo proibido operacional encontrado.")


def audit_versions(audit: Audit, root: Path) -> None:
    audit.section("3. Consistência de versão")

    app = read_text(root / "APPS_SCRIPT_2026_2.gs")
    index = read_text(root / "index.html")
    status = read_text(root / "status.html")
    encerramento = read_text(root / "pagina_encerramento.html")
    readme = read_text(root / "README.md")
    contrato = read_text(root / "CONTRATO_OPERACIONAL_2026_2.md")
    checklist = read_text(root / "CHECKLIST_PUBLICACAO_2026_2.md")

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
            audit.fail(
                f"Versão divergente em {file_path}: encontrado '{version}', esperado '{EXPECTED_VERSION}'"
            )
        else:
            audit.ok(f"Versão correta em {file_path}: {version}")

    if re.search(r"if\s*\(p\.ping !== undefined\)\s*return json_\(versaoOperacional2026_2\(\)\);", app):
        audit.ok("Endpoint ping usa versaoOperacional2026_2().")
    else:
        audit.fail("Endpoint ping não usa versaoOperacional2026_2().")

    for file_path, content in {
        "README.md": readme,
        "CONTRATO_OPERACIONAL_2026_2.md": contrato,
        "CHECKLIST_PUBLICACAO_2026_2.md": checklist,
    }.items():
        if EXPECTED_VERSION in content:
            audit.ok(f"{file_path} contém a versão operacional esperada.")
        else:
            audit.fail(f"{file_path} não contém a versão operacional esperada.")


def audit_background(audit: Audit, root: Path) -> None:
    audit.section("4. Endpoint background")

    app = read_text(root / "APPS_SCRIPT_2026_2.gs")

    assert_contains(
        audit,
        root,
        "APPS_SCRIPT_2026_2.gs",
        r"backgroundUrl:\s*getDriveImageUrlByBaseName_",
        "Endpoint background retorna backgroundUrl por getDriveImageUrlByBaseName_()",
    )
    assert_contains(
        audit,
        root,
        "APPS_SCRIPT_2026_2.gs",
        r"function prepararImagemFundo2026_2\(",
        "Rotina manual prepararImagemFundo2026_2() existe",
    )

    reader_block = function_block(app, "getDriveImageUrlByBaseName_")
    if not reader_block:
        audit.fail("Função getDriveImageUrlByBaseName_() não encontrada.")
    elif "setSharing" in reader_block:
        audit.fail("getDriveImageUrlByBaseName_() contém setSharing(); endpoint público não está somente leitura.")
    else:
        audit.ok("getDriveImageUrlByBaseName_() não altera permissões.")

    sharing_count = app.count("setSharing")
    prepare_block = function_block(app, "prepararImagemFundo2026_2")
    if sharing_count == 1 and "setSharing" in prepare_block:
        audit.ok("setSharing() aparece apenas na rotina manual prepararImagemFundo2026_2().")
    elif sharing_count == 0:
        audit.fail("setSharing() não encontrado; a rotina manual não prepara permissão da imagem de fundo.")
    else:
        audit.fail(f"setSharing() aparece {sharing_count} vezes; esperado: uma vez na rotina manual.")

    background_consumers = [
        "index.html",
        "pagina_encerramento.html",
        "status.html",
        "CHECKLIST_PUBLICACAO_2026_2.md",
        "README.md",
        "CONTRATO_OPERACIONAL_2026_2.md",
    ]

    for file_path in background_consumers:
        content = read_text(root / file_path)
        if EXPECTED_BACKGROUND_PARAM in content:
            audit.ok(f"{file_path} referencia {EXPECTED_BACKGROUND_PARAM}")
        else:
            audit.fail(f"{file_path} não referencia {EXPECTED_BACKGROUND_PARAM}")


def audit_status_page(audit: Audit, root: Path) -> None:
    audit.section("5. Status público")

    status = read_text(root / "status.html")
    params = re.findall(r"""apiGet\(['"]([^'"]+)['"]\)""", status)

    if not params:
        audit.fail("Nenhuma chamada apiGet encontrada em status.html.")
    else:
        unexpected = [param for param in params if param not in ALLOWED_STATUS_PARAMS]
        if unexpected:
            audit.fail(f"status.html chama endpoints não permitidos: {', '.join(unexpected)}")
        else:
            audit.ok(f"status.html chama apenas endpoints públicos permitidos: {', '.join(params)}")

    sensitive_pattern = r"createIfMissing|saveDraft|clearDraft|defaults=|draft=|auth=|check="
    if re.search(sensitive_pattern, status):
        audit.fail("status.html contém referência a endpoint sensível ou de escrita.")
    else:
        audit.ok("status.html não contém chamadas sensíveis ou de escrita.")


def audit_git_hygiene(audit: Audit, root: Path) -> None:
    audit.section("6. Higiene Git")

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

    audit_required_files(audit, root)
    audit_forbidden_terms(audit, root)
    audit_versions(audit, root)
    audit_background(audit, root)
    audit_status_page(audit, root)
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
