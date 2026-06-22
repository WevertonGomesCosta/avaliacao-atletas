#!/usr/bin/env python3
from pathlib import Path
import re

OLD_VERSION = '2026_2-2026-06-19-versionamento'
NEW_VERSION = '2026_2-2026-06-22-diagnostico-v1'


def read(path):
    return Path(path).read_text(encoding='utf-8')


def write(path, text):
    Path(path).write_text(text, encoding='utf-8', newline='\n')


def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{label}: esperado 1 trecho, encontrado {count}')
    return text.replace(old, new, 1)


# -----------------------------------------------------------------------------
# Versionamento consistente
# -----------------------------------------------------------------------------
versioned_files = [
    'APPS_SCRIPT_2026_2.gs',
    'index.html',
    'status.html',
    'pagina_encerramento.html',
    'CHECKLIST_PUBLICACAO_2026_2.md',
    'README.md',
    'CONTRATO_OPERACIONAL_2026_2.md',
    'auditar_repositorio.py',
]
for file_name in versioned_files:
    text = read(file_name)
    if OLD_VERSION not in text:
        raise SystemExit(f'Versão antiga ausente em {file_name}')
    write(file_name, text.replace(OLD_VERSION, NEW_VERSION))


# -----------------------------------------------------------------------------
# index.html: ping correto e bloqueio somente para incompatibilidade confirmada
# -----------------------------------------------------------------------------
path = 'index.html'
text = read(path)
text = replace_once(
    text,
    """  let pendingDraftEvaluator = '';
  let lastMobileMode = window.matchMedia('(max-width: 767px)').matches;
""",
    """  let pendingDraftEvaluator = '';
  let backendCompatibility = 'unknown';
  let lastMobileMode = window.matchMedia('(max-width: 767px)').matches;
""",
    'estado de compatibilidade do backend'
)

text = replace_once(
    text,
    """      const result = await apiGet('athletes=1');
      atletas = Array.isArray(result.athletes) ? result.athletes : [];
""",
    """      const result = await apiGet('athletes=1');
      if (backendCompatibility === 'incompatible') return;
      atletas = Array.isArray(result.athletes) ? result.athletes : [];
""",
    'proteção do carregamento após incompatibilidade'
)

old_check = """  async function checkBackendVersion() {
    if (!isConfigured()) return;
    try {
      const result = await apiGet('action=version');

      if (!result || !result.ok) {
        console.warn('Versão operacional não confirmada.');
        return;
      }

      if (result.rodada !== '2026_2') {
        console.warn('Rodada operacional divergente:', result.rodada);
      }

      if (!result.versao) {
        console.warn('Versão operacional ausente.');
      }

      if (result.versao && result.versao !== EXPECTED_BACKEND_VERSION) {
        console.warn('Versão operacional divergente:', result.versao, 'esperada:', EXPECTED_BACKEND_VERSION);
      }
    } catch (err) {
      console.warn('Falha ao verificar versão operacional:', err);
    }
  }
"""
new_check = """  function blockIncompatibleBackend(result) {
    backendCompatibility = 'incompatible';
    const actualRound = result && result.rodada ? result.rodada : 'ausente';
    const actualVersion = result && result.versao ? result.versao : 'ausente';
    const alert = document.getElementById('configAlert');
    if (alert) {
      alert.textContent = `Sistema temporariamente indisponível: backend incompatível. Rodada recebida: ${actualRound}; versão recebida: ${actualVersion}; versão esperada: ${EXPECTED_BACKEND_VERSION}.`;
      alert.classList.remove('hidden');
    }
    const enterBtn = document.getElementById('enterBtn');
    if (enterBtn) enterBtn.disabled = true;
    if (sel) {
      sel.disabled = true;
      sel.innerHTML = '<option value="">Backend incompatível — aguarde a atualização</option>';
    }
    showToast('Sistema temporariamente indisponível por incompatibilidade entre a página e o servidor.', 'error', 8000);
  }

  async function checkBackendVersion() {
    if (!isConfigured()) return;
    try {
      const result = await apiGet('ping=1');
      const compatible = !!result && result.ok === true && result.rodada === '2026_2' && result.versao === EXPECTED_BACKEND_VERSION;

      if (!compatible) {
        console.error('Backend incompatível com o frontend ativo:', result);
        blockIncompatibleBackend(result || {});
        return;
      }

      backendCompatibility = 'compatible';
    } catch (err) {
      backendCompatibility = 'unknown';
      console.warn('Não foi possível confirmar a versão operacional. O acesso não será bloqueado por uma falha transitória:', err);
    }
  }
"""
text = replace_once(text, old_check, new_check, 'verificação de versão do index')
write(path, text)


# -----------------------------------------------------------------------------
# Apps Script: diagnóstico sem escrita, assets mobile, fotos e cabeçalhos
# -----------------------------------------------------------------------------
path = 'APPS_SCRIPT_2026_2.gs'
text = read(path)

