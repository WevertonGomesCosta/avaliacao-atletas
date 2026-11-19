#!/usr/bin/env python3
"""Auditoria Lote 4 da avaliação 2027.1.

Instalação:
  python -m pip install playwright
  python -m playwright install chromium

Abertura sem login (somente leitura):
  python scripts/perf.py --runs 5

Login e histórico, com atuação manual no navegador:
  python scripts/perf.py --profile desktop --interactive
  python scripts/perf.py --profile mobile --interactive

Este script nunca preenche credenciais, envia votos ou grava rascunhos por conta própria.
No modo interativo, ações feitas manualmente no aplicativo podem gravar dados.
Ao clicar em 2026_1 ou 2026_2 no navegador de auditoria, o diálogo nativo
será confirmado automaticamente. O clique no botão é a autorização de troca.
No navegador normal, a confirmação nativa continua sendo exibida.
"""

import argparse
import asyncio
import datetime as dt
import json
import shutil
import statistics
import subprocess
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from playwright.async_api import async_playwright, TimeoutError as BrowserTimeout, Error as PlaywrightError

SITE = "https://wevertongomescosta.github.io/avaliacao-atletas/"
PROFILES = {
    "desktop": {
        "viewport": {"width": 1366, "height": 768},
        "device_scale_factor": 1,
        "is_mobile": False,
        "has_touch": False
    },
    "mobile": {
        "viewport": {"width": 390, "height": 844},
        "device_scale_factor": 3,
        "is_mobile": True,
        "has_touch": True
    }
}

