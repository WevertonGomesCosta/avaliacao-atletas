#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Validação pública somente leitura da implantação ativa 2026.2.

Usa exclusivamente GET/JSONP. Não autentica, não envia POST, não executa
funções administrativas e não altera dados ou permissões.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener

ROUND = "2026_2"
VERSION = "2026_2-2026-06-19-versionamento"
STATUS_URL = "https://wevertongomescosta.github.io/avaliacao-atletas/status.html"
BACKGROUNDS = (
    ("churrasco-2025-07.jpg", "w1600"),
    ("background-avaliacao-atletas-2026-2.png", "w2000"),
    ("background-avaliacao-atletas-2026-2-mobile-portrait.png", "w1600"),
)
PUBLIC_FIELDS = {"status", "rodada", "estado", "aberta", "iniciadoEm", "encerradoEm"}
FORBIDDEN_FIELDS = {"erro", "ultimoRelatorio", "xlsxUrl", "xlsxFileId", "xlsxSubstituido"}
IMAGE_MAGIC = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n", b"GIF87a", b"GIF89a", b"RIFF")


class Report:
    def __init__(self) -> None:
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


class Http:
    def __init__(self, timeout: float) -> None:
        self.timeout = timeout
        self.opener = build_opener()

    def raw(self, url: str, limit: int = 8_000_000) -> tuple[int, str, dict[str, str], bytes]:
        request = Request(
            url,
            headers={"User-Agent": "avaliacao-atletas-public-validator/2026.2", "Cache-Control": "no-cache"},
            method="GET",
        )
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                body = response.read(limit + 1)
                if len(body) > limit:
                    raise RuntimeError(f"Resposta excede {limit} bytes: {url}")
                return response.status, response.geturl(), {k.lower(): v for k, v in response.headers.items()}, body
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
        self.url = url.rstrip("?")
        self.http = http

    def get(self, **params: object) -> dict[str, object]:
        callback = "validatorCallback"
        query = {**params, "callback": callback, "_": int(time.time() * 1000)}
        _, _, _, text = self.http.text(f"{self.url}?{urlencode(query)}")
        match = re.match(rf"^{callback}\s*\((.*)\)\s*;?\s*$", text.strip(), flags=re.S)
        if not match:
            raise RuntimeError(f"JSONP inválido: {text[:250]!r}")
        value = json.loads(match.group(1))
        if not isinstance(value, dict):
            raise RuntimeError("Resposta JSONP não contém objeto.")
        if value.get("error"):
            raise RuntimeError(str(value["error"]))
        return value


def root_dir() -> Path:
    script = Path(__file__).resolve()
    return script.parent.parent if script.parent.name.lower() == "scripts" else script.parent


def constant(content: str, name: str) -> str:
    match = re.search(rf"\bconst\s+{re.escape(name)}\s*=\s*['\"]([^'\"]+)['\"]", content)
    return match.group(1) if match else ""


def validate_state(report: Report, value: object, label: str, expected: str) -> None:
    if not isinstance(value, dict):
        report.fail(f"{label} não retornou objeto de estado.")
        return
    forbidden = sorted(FORBIDDEN_FIELDS.intersection(value))
    report.fail(f"{label} expõe campos administrativos: {forbidden}.") if forbidden else report.ok(
        f"{label} não expõe campos administrativos."
    )
    extra = sorted(set(value) - PUBLIC_FIELDS)
    if extra:
        report.warn(f"{label} contém campos públicos adicionais: {extra}.")
    report.ok(f"{label} referencia a rodada {ROUND}.") if value.get("rodada") == ROUND else report.fail(
        f"{label} retornou rodada divergente: {value.get('rodada')!r}."
    )
    state = value.get("estado")
    report.ok(f"{label} retornou estado {state!r}.") if expected == "qualquer" or state == expected else report.fail(
        f"{label} retornou estado {state!r}; esperado {expected!r}."
    )
    coherent = value.get("aberta") is (state == "aberta")
    report.ok(f"{label} mantém coerência entre estado e aberta.") if coherent else report.fail(
        f"{label} apresenta estado/aberta incoerentes."
    )


def image_ok(http: Http, url: str) -> tuple[bool, str]:
    status, final_url, headers, body = http.raw(url, 12_000_000)
    content_type = headers.get("content-type", "").lower()
    ok = status == 200 and content_type.startswith("image/") and len(body) >= 512 and any(
        body.startswith(signature) for signature in IMAGE_MAGIC
    )
    return ok, f"HTTP {status}; {content_type or 'sem content-type'}; {len(body)} bytes; {final_url}"


def validate_local(report: Report, root: Path) -> tuple[str, str]:
    report.section("1. Contrato local")
    paths = {name: root / name for name in ("index.html", "status.html", "APPS_SCRIPT_2026_2.gs")}
    for name, path in paths.items():
        report.ok(f"{name} encontrado.") if path.is_file() else report.fail(f"{name} não encontrado.")
    if report.failures:
        return "", ""
    index = paths["index.html"].read_text(encoding="utf-8", errors="replace")
    status = paths["status.html"].read_text(encoding="utf-8", errors="replace")
    app = paths["APPS_SCRIPT_2026_2.gs"].read_text(encoding="utf-8", errors="replace")
    url = constant(index, "APPS_SCRIPT_URL")
    version = constant(index, "EXPECTED_BACKEND_VERSION")
    report.ok("URL ativa extraída de index.html.") if url.startswith("https://script.google.com/macros/s/") and url.endswith(
        "/exec"
    ) else report.fail("APPS_SCRIPT_URL ausente ou inválida.")
    report.ok(f"Versão local esperada: {VERSION}.") if version == VERSION else report.fail(
        f"Versão local divergente: {version!r}."
    )
    report.ok("status.html usa a mesma implantação.") if url and url in status else report.fail(
        "status.html usa implantação divergente."
    )
    for token in (
        "COLLECTION_STATE_PROPERTY",
        "OFFICIAL_XLSX_FILE_ID_PROPERTY",
        "getPublicCollectionState2026_2_",
        "p.collectionStatus",
        "function encerrarVotacao2026_2()",
    ):
        report.ok(f"Backend local contém {token}.") if token in app else report.fail(f"Backend local não contém {token}.")
    report.ok("status.html permanece somente leitura.") if not re.search(r"\bapiPost\s*\(|\baction\s*:", status) else report.fail(
        "status.html contém operação de escrita."
    )
    return url, version