mobile_prepare = """
function prepararImagemFundoMobile2026_2() {
  var fileName = 'churrasco-2025-07-mobile.jpg';
  var found = findDriveImageFileByFileName_(fileName);
  if (!found || !found.file) {
    throw new Error('Imagem mobile do painel não encontrada no Drive: ' + fileName);
  }

  found.file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var updated = found.file.getLastUpdated ? found.file.getLastUpdated() : null;
  var result = {
    status: 'sucesso',
    rodada: CONFIG_2026_2.RODADA,
    fileName: found.file.getName(),
    fileId: found.file.getId(),
    updatedAt: updated ? toIsoString_(updated) : '',
    backgroundUrl: buildDriveThumbnailUrl_(found.file.getId(), 'w1200', found.updatedMs),
    message: 'Imagem mobile do painel preparada com permissão ANYONE_WITH_LINK.'
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

"""
text = replace_once(
    text,
    "function prepararBackgroundPagina2026_2() {",
    mobile_prepare + "function prepararBackgroundPagina2026_2() {",
    'rotina de preparação do painel mobile'
)

new_diagnostic = r'''function expectedOperationalHeaders2026_2_(name) {
  if (name === CONFIG_2026_2.ABA_RESPOSTAS) {
    return ['timestamp', 'avaliador', 'atleta_avaliado', 'posicao', 'nota', 'velocidade', 'movimentacao', 'rodada', 'submission_id'];
  }
  if (name === CONFIG_2026_2.ABA_CONTROLE) {
    return ['timestamp', 'avaliador', 'status', 'rodada', 'submission_id'];
  }
  if (name === CONFIG_2026_2.ABA_RASCUNHO) {
    return ['timestamp', 'avaliador', 'draft_json', 'rodada'];
  }
  if (name === CONFIG_2026_2.ABA_RANKING) {
    return ['Atleta', 'Nº Votos', 'Posição (Moda)', 'Média Técnica', 'Média Velocidade', 'Média Movimentação', 'Mediana Técnica', 'Mediana Velocidade', 'Mediana Movimentação', 'Moda Técnica', 'Moda Velocidade', 'Moda Movimentação', 'CV Técnica (%)', 'CV Velocidade (%)', 'CV Movimentação (%)'];
  }
  if (name === CONFIG_2026_2.ABA_CREDENCIAIS) {
    return ['timestamp', 'avaliador', 'avaliador_key', 'salt', 'codigo_hash', 'status', 'ultimo_login'];
  }
  if (name === CONFIG_2026_2.ABA_SUBMISSOES) {
    return ['timestamp', 'submission_id', 'avaliador', 'avaliador_key', 'status', 'rodada', 'votos_validos', 'message', 'updated_at'];
  }
  return null;
}

function inspectOperationalHeaders2026_2_(sheet, expected) {
  if (!sheet || !expected || !expected.length) {
    return { ok: false, actual: [], detail: 'Aba ou contrato de cabeçalhos ausente.' };
  }

  var lastColumn = sheet.getLastColumn();
  var actual = lastColumn > 0
    ? sheet.getRange(1, 1, 1, Math.max(lastColumn, expected.length)).getDisplayValues()[0]
    : [];
  var normalizedActual = actual.slice(0, expected.length).map(function(value) { return String(value || '').trim(); });
  var ok = lastColumn === expected.length;

  for (var i = 0; i < expected.length; i++) {
    if (normalizedActual[i] !== expected[i]) ok = false;
  }

  return {
    ok: ok,
    actual: actual,
    detail: ok
      ? 'Cabeçalhos conferem exatamente com o contrato operacional.'
      : 'Esperado: ' + JSON.stringify(expected) + ' | Atual: ' + JSON.stringify(actual)
  };
}

function diagnostico2026_2() {
  var report = {
    rodada: CONFIG_2026_2.RODADA,
    versao: CONFIG_2026_2.VERSAO_OPERACIONAL,
    timestamp: toIsoString_(new Date()),
    readOnly: true,
    ok: true,
    checks: []
  };

  function addCheck(name, ok, detail) {
    report.checks.push({ name: name, ok: !!ok, detail: detail || '' });
    if (!ok) report.ok = false;
  }

  try {
    addCheck('Versão operacional', !!CONFIG_2026_2.VERSAO_OPERACIONAL, CONFIG_2026_2.VERSAO_OPERACIONAL || 'Versão ausente.');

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
      addCheck('Aba operacional: ' + sheetName, !!sheet, sheet ? 'Aba encontrada.' : 'Aba ausente.');
      if (sheet) {
        var inspection = inspectOperationalHeaders2026_2_(sheet, expectedOperationalHeaders2026_2_(sheetName));
        addCheck('Cabeçalhos: ' + sheetName, inspection.ok, inspection.detail);
      }
    }

    addCheck('Aba Eventos não obrigatória', !ss.getSheetByName('Eventos'), 'Se existir, é resíduo antigo e não é usada pelo sistema.');

    var atletas = readCurrentAthletes_();
    addCheck('Atletas carregados da fonte', atletas.length > 0, atletas.length + ' atleta(s) encontrados na aba Notas pelada.');

    var goleiros = atletas.filter(function(a) { return String(a.posicao || '').toUpperCase() === 'G'; });
    addCheck('Regra de goleiros por posição G', true, goleiros.length + ' goleiro(s) identificado(s) por posição G.');

    var fotos = getDrivePhotoMap_();
    var nFotos = Object.keys(fotos).length;
    var atletasComFoto = atletas.filter(function(a) { return !!fotos[a.key]; }).length;
    addCheck('Fotos dinâmicas do Drive', nFotos > 0, nFotos + ' foto(s) mapeada(s); ' + atletasComFoto + ' atleta(s) da fonte possuem foto correspondente.');
    addCheck('Ao menos um atleta com foto', atletasComFoto > 0, atletasComFoto + ' atleta(s) com URL de foto disponível.');

    var assets = [
      { name: 'Painel desktop', file: 'churrasco-2025-07.jpg', size: 'w1600' },
      { name: 'Painel mobile', file: 'churrasco-2025-07-mobile.jpg', size: 'w1200' },
      { name: 'Fundo global desktop', file: 'background-avaliacao-atletas-2026-2.png', size: 'w2000' },
      { name: 'Fundo global mobile', file: 'background-avaliacao-atletas-2026-2-mobile-portrait.png', size: 'w1600' }
    ];

    for (var a = 0; a < assets.length; a++) {
      var asset = assets[a];
      var assetUrl = getDriveImageUrlByFileName_(asset.file, asset.size);
      addCheck(asset.name, !!assetUrl, assetUrl ? asset.file + ': URL retornada.' : asset.file + ': arquivo não encontrado ou sem URL.');
    }

    var controle = ss.getSheetByName(CONFIG_2026_2.ABA_CONTROLE);
    if (controle) {
      var totalFinalizados = 0;
      var lastRow = controle.getLastRow();
      if (lastRow >= 2) {
        var controleValues = controle.getRange(2, 1, lastRow - 1, 4).getValues();
        for (var c = 0; c < controleValues.length; c++) {
          if (isFinalizado_(controleValues[c][2]) && String(controleValues[c][3] || '') === CONFIG_2026_2.RODADA) totalFinalizados++;
        }
      }
      addCheck('Contagem de finalizados', totalFinalizados >= 0, totalFinalizados + ' avaliador(es) finalizado(s) na rodada.');
    }
  } catch (err) {
    addCheck('Diagnóstico executado sem exceção', false, err.message || String(err));
  }

  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

'''
pattern = re.compile(r"function diagnostico2026_2\(\) \{.*?\n\}\n\nfunction prepararPlanilhaOperacional2026_2\(\)", re.S)
match = pattern.search(text)
if not match:
    raise SystemExit('Função diagnostico2026_2 não localizada')