# Instrumentação local. Registra somente tempos e situações, jamais nomes,
# códigos, tokens, notas, conteúdos das respostas ou URLs com parâmetros.
PROBE = r"""
(() => {
  const data = window.__perfL4 = {
    readyMs:null, lcpMs:null, cls:0, events:[], postFormsObserved:0, postActions:[]
  };
  const t = () => performance.now();
  const marks = {};
  let postsBeforeManual = 0;
  const start = name => {
    marks[name] = t();
    if (name === 'salvar_manual') postsBeforeManual = data.postFormsObserved;
  };
  const finish = (name, status='ok') => {
    if (marks[name] == null) return;
    const newPosts = name === 'salvar_manual'
      ? data.postFormsObserved - postsBeforeManual : null;
    // Confirmação visual sem novo POST não é medição de escrita remota.
    if (name === 'salvar_manual' && status === 'ok' && newPosts === 0) {
      status = 'sem_novo_post';
    }
    const event = { phase:name, status, ms:+(t()-marks[name]).toFixed(1) };
    if (newPosts !== null) {
      event.formsPostObserved = newPosts;
      // Registrar somente nomes fixos de operações, nunca parâmetros,
      // valores de notas, senhas, tokens ou conteúdo dos formulários.
      event.actionsObserved = data.postActions.slice(postsBeforeManual);
    }
    data.events.push(event);
    delete marks[name];
  };
  try {
    new PerformanceObserver(list => {
      const entries = list.getEntries();
      if (entries.length) {
        const e = entries[entries.length-1];
        data.lcpMs = +e.startTime.toFixed(1);
        data.lcpTag = e.element?.tagName || null;
        data.lcpRegion = e.element?.closest('#step1') ? 'entrada' :
          e.element?.closest('#step2') ? 'avaliacao' :
          e.element?.closest('#step3') ? 'finalizacao' : 'outro';
      }
    }).observe({ type:'largest-contentful-paint', buffered:true });
  } catch (_) {}
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) data.cls += e.value;
    }).observe({ type:'layout-shift', buffered:true });
  } catch (_) {}
  document.addEventListener('DOMContentLoaded', () => {
    // O aplicativo monta um form POST em um iframe oculto. Para distinguir
    // saveDraft de getDraft, ler apenas o nome da ação no início do payload.
    // A lista de saída é fechada; nenhum outro campo é copiado ou registrado.
    const knownPostActions = new Set([
      'auth', 'loginBootstrap', 'getDefaults', 'getDraft',
      'saveDraft', 'clearDraft', 'checkFinalized', 'submitVotes'
    ]);
    if (document.body) {
      new MutationObserver(mutations => {
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType !== 1 || node.tagName !== 'FORM') continue;
            if (node.method.toUpperCase() !== 'POST') continue;
            if (!node.action.startsWith('https://script.google.com/')) continue;
            data.postFormsObserved++;
            const payloadInput = node.querySelector('input[name="payload"]');
            const match = /^\s*\{\s*"action"\s*:\s*"([A-Za-z]+)"/.exec(
              payloadInput?.value || ''
            );
            const action = match && knownPostActions.has(match[1])
              ? match[1] : 'outro';
            data.postActions.push(action);
          }
        }
      }).observe(document.body, { childList:true });
    }
    const load = document.getElementById('loadStatus');
    const markReady = () => {
      if (data.readyMs != null || !load) return;
      const value = load.textContent || '';
      if (/atletas dispon[ií]veis|atletas cadastrados|sistema indispon[ií]vel|falha|backend de avalia[cç][aã]o incompat[ií]vel/i.test(value)) {
        data.readyMs = +t().toFixed(1);
      }
    };
    if (load) {
      new MutationObserver(markReady).observe(load, {
        childList:true, subtree:true, characterData:true
      });
      markReady();
    }
    const observe = (id, callback, options={attributes:true, attributeFilter:['class']}) => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(() => callback(el)).observe(el, options);
    };
    observe('step2', el => {
      if (!el.classList.contains('hidden')) finish('login');
    });
    observe('draftChoiceModal', el => {
      if (!el.classList.contains('hidden')) finish('login');
    });
    observe('historySelectionStatus', () => finish('historico'), {
      childList:true, subtree:true, characterData:true, attributes:false
    });
    observe('toastContainer', el => {
      const last = el.lastElementChild;
      if (!last) return;
      if (marks.login != null && last.classList.contains('toast-error')) {
        finish('login', 'erro');
      }
      if (marks.salvar_manual != null) {
        const message = last.textContent || '';
        if (last.classList.contains('toast-success') &&
            message.includes('Rascunho salvo e confirmado com sucesso.')) {
          finish('salvar_manual');
        } else if (last.classList.contains('toast-warning') &&
                   /Rascunho não confirmado:|Confirmação pendente/i.test(message)) {
          finish('salvar_manual', 'pendente');
        } else if (last.classList.contains('toast-error')) {
          finish('salvar_manual', 'erro');
        }
      }
      if (marks.historico != null && last.classList.contains('toast-error')) {
        finish('historico', 'erro');
      }
    }, {childList:true, subtree:false, attributes:false});
    let waitingForHistoryConfirmation = false;
    document.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.id === 'btnConfirmIdentity') start('login');
      if (button.id === 'saveDraftBtn') start('salvar_manual');
      if (button.classList.contains('history-edition-btn')) {
        waitingForHistoryConfirmation = true;
      }
    }, true);
    const realConfirm = window.confirm;
    window.confirm = function(...args) {
      const accepted = realConfirm.apply(this, args);
      if (waitingForHistoryConfirmation) {
        waitingForHistoryConfirmation = false;
        if (accepted) start('historico');
      }
      return accepted;
    };
  });
})();
"""

SNAPSHOT = r"""
(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const firstPaint = performance.getEntriesByType('paint')
    .find(x => x.name === 'first-contentful-paint');
  const resources = performance.getEntriesByType('resource');
  const probe = window.__perfL4 || {};
  const loadText = document.getElementById('loadStatus')?.textContent || '';
  return {
    dom_ms: nav ? +(nav.domContentLoadedEventEnd-nav.startTime).toFixed(1) : null,
    load_ms: nav && nav.loadEventEnd > 0 ? +(nav.loadEventEnd-nav.startTime).toFixed(1) : null,
    fcp_ms: firstPaint ? +firstPaint.startTime.toFixed(1) : null,
    lcp_ms: probe.lcpMs,
    lcp_region: probe.lcpRegion || null,
    lcp_tag: probe.lcpTag || null,
    cls: +(probe.cls || 0).toFixed(4),
    ready_ms: probe.readyMs,
    ready_state: /atletas dispon[ií]veis/i.test(loadText) ? 'aberta' :
      /atletas cadastrados/i.test(loadText) ? 'fechada' : 'erro_ou_pendente',
    requests_count: resources.length,
    jsonp_count: resources.filter(r =>
      r.name.includes('script.google.com') && r.name.includes('/exec')).length,
    image_requests: resources.filter(r => r.initiatorType === 'img').length,
    events: probe.events || []
  };
})()
"""