def validate_public(report: Report, client: AppsScript, http: Http, expected_state: str, status_url: str, photos: int) -> None:
    report.section("2. Ping e estado público")
    try:
        ping = client.get(ping=1)
        report.ok("ping retorna ok=true.") if ping.get("ok") is True else report.fail(f"ping inválido: {ping!r}")
        report.ok(f"Rodada publicada: {ROUND}.") if ping.get("rodada") == ROUND else report.fail(
            f"Rodada publicada divergente: {ping.get('rodada')!r}."
        )
        report.ok(f"Versão publicada: {VERSION}.") if ping.get("versao") == VERSION else report.fail(
            f"Versão publicada divergente: {ping.get('versao')!r}."
        )
        validate_state(report, ping.get("coleta"), "ping.coleta", expected_state)
    except Exception as exc:
        report.fail(f"Falha no ping: {exc}")
    try:
        validate_state(report, client.get(collectionStatus=1), "collectionStatus", expected_state)
    except Exception as exc:
        report.fail(f"Falha em collectionStatus: {exc}")

    report.section("3. Atletas, fotos e backgrounds")
    try:
        raw = client.get(athletes=1).get("athletes")
        if not isinstance(raw, list) or not raw:
            raise RuntimeError("Lista de atletas ausente ou vazia.")
        athletes = [item for item in raw if isinstance(item, dict)]
        names = [str(item.get("nome", "")).strip() for item in athletes]
        report.ok(f"{len(athletes)} atletas retornados.") if len(athletes) == len(raw) else report.fail(
            "Lista de atletas contém itens inválidos."
        )
        report.ok("Nomes presentes e sem duplicidade.") if all(names) and len(names) == len(set(names)) else report.fail(
            "Nomes ausentes ou duplicados."
        )
        photo_items = [(str(item.get("nome", "")), str(item.get("fotoUrl", ""))) for item in athletes if item.get("fotoUrl")]
        report.ok(f"{len(photo_items)} atleta(s) com fotoUrl.") if photo_items else report.fail("Nenhuma fotoUrl retornada.")
        for name, url in photo_items[: max(1, photos)]:
            ok, detail = image_ok(http, url)
            report.ok(f"Foto carregada: {name} ({detail}).") if ok else report.fail(f"Foto inválida: {name} ({detail}).")
    except Exception as exc:
        report.fail(f"Falha no endpoint de atletas: {exc}")
    for filename, size in BACKGROUNDS:
        try:
            url = str(client.get(background=filename, size=size).get("backgroundUrl", ""))
            if not url:
                report.fail(f"{filename}: backgroundUrl ausente.")
                continue
            ok, detail = image_ok(http, url)
            report.ok(f"{filename}: imagem carregada ({detail}).") if ok else report.fail(f"{filename}: imagem inválida ({detail}).")
        except Exception as exc:
            report.fail(f"{filename}: falha operacional: {exc}")

    report.section("4. Página pública de status")
    try:
        code, final_url, headers, html = http.text(status_url)
        report.ok(f"status.html responde HTTP 200: {final_url}") if code == 200 else report.fail(f"status.html retornou HTTP {code}.")
        report.ok("status.html retorna HTML.") if "text/html" in headers.get("content-type", "").lower() else report.fail(
            "status.html não retornou HTML."
        )
        report.ok("status.html contém a versão esperada.") if VERSION in html else report.fail(
            "status.html não contém a versão esperada."
        )
        for filename, size in BACKGROUNDS:
            report.ok(f"status.html contém {filename} / {size}.") if filename in html and size in html else report.fail(
                f"status.html não contém {filename} / {size}."
            )
    except Exception as exc:
        report.fail(f"Falha ao carregar status.html: {exc}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Valida por GET a implantação pública 2026.2.")
    parser.add_argument("--apps-script-url", default="")
    parser.add_argument("--status-url", default=STATUS_URL)
    parser.add_argument("--timeout", type=float, default=25.0)
    parser.add_argument("--fotos", type=int, default=3)
    parser.add_argument(
        "--expected-state",
        choices=("aberta", "encerrando", "encerrada", "erro", "qualquer"),
        default="aberta",
    )
    args = parser.parse_args()
    report = Report()
    root = root_dir()
    print("Validação pública somente leitura — Avaliação de Atletas 2026.2")
    print(f"Raiz: {root}")
    print(f"Estado esperado: {args.expected_state}")
    url, _ = validate_local(report, root)
    url = args.apps_script_url or url
    if not url:
        report.fail("URL do Apps Script não determinada.")
    else:
        http = Http(args.timeout)
        validate_public(report, AppsScript(url, http), http, args.expected_state, args.status_url, args.fotos)
    print("\nResultado\n---------")
    if report.failures:
        print(f"Validação reprovada: {len(report.failures)} falha(s).")
        for failure in report.failures:
            print(f"- {failure}")
        return 1
    print("Validação pública aprovada. Nenhuma falha encontrada.")
    if report.warnings:
        print(f"Avisos não bloqueantes: {len(report.warnings)}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