text = text[:match.start()] + new_diagnostic + 'function prepararPlanilhaOperacional2026_2()' + text[match.end():]
write(path, text)


# -----------------------------------------------------------------------------
# status.html: diagnóstico público independente e carregamento real das imagens
# -----------------------------------------------------------------------------
status_html = r'''<!DOCTYPE html>
<html lang="pt-br">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/26bd.svg" />
  <title>Status operacional — Avaliação de Atletas 2026.2</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { background:#f3f4f6; font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,"Liberation Mono","Courier New",monospace; }
    .status-dot { width:12px; height:12px; border-radius:999px; display:inline-block; flex:none; }
    .ok { background:#10b981; }
    .warn { background:#f59e0b; }
    .err { background:#ef4444; }
    .loader { border:3px solid #e5e7eb; border-top:3px solid #2563eb; border-radius:50%; width:18px; height:18px; animation:spin 1s linear infinite; display:inline-block; }
    @keyframes spin { to { transform:rotate(360deg); } }
    .preview-img { max-height:220px; object-fit:contain; width:100%; border-radius:1rem; border:1px solid #e5e7eb; background:#f9fafb; }
  </style>
</head>
<body class="p-4 md:p-8 pb-10">
  <main class="max-w-6xl mx-auto">
    <header class="mb-6 rounded-3xl bg-gray-900 text-white p-6 md:p-8 shadow-xl">
      <p class="text-xs font-black uppercase tracking-[.25em] text-yellow-200 mb-2">Diagnóstico público</p>
      <h1 class="text-2xl md:text-4xl font-black mb-2">Status operacional — Avaliação de Atletas 2026.2</h1>
      <p class="text-sm text-gray-200 max-w-3xl">Abra esta página em uma janela anônima, sem sessão Google, para validar o acesso público real do Web App e o carregamento dos recursos.</p>
    </header>

    <section class="grid md:grid-cols-2 gap-4 mb-6">
      <div class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <h2 class="font-black text-gray-800 mb-3">Arquivos esperados</h2>
        <div class="space-y-2 text-xs text-gray-700 mono">
          <p>churrasco-2025-07.jpg</p>
          <p>churrasco-2025-07-mobile.jpg</p>
          <p>background-avaliacao-atletas-2026-2.png</p>
          <p>background-avaliacao-atletas-2026-2-mobile-portrait.png</p>
        </div>
      </div>
      <div class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <h2 class="font-black text-gray-800 mb-3">Web App configurado</h2>
        <p class="mono text-xs break-all text-gray-600" id="webAppUrl"></p>
        <p class="mt-3 text-xs text-gray-500">Versão esperada: <code id="expectedVersion" class="mono"></code></p>
      </div>
    </section>

    <section class="bg-white rounded-2xl p-5 shadow border border-gray-100 mb-6" aria-live="polite">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="flex items-center gap-3">
          <span id="summaryDot" class="status-dot warn"></span>
          <div>
            <h2 id="summaryTitle" class="font-black text-gray-800">Diagnóstico ainda não executado</h2>
            <p id="summaryText" class="text-sm text-gray-500">Aguarde a consulta aos endpoints públicos.</p>
          </div>
        </div>
        <button id="rerunButton" type="button" class="rounded-xl bg-blue-600 px-4 py-2 text-sm font-black text-white disabled:opacity-50">Executar novamente</button>
      </div>
    </section>

    <section class="grid md:grid-cols-2 gap-4">
      <article class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">1. Ping e versão</h2><span id="pingDot" class="status-dot warn"></span></div>
        <pre id="pingResult" class="mono text-xs bg-gray-50 rounded-xl p-3 overflow-auto min-h-[120px]">Aguardando...</pre>
      </article>

      <article class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">2. Painel desktop</h2><span id="panelDesktopDot" class="status-dot warn"></span></div>
        <pre id="panelDesktopResult" class="mono text-xs bg-gray-50 rounded-xl p-3 overflow-auto min-h-[90px]">Aguardando...</pre>
        <div id="panelDesktopPreview" class="hidden mt-3"><img id="panelDesktopImage" class="preview-img" alt="Prévia do painel desktop" /></div>
      </article>

      <article class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">3. Painel mobile</h2><span id="panelMobileDot" class="status-dot warn"></span></div>
        <pre id="panelMobileResult" class="mono text-xs bg-gray-50 rounded-xl p-3 overflow-auto min-h-[90px]">Aguardando...</pre>
        <div id="panelMobilePreview" class="hidden mt-3"><img id="panelMobileImage" class="preview-img" alt="Prévia do painel mobile" /></div>
      </article>

      <article class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">4. Fundo global desktop</h2><span id="pageDesktopDot" class="status-dot warn"></span></div>
        <pre id="pageDesktopResult" class="mono text-xs bg-gray-50 rounded-xl p-3 overflow-auto min-h-[90px]">Aguardando...</pre>
        <div id="pageDesktopPreview" class="hidden mt-3"><img id="pageDesktopImage" class="preview-img" alt="Prévia do fundo global desktop" /></div>
      </article>

      <article class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">5. Fundo global mobile</h2><span id="pageMobileDot" class="status-dot warn"></span></div>
        <pre id="pageMobileResult" class="mono text-xs bg-gray-50 rounded-xl p-3 overflow-auto min-h-[90px]">Aguardando...</pre>
        <div id="pageMobilePreview" class="hidden mt-3"><img id="pageMobileImage" class="preview-img" alt="Prévia do fundo global mobile" /></div>
      </article>

      <article class="bg-white rounded-2xl p-5 shadow border border-gray-100">
        <div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">6. Atletas e foto real</h2><span id="athletesDot" class="status-dot warn"></span></div>
        <div id="athletesSummary" class="text-sm text-gray-600 mb-3">Aguardando...</div>
        <pre id="athletesResult" class="mono text-xs bg-gray-50 rounded-xl p-3 overflow-auto min-h-[120px]">Aguardando...</pre>
        <div id="athletePhotoPreview" class="hidden mt-3"><img id="athletePhotoImage" class="preview-img" alt="Amostra de foto de atleta" /></div>
      </article>
    </section>

    <section class="mt-6 bg-gray-800 rounded-2xl p-5 shadow text-white">
      <h2 class="font-black mb-3">Links úteis</h2>
      <div class="grid md:grid-cols-3 gap-3 text-sm">
        <a href="index.html" class="bg-white/10 hover:bg-white/20 rounded-xl p-3 transition">Abrir votação ativa</a>
        <a href="pagina_encerramento.html" class="bg-white/10 hover:bg-white/20 rounded-xl p-3 transition">Abrir página de encerramento</a>
        <a href="instrucoes.html" class="bg-white/10 hover:bg-white/20 rounded-xl p-3 transition">Abrir instruções</a>
      </div>
    </section>
  </main>

  <script>
    const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxftw_r_sSRHhdUebWZ_0DbPsw9m0rpbr-AEQf1TxyqLpTJRzWSYP1TnUzfFpSKCAuHCA/exec';
    const EXPECTED_ROUND = '2026_2';
    const EXPECTED_BACKEND_VERSION = '2026_2-2026-06-22-diagnostico-v1';
    const ASSETS = Object.freeze({
      panelDesktop: { file:'churrasco-2025-07.jpg', size:'w1600' },
      panelMobile: { file:'churrasco-2025-07-mobile.jpg', size:'w1200' },
      pageDesktop: { file:'background-avaliacao-atletas-2026-2.png', size:'w2000' },
      pageMobile: { file:'background-avaliacao-atletas-2026-2-mobile-portrait.png', size:'w1600' }
    });

    document.getElementById('webAppUrl').textContent = APPS_SCRIPT_URL;
    document.getElementById('expectedVersion').textContent = EXPECTED_BACKEND_VERSION;

    function setStatus(id, status) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.remove('ok', 'warn', 'err');
      el.classList.add(status);
    }

    function printJson(id, data) {
      document.getElementById(id).textContent = JSON.stringify(data, null, 2);
    }

    function apiGet(params) {
      return new Promise((resolve, reject) => {
        const callbackName = 'jsonpStatus_' + Date.now() + '_' + Math.random().toString(36).slice(2);
        const separator = params && params.length ? '&' : '';
        const url = APPS_SCRIPT_URL + '?' + params + separator + 'callback=' + encodeURIComponent(callbackName) + '&_=' + Date.now();
        const script = document.createElement('script');
        const timeout = setTimeout(() => {
          cleanup();
          reject(new Error('Tempo esgotado ao consultar o Apps Script.'));
        }, 20000);

        function cleanup() {
          clearTimeout(timeout);
          if (script.parentNode) script.parentNode.removeChild(script);
          try { delete window[callbackName]; } catch (_) { window[callbackName] = undefined; }
        }

        window[callbackName] = data => {
          cleanup();
          if (data && data.error) reject(new Error(data.error));
          else resolve(data || {});
        };
        script.onerror = () => {
          cleanup();
          reject(new Error('Falha ao consultar o Apps Script. Verifique se o Web App está publicado para “Qualquer pessoa”.'));
        };
        script.src = url;
        document.body.appendChild(script);
      });
    }

    function loadImage(url, imageId, previewId) {
      return new Promise((resolve, reject) => {
        const image = document.getElementById(imageId);
        const preview = document.getElementById(previewId);
        const timer = setTimeout(() => {
          image.onload = null;
          image.onerror = null;
          reject(new Error('Tempo esgotado ao carregar a imagem retornada.'));
        }, 15000);

        image.onload = () => {
          clearTimeout(timer);
          image.onload = null;
          image.onerror = null;
          preview.classList.remove('hidden');
          resolve(true);
        };
        image.onerror = () => {
          clearTimeout(timer);
          image.onload = null;
          image.onerror = null;
          reject(new Error('A URL foi retornada, mas a imagem não carregou no navegador.'));
        };
        image.src = url;
      });
    }

    async function checkBackground(asset, resultId, dotId, previewId, imageId) {
      try {
        const result = await apiGet(`background=${encodeURIComponent(asset.file)}&size=${encodeURIComponent(asset.size)}`);
        if (!result.backgroundUrl) throw new Error('O endpoint não retornou backgroundUrl.');
        await loadImage(result.backgroundUrl, imageId, previewId);
        printJson(resultId, { ...result, imageLoaded:true });
        setStatus(dotId, 'ok');
        return true;
      } catch (err) {
        printJson(resultId, { fileName:asset.file, error:err.message });
        setStatus(dotId, 'err');
        return false;
      }
    }

    function summarizeAthletes(athletes) {
      const posicoes = { D:0, M:0, A:0, G:0, outros:0 };
      let comFoto = 0;
      athletes.forEach(a => {
        const p = String(a.posicao || '').toUpperCase();
        if (Object.prototype.hasOwnProperty.call(posicoes, p)) posicoes[p]++;
        else posicoes.outros++;
        if (a.fotoUrl) comFoto++;
      });
      return { total:athletes.length, comFoto, semFoto:athletes.length - comFoto, posicoes };
    }

    async function checkAthletes() {
      try {
        const payload = await apiGet('athletes=1');
        const athletes = Array.isArray(payload.athletes) ? payload.athletes : [];
        if (!athletes.length) throw new Error('Nenhum atleta retornado.');
        const summary = summarizeAthletes(athletes);
        const sample = athletes.find(a => a.fotoUrl);
        if (!sample) throw new Error('Nenhum atleta possui fotoUrl para teste real.');
        await loadImage(sample.fotoUrl, 'athletePhotoImage', 'athletePhotoPreview');
        document.getElementById('athletePhotoImage').alt = `Foto de teste: ${sample.nome}`;
        document.getElementById('athletesSummary').textContent = `Total: ${summary.total} | Com foto: ${summary.comFoto} | Sem foto: ${summary.semFoto} | D: ${summary.posicoes.D} | M: ${summary.posicoes.M} | A: ${summary.posicoes.A} | G: ${summary.posicoes.G}`;
        printJson('athletesResult', { summary, testedPhoto:{ nome:sample.nome, loaded:true }, sample:athletes.slice(0, 8) });
        setStatus('athletesDot', 'ok');
        return true;
      } catch (err) {
        document.getElementById('athletesSummary').textContent = 'Falha no carregamento dos atletas ou da foto de amostra.';
        printJson('athletesResult', { error:err.message });
        setStatus('athletesDot', 'err');
        return false;
      }
    }

    async function runChecks() {
      const button = document.getElementById('rerunButton');
      button.disabled = true;
      setStatus('summaryDot', 'warn');
      document.getElementById('summaryTitle').textContent = 'Executando diagnóstico...';
      document.getElementById('summaryText').innerHTML = '<span class="loader align-middle mr-2"></span>Aguarde os testes de endpoint e carregamento real das imagens.';

      ['pingDot','panelDesktopDot','panelMobileDot','pageDesktopDot','pageMobileDot','athletesDot'].forEach(id => setStatus(id, 'warn'));
      ['panelDesktopPreview','panelMobilePreview','pageDesktopPreview','pageMobilePreview','athletePhotoPreview'].forEach(id => document.getElementById(id).classList.add('hidden'));

      let pingOk = false;
      try {
        const ping = await apiGet('ping=1');
        pingOk = !!ping.ok && ping.rodada === EXPECTED_ROUND && ping.versao === EXPECTED_BACKEND_VERSION;
        printJson('pingResult', { ...ping, expectedRound:EXPECTED_ROUND, expectedVersion:EXPECTED_BACKEND_VERSION, compatible:pingOk });
        setStatus('pingDot', pingOk ? 'ok' : 'err');
      } catch (err) {
        printJson('pingResult', { error:err.message, expectedVersion:EXPECTED_BACKEND_VERSION });
        setStatus('pingDot', 'err');
      }

      const checks = await Promise.all([
        checkBackground(ASSETS.panelDesktop, 'panelDesktopResult', 'panelDesktopDot', 'panelDesktopPreview', 'panelDesktopImage'),
        checkBackground(ASSETS.panelMobile, 'panelMobileResult', 'panelMobileDot', 'panelMobilePreview', 'panelMobileImage'),
        checkBackground(ASSETS.pageDesktop, 'pageDesktopResult', 'pageDesktopDot', 'pageDesktopPreview', 'pageDesktopImage'),
        checkBackground(ASSETS.pageMobile, 'pageMobileResult', 'pageMobileDot', 'pageMobilePreview', 'pageMobileImage'),
        checkAthletes()
      ]);

      const ok = pingOk && checks.every(Boolean);
      setStatus('summaryDot', ok ? 'ok' : 'err');
      document.getElementById('summaryTitle').textContent = ok ? 'Diagnóstico público aprovado' : 'Diagnóstico público com pendências';
      document.getElementById('summaryText').textContent = ok
        ? 'Web App, versão, quatro backgrounds, atletas e foto real foram validados.'
        : 'Revise os blocos vermelhos. Em janela anônima, falha no ping normalmente indica publicação restrita ou deployment incorreto.';
      button.disabled = false;
    }

    document.getElementById('rerunButton').addEventListener('click', runChecks);
    runChecks();
  </script>
</body>
</html>
'''
write('status.html', status_html)