def percentile95(numbers):
    if not numbers:
        return None
    if len(numbers) < 20:
        return None  # p95 não informativo com poucas repetições.
    ordered = sorted(numbers)
    return round(ordered[int(0.95 * (len(ordered) - 1))], 1)


def service_group(url):
    """Classifica serviços sem armazenar endereço completo ou parâmetros."""
    host = (urlparse(url).hostname or "").lower()
    if host in {"script.google.com", "script.googleusercontent.com"}:
        return "apps_script"
    if host.endswith(".googleusercontent.com") or host == "drive.google.com":
        return "google_media"
    if host == "wevertongomescosta.github.io":
        return "github_pages"
    if host == "cdn.tailwindcss.com":
        return "tailwind"
    if host.endswith(".jsdelivr.net"):
        return "jsdelivr"
    if host == "api.dicebear.com":
        return "avatar"
    return "outro"


def request_category(response):
    """Identifica o tipo de requisição sem registrar URLs, payloads ou tokens."""
    request = response.request
    origin = request
    redirected_from_post = False
    # Segue no máximo cinco redirecionamentos para distinguir o iframe POST
    # de uma falha GET usada para carregar conteúdo do aplicativo.
    for _ in range(5):
        if origin.method.upper() == "POST":
            redirected_from_post = True
        previous = origin.redirected_from
        if previous is None:
            break
        origin = previous

    if redirected_from_post:
        return "post_ou_redirecionamento"

    keys = set(parse_qs(urlparse(response.url).query, keep_blank_values=True))
    actions = (
        ("requestStatus", "confirmacao_operacao"),
        ("ping", "inicializacao"),
        ("athletes", "lista_atletas"),
        ("collectionStatus", "estado_coleta"),
        ("credentialStatus", "verificacao_credencial"),
        ("background", "consulta_background"),
        ("count", "contador_votos"),
    )
    for key, category in actions:
        if key in keys:
            return category
    if request.resource_type == "document":
        return "navegacao_documento"
    return "outro_recurso"


async def measure(browser, profile, url, timeout_ms, interactive, allow_history):
    context = await browser.new_context(
        **PROFILES[profile], locale="pt-BR", timezone_id="America/Sao_Paulo"
    )
    page = await context.new_page()
    await page.add_init_script(script=PROBE)
    if interactive:
        # A autorização ocorre pela opção CLI antes de abrir o navegador.
        # Listener sem chamadas bloqueantes: não deixa prompts pendentes.
        async def confirm_dialog(dialog):
            try:
                historical_confirmation = (
                    dialog.type == "confirm" and
                    dialog.message.startswith((
                        "Carregar suas notas de 2026_1?",
                        "Carregar suas notas de 2026_2?"
                    ))
                )
                if historical_confirmation:
                    # O usuário clicou deliberadamente no botão que avisa
                    # sobre a substituição. Não cancelar silenciosamente.
                    await dialog.accept()
                else:
                    await dialog.dismiss()
            except PlaywrightError:
                # A página pode ser fechada pelo usuário durante o teste.
                pass

        page.on("dialog", confirm_dialog)
    errors = {"js": 0, "network": 0, "http": 0}
    page.on("pageerror", lambda _: errors.__setitem__("js", errors["js"] + 1))
    page.on("requestfailed", lambda _: errors.__setitem__("network", errors["network"] + 1))
    http_sources = {}
    http_diagnostic = {"post_redirect_403": 0, "other_http_errors": 0}

    def track_response(response):
        if response.status >= 400:
            errors["http"] += 1
            request = response.request
            category = request_category(response)
            origin = service_group(response.url)
            label = ":".join((
                origin,
                str(response.status),
                request.method.upper(),
                request.resource_type,
                category
            ))
            http_sources[label] = http_sources.get(label, 0) + 1

            # Um 403 na navegação secundária de POST não corresponde
            # necessariamente à falha da operação de negócio. Mantê-lo como
            # diagnóstico explícito, sem descartá-lo nem confundi-lo com
            # falhas em JSONP, imagens ou requisições principais.
            secondary = (
                origin == "apps_script" and response.status == 403 and
                request.method.upper() == "GET" and
                request.resource_type == "document" and
                category == "post_ou_redirecionamento"
            )
            if secondary:
                http_diagnostic["post_redirect_403"] += 1
            else:
                http_diagnostic["other_http_errors"] += 1

    page.on("response", track_response)
    row = {"profile": profile, "timeout": False}
    try:
        await page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
        try:
            await page.wait_for_function(
                "window.__perfL4 && window.__perfL4.readyMs !== null",
                timeout=timeout_ms
            )
        except BrowserTimeout:
            row["timeout"] = True
        # Aguarda os recursos da página quando possível, sem transformar
        # um recurso lento em falha de autenticação.
        try:
            await page.wait_for_load_state("load", timeout=15000)
        except BrowserTimeout:
            pass
        await page.wait_for_timeout(850)
        if interactive:
            print(f"\n[{profile}] Navegador aberto. Faça login e, se desejar, carregue um histórico.")
            print("Salve rascunhos somente em avaliações nas quais esteja autorizado a gravar.")
            print("NÃO envie votos finais apenas para executar o teste.")
            # Aguardar por input() bloquearia o loop de eventos do Playwright,
            # impedindo que o diálogo nativo de confirmação fosse respondido.
            # Um botão local encerra a medição sem navegar ou enviar dados.
            await page.evaluate("""
                () => {
                  const historyPanel = document.getElementById('historyChooser');
                  if (historyPanel) {
                    const notice = document.createElement('p');
                    notice.textContent = 'MODO DE AUDITORIA: clicar em 2026_1 ou 2026_2 confirma automaticamente a troca de notas, sem a janela nativa de confirmação.';
                    notice.setAttribute('role', 'note');
                    Object.assign(notice.style, {
                      border:'1px solid #92400e', background:'#fef3c7',
                      color:'#78350f', borderRadius:'8px',
                      padding:'8px 10px', marginBottom:'10px',
                      fontSize:'12px', fontWeight:'600'
                    });
                    historyPanel.prepend(notice);
                  }
                  const stop = document.createElement('button');
                  stop.type = 'button';
                  stop.textContent = 'Encerrar auditoria';
                  stop.setAttribute('aria-label', 'Encerrar auditoria de desempenho');
                  Object.assign(stop.style, {
                    position:'fixed', top:'8px', right:'8px', zIndex:'2147483647',
                    background:'#111827', color:'#ffffff', padding:'8px 12px',
                    border:'2px solid #ffffff', borderRadius:'8px', fontSize:'12px'
                  });
                  stop.addEventListener('click', () => {
                    window.__perfL4.done = true;
                  });
                  document.body.appendChild(stop);
                }
            """)
            print("Ao terminar, clique 'Encerrar auditoria' no topo da página.")
            await page.wait_for_function(
                "window.__perfL4 && window.__perfL4.done === true",
                timeout=0
            )
        row.update(await page.evaluate(SNAPSHOT))
    except Exception as exc:
        row["timeout"] = True
        # Não registrar URL, parâmetros, tokens ou conteúdos privados de erros.
        row["navigation_error"] = type(exc).__name__
    finally:
        row["errors"] = errors
        row["http_errors_by_source"] = dict(sorted(http_sources.items()))
        row["http_diagnostic"] = dict(http_diagnostic)
        try:
            await context.close()
        except PlaywrightError:
            pass
    return row


def git_commit():
    try:
        return subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            capture_output=True, text=True, check=True
        ).stdout.strip()
    except Exception:
        return None