# -----------------------------------------------------------------------------
# Checklist operacional atualizado
# -----------------------------------------------------------------------------
checklist = r'''# Checklist de publicação — Avaliação de Atletas 2026.2

Use este checklist após qualquer alteração relevante, após atualizar o Google Apps Script e antes de abrir ou encerrar a votação.

## 1. Conferência do repositório

- [ ] `main` está atualizada localmente.
- [ ] `index.html` é a votação ativa.
- [ ] `pagina_avaliacao.html` permanece somente como histórico.
- [ ] `pagina_encerramento.html` será usada apenas após o encerramento.
- [ ] `status.html` está disponível para diagnóstico público.
- [ ] A versão esperada em todos os arquivos é `2026_2-2026-06-22-diagnostico-v1`.
- [ ] Não existe dependência operacional da aba `Eventos`.

## 2. Estrutura operacional da planilha

Confirmar as abas:

- [ ] `Respostas`;
- [ ] `Controle`;
- [ ] `Rascunho`;
- [ ] `Ranking`;
- [ ] `Credenciais`;
- [ ] `Submissoes`.

Executar `diagnostico2026_2()` e confirmar:

- [ ] `readOnly: true`;
- [ ] `ok: true`;
- [ ] todas as abas presentes;
- [ ] todos os cabeçalhos exatamente compatíveis;
- [ ] atletas carregados;
- [ ] ao menos uma foto mapeada e associada a atleta;
- [ ] quatro backgrounds localizados;
- [ ] nenhum erro no Logger.

## 3. Preparação das imagens no Apps Script

Executar manualmente:

```js
prepararImagemFundo2026_2()
prepararImagemFundoMobile2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

Confirmar:

- [ ] painel desktop preparado;
- [ ] painel mobile preparado;
- [ ] fundo global desktop preparado;
- [ ] fundo global mobile preparado;
- [ ] cada rotina retorna `status: "sucesso"` e `backgroundUrl`;
- [ ] as quatro URLs abrem no navegador.

## 4. Publicação do Web App

- [ ] Copiar o conteúdo atual de `APPS_SCRIPT_2026_2.gs` para o editor do Apps Script.
- [ ] Salvar o projeto.
- [ ] Criar uma nova versão do Web App.
- [ ] Configurar **Executar como: Eu**.
- [ ] Configurar **Quem pode acessar: Qualquer pessoa**.
- [ ] Confirmar que não está selecionado “Qualquer pessoa com uma Conta do Google”.
- [ ] Confirmar que a URL `/exec` é a mesma usada em `index.html`, `status.html` e `pagina_encerramento.html`.
- [ ] Registrar a versão implantada: `2026_2-2026-06-22-diagnostico-v1`.

## 5. Teste anônimo obrigatório

Abrir uma janela anônima sem login no Google. Todos os testes abaixo devem funcionar sem solicitar autenticação.

### 5.1 Ping

```text
SEU_WEB_APP/exec?ping=1&callback=teste
```

- [ ] retorna `ok: true`;
- [ ] retorna `rodada: "2026_2"`;
- [ ] retorna `versao: "2026_2-2026-06-22-diagnostico-v1"`;
- [ ] não redireciona para login.

### 5.2 Atletas

```text
SEU_WEB_APP/exec?athletes=1&callback=teste
```

- [ ] retorna lista `athletes`;
- [ ] atletas vêm da aba `Notas pelada`;
- [ ] atletas removidos da fonte não aparecem;
- [ ] fotos extras no Drive não criam atletas;
- [ ] ao menos uma `fotoUrl` abre anonimamente.

### 5.3 Backgrounds

Testar individualmente:

```text
SEU_WEB_APP/exec?background=churrasco-2025-07.jpg&callback=teste
SEU_WEB_APP/exec?background=churrasco-2025-07-mobile.jpg&callback=teste
SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2.png&callback=teste
SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2-mobile-portrait.png&callback=teste
```

Para cada endpoint:

- [ ] retorna `backgroundUrl`;
- [ ] a URL carrega a imagem real;
- [ ] não solicita login;
- [ ] o endpoint não altera permissões no Drive.

## 6. Página de status operacional

Abrir `status.html` em janela anônima.

- [ ] ping e versão aprovados;
- [ ] painel desktop aprovado após carregamento real da imagem;
- [ ] painel mobile aprovado após carregamento real da imagem;
- [ ] fundo global desktop aprovado após carregamento real da imagem;
- [ ] fundo global mobile aprovado após carregamento real da imagem;
- [ ] atletas carregados;
- [ ] foto real de um atleta carregada;
- [ ] resumo final mostra “Diagnóstico público aprovado”.

Teste negativo recomendado:

- [ ] consultar temporariamente um nome de imagem inexistente e confirmar reprovação;
- [ ] confirmar que receber apenas uma URL não é suficiente: a imagem precisa disparar `load`.

## 7. Votação ativa e compatibilidade

Abrir `index.html`.

- [ ] `ping=1` é executado;
- [ ] versão compatível não bloqueia o acesso;
- [ ] falha transitória de rede não bloqueia definitivamente a página;
- [ ] uma resposta válida com rodada ou versão divergente bloqueia a entrada e mostra mensagem visível;
- [ ] lista de atletas é carregada normalmente após compatibilidade confirmada.

## 8. Transporte POST e status da requisição

Com um avaliador de teste:

- [ ] autenticar;
- [ ] confirmar que o POST recebe `requestId`;
- [ ] confirmar consulta posterior por `requestStatus`;
- [ ] confirmar que uma operação concluída deixa de retornar `pending`;
- [ ] confirmar mensagem de erro quando o backend rejeita a operação.

## 9. Autenticação

- [ ] selecionar nome;
- [ ] criar código no primeiro acesso, se necessário;
- [ ] autenticar com código existente;
- [ ] tentar código incorreto e confirmar rejeição;
- [ ] confirmar que login não grava linha em `Controle`.

## 10. Rascunho e retry estabilizado

- [ ] alterar uma avaliação e aguardar salvamento automático;
- [ ] confirmar mensagem de rascunho salvo;
- [ ] recarregar e recuperar o rascunho;
- [ ] interromper a rede e confirmar retry progressivo, sem ciclo de 0 ms;
- [ ] confirmar pausa após falhas consecutivas;
- [ ] restabelecer a rede e usar `Salvar rascunho`;
- [ ] confirmar que sessão inválida interrompe novas tentativas;
- [ ] confirmar que `Começar do zero` remove apenas o rascunho correspondente.

## 11. Envio final

- [ ] preencher avaliações completas;
- [ ] revisar o resumo;
- [ ] confirmar envio;
- [ ] verificar linhas em `Respostas`;
- [ ] verificar uma linha em `Controle` com `Finalizado` e rodada `2026_2`;
- [ ] verificar uma linha em `Submissoes` com o mesmo `submission_id`;
- [ ] confirmar remoção do rascunho;
- [ ] repetir a mesma submissão e confirmar comportamento idempotente sem duplicação.

## 12. Envio incompleto controlado

- [ ] preencher apenas parte dos atletas;
- [ ] confirmar o alerta;
- [ ] enviar somente os preenchidos;
- [ ] confirmar que avaliações incompletas não são gravadas.

## 13. Goleiros

- [ ] posição oficial `G` produz rótulos de goleiro;
- [ ] goleiro não recebe opção de troca de posição;
- [ ] jogador de linha recebe somente `D`, `M` e `A` na interface;
- [ ] ausência de atleta `G` não cria goleiro artificialmente.

## 14. Página de encerramento

- [ ] abrir `pagina_encerramento.html`;
- [ ] confirmar ping com a versão implantada;
- [ ] confirmar fundos desktop e mobile;
- [ ] confirmar que não existe formulário ativo.

## 15. Encerramento operacional

Executar manualmente:

```js
encerrarVotacao2026_2()
```

- [ ] ranking recalculado;
- [ ] XLSX exportado;
- [ ] nenhuma rotina pesada executada durante submissões individuais;
- [ ] dados preservados em todas as abas operacionais.
'''
write('CHECKLIST_PUBLICACAO_2026_2.md', checklist)