async def main():
    parser = argparse.ArgumentParser(description="Auditoria Lote 4 sem registrar credenciais")
    parser.add_argument("--url", default=SITE, help="URL a medir")
    parser.add_argument("--runs", type=int, default=3, help="Repetições por perfil (1 a 20)")
    parser.add_argument("--profile", choices=["ambos", "desktop", "mobile"], default="ambos")
    parser.add_argument("--interactive", action="store_true", help="Login manual no navegador")
    parser.add_argument(
        "--allow-history", action="store_true",
        help="Opção anterior mantida por compatibilidade (a troca já é permitida após clique)"
    )
    parser.add_argument("--timeout", type=int, default=45000, help="Timeout em milissegundos")
    parser.add_argument("--out", default="", help="Arquivo de relatório JSON")
    args = parser.parse_args()
    if args.runs < 1 or args.runs > 20:
        parser.error("Informe entre 1 e 20 repetições por perfil.")
    if args.allow_history and not args.interactive:
        parser.error("--allow-history requer --interactive.")
    if urlparse(args.url).scheme not in {"https", "http"}:
        parser.error("Informe uma URL HTTP(S).")

    selected = ["desktop", "mobile"] if args.profile == "ambos" else [args.profile]
    runs = 1 if args.interactive else args.runs
    if args.interactive:
        print(
            "ATENÇÃO: neste navegador de auditoria, clicar em 2026_1/2026_2 "
            "confirma automaticamente a substituição das notas exibidas."
        )
        print(
            "Não clique nas edições históricas se não desejar substituir as notas "
            "e possivelmente atualizar o rascunho de 2027_1."
        )
    report = {
        "version": "lote4-v7",
        "timestamp": dt.datetime.now(dt.timezone.utc).isoformat(),
        "url_origin": f"{urlparse(args.url).scheme}://{urlparse(args.url).netloc}",
        "commit": git_commit(),
        "runs_requested": runs,
        "interactive": args.interactive,
        "samples": []
    }
    async with async_playwright() as playwright:
        fallback = shutil.which("chromium") or shutil.which("google-chrome")
        try:
            browser = await playwright.chromium.launch(headless=not args.interactive)
        except Exception:
            if not fallback:
                raise
            browser = await playwright.chromium.launch(
                headless=not args.interactive, executable_path=fallback
            )
        report["chromium"] = browser.version
        for profile in selected:
            for j in range(runs):
                row = await measure(browser, profile, args.url, args.timeout, args.interactive, args.allow_history)
                report["samples"].append(row)
                if args.interactive:
                    for event in row.get("events", []):
                        post_info = (
                            f", forms_POST_observados={event['formsPostObserved']}"
                            f", ações={event.get('actionsObserved', [])}"
                            if event.get("formsPostObserved") is not None else ""
                        )
                        print(
                            f"  {event['phase']}: {event['ms']} ms "
                            f"({event['status']}{post_info})"
                        )
                if row.get("http_errors_by_source"):
                    print(f"  HTTP por serviço/código: {row['http_errors_by_source']}")
                    print(f"  Diagnóstico HTTP: {row.get('http_diagnostic', {})}")
                if row.get("lcp_region") is not None:
                    print(
                        f"  Elemento LCP: região={row['lcp_region']}, "
                        f"tipo={row.get('lcp_tag')}"
                    )
                print(
                    f"{profile} {j+1}/{runs}: pronto={row.get('ready_ms')}ms "
                    f"FCP={row.get('fcp_ms')}ms LCP={row.get('lcp_ms')}ms "
                    f"estado={row.get('ready_state')} erros={row['errors']} "
                    f"timeout={row['timeout']}"
                )
        await browser.close()

    destination = Path(args.out) if args.out else Path("tmp") / (
        f"perf-{dt.datetime.now().strftime('%Y%m%d-%H%M%S')}.json"
    )
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nRelatório salvo: {destination}")
    print("Perfil       | Pronto mediana/p95 | FCP mediana/p95 | LCP mediana/p95 | Falhas funcionais")
    for profile in selected:
        records = [r for r in report["samples"] if r["profile"] == profile]

        def fmt(field):
            values = [
                r[field] for r in records
                if isinstance(r.get(field), (int, float))
            ]
            if not values:
                return "indisponível"
            p95 = percentile95(values)
            return (
                f"{statistics.median(values):.1f}/{p95:.1f} ms"
                if p95 is not None else
                f"{statistics.median(values):.1f}/n.d. ms"
            )

        failures = sum(
            bool(
                r["timeout"] or r["errors"]["js"] or r["errors"]["network"] or
                r.get("ready_state") not in {"aberta", "fechada"} or
                r.get("http_diagnostic", {}).get("other_http_errors", 0) or
                any(
                    event.get("status") in {"erro", "pendente"}
                    for event in r.get("events", [])
                )
            ) for r in records
        )
        print(
            f"{profile:<12} | {fmt('ready_ms'):<18} | "
            f"{fmt('fcp_ms'):<18} | {fmt('lcp_ms'):<18} | {failures}/{len(records)}"
        )
    print(
        "Respostas HTTP 403 de redirecionamento POST continuam no relatório "
        "como diagnóstico; não são tratadas automaticamente como falha funcional."
    )
    print("Perfil móvel emulado: não substitui teste em celular físico.")


if __name__ == "__main__":
    asyncio.run(main())