# -----------------------------------------------------------------------------
# Validações estáticas
# -----------------------------------------------------------------------------
for file_name in versioned_files:
    text = read(file_name)
    if OLD_VERSION in text:
        raise SystemExit(f'Versão antiga ainda presente em {file_name}')
    if NEW_VERSION not in text:
        raise SystemExit(f'Versão nova ausente em {file_name}')

index = read('index.html')
required_index = [
    "apiGet('ping=1')",
    "backendCompatibility = 'incompatible'",
    'blockIncompatibleBackend(result)',
    'O acesso não será bloqueado por uma falha transitória',
]
for marker in required_index:
    if marker not in index:
        raise SystemExit(f'Marcador ausente no index: {marker}')
if "apiGet('action=version')" in index:
    raise SystemExit('Endpoint de versão antigo ainda presente no index.')

apps = read('APPS_SCRIPT_2026_2.gs')
required_apps = [
    'function prepararImagemFundoMobile2026_2()',
    'function expectedOperationalHeaders2026_2_(name)',
    'function inspectOperationalHeaders2026_2_(sheet, expected)',
    'readOnly: true',
    'nFotos > 0',
    "file: 'churrasco-2025-07-mobile.jpg'",
    "file: 'background-avaliacao-atletas-2026-2-mobile-portrait.png'",
]
for marker in required_apps:
    if marker not in apps:
        raise SystemExit(f'Marcador ausente no Apps Script: {marker}')
if 'nFotos >= 0' in apps:
    raise SystemExit('Diagnóstico permissivo de fotos ainda presente.')

diag = re.search(r'function diagnostico2026_2\(\) \{.*?\n\}', apps, flags=re.S)
if not diag or 'ensureOperationalStructure_' in diag.group(0):
    raise SystemExit('O diagnóstico deve permanecer somente leitura.')

status = read('status.html')
required_status = [
    'function loadImage(url, imageId, previewId)',
    'panelMobileDot',
    'pageMobileDot',
    'athletePhotoImage',
    'Diagnóstico público aprovado',
]
for marker in required_status:
    if marker not in status:
        raise SystemExit(f'Marcador ausente no status: {marker}')
if 'WC26_GLOBAL_BACKGROUND_SCRIPT' in status:
    raise SystemExit('Carregador global duplicado ainda presente em status.html.')

# Extrair JavaScript inline para validação com node --check.
for html_file in ['index.html', 'status.html', 'pagina_encerramento.html']:
    html = read(html_file)
    scripts = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', html, flags=re.S | re.I)
    Path('/tmp/' + html_file + '.js').write_text('\n'.join(scripts), encoding='utf-8')
