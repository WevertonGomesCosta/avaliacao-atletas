#!/usr/bin/env python3
from pathlib import Path
import re

path = Path('index.html')
text = path.read_text(encoding='utf-8')


def replace_once(old: str, new: str, label: str) -> None:
    global text
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{label}: esperado 1 trecho, encontrado {count}')
    text = text.replace(old, new, 1)


# Retry curto apenas para leituras públicas iniciais.
replace_once(
    """  async function waitForRequestResult(requestId, timeoutMs = 60000) {
""",
    """  async function apiGetWithRetry(params, retries = 2, baseDelayMs = 700) {
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await apiGet(params);
      } catch (err) {
        lastError = err;
        if (err && err.isBackendResponse) break;
        if (attempt < retries) await wait(baseDelayMs * Math.pow(2, attempt));
      }
    }

    throw lastError || new Error('Falha ao consultar o Apps Script.');
  }

  async function waitForRequestResult(requestId, timeoutMs = 60000) {
""",
    'helper de retry para GET público',
)

# Versão divergente vira aviso operacional; não impede carregar atletas/assets.
old_block = """  function blockIncompatibleBackend(result) {
    backendCompatibility = 'incompatible';
    const actualRound = result && result.rodada ? result.rodada : 'ausente';
    const actualVersion = result && result.versao ? result.versao : 'ausente';
    const backendError = result && result.error ? ` Erro retornado: ${result.error}.` : '';
    const alert = document.getElementById('configAlert');
    if (alert) {
      alert.textContent = `Sistema temporariamente indisponível: backend incompatível. Rodada recebida: ${actualRound}; versão recebida: ${actualVersion}; versão esperada: ${EXPECTED_BACKEND_VERSION}.${backendError}`;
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
"""
new_block = """  function reportBackendCompatibilityIssue(result) {
    backendCompatibility = 'incompatible';
    const actualRound = result && result.rodada ? result.rodada : 'ausente';
    const actualVersion = result && result.versao ? result.versao : 'ausente';
    const backendError = result && result.error ? ` Erro retornado: ${result.error}.` : '';
    const alert = document.getElementById('configAlert');
    if (alert) {
      alert.textContent = `Aviso de versão: rodada recebida ${actualRound}; versão recebida ${actualVersion}; versão esperada ${EXPECTED_BACKEND_VERSION}.${backendError} O carregamento público continuará para permitir diagnóstico e evitar indisponibilidade total.`;
      alert.classList.remove('hidden');
    }
    showToast('A versão do servidor diverge da página. Atletas e imagens continuarão sendo carregados para diagnóstico.', 'warning', 8000);
  }
"""
replace_once(old_block, new_block, 'aviso não bloqueante de versão')

text = text.replace("const result = await apiGet('ping=1');", "const result = await apiGetWithRetry('ping=1', 1);")
text = text.replace('blockIncompatibleBackend(result || {});', 'reportBackendCompatibilityIssue(result || {});')
text = text.replace("blockIncompatibleBackend(err.responsePayload || { error:err.message || 'Resposta de erro do backend.' });", "reportBackendCompatibilityIssue(err.responsePayload || { error:err.message || 'Resposta de erro do backend.' });")

# Backgrounds e atletas recebem retry limitado.
text = text.replace(
    "const primary = await apiGet(`background=${encodeURIComponent(primaryFile)}&size=${encodeURIComponent(size)}`);",
    "const primary = await apiGetWithRetry(`background=${encodeURIComponent(primaryFile)}&size=${encodeURIComponent(size)}`, 2);",
)
text = text.replace(
    "const fallback = await apiGet(`background=${encodeURIComponent(fallbackFile)}&size=${encodeURIComponent(fallbackSize)}`);",
    "const fallback = await apiGetWithRetry(`background=${encodeURIComponent(fallbackFile)}&size=${encodeURIComponent(fallbackSize)}`, 1);",
)
text = text.replace("const result = await apiGet('athletes=1');", "const result = await apiGetWithRetry('athletes=1', 2);")
text = text.replace("      if (backendCompatibility === 'incompatible') return;\n", '')

# Fundo global sempre contínuo: imagem repetida verticalmente em desktop e mobile.
old_page = """    document.body.classList.remove('mobile-bg-fallback');

    if (mobile) {
      const url = cssBackgroundUrl(backgroundUrl);
      const isMobileAsset = result.file === PAGE_BACKGROUND_MOBILE_FILE && result.source === 'primary';

      document.body.style.backgroundImage = [
        'linear-gradient(180deg, rgba(248,250,252,.20) 0%, rgba(248,250,252,.48) 48%, rgba(248,250,252,.86) 100%)',
        url
      ].join(', ');
      document.body.style.backgroundPosition = 'center top, center top';
      document.body.style.backgroundSize = isMobileAsset ? '100% 100%, 100% auto' : '100% 100%, cover';
      document.body.style.backgroundRepeat = isMobileAsset ? 'no-repeat, repeat-y' : 'no-repeat, no-repeat';
      document.body.style.backgroundAttachment = 'scroll, scroll';
    } else {
      document.body.style.backgroundImage = `linear-gradient(rgba(248,250,252,.70), rgba(248,250,252,.88)), ${cssBackgroundUrl(backgroundUrl)}`;
      document.body.style.backgroundPosition = 'center top';
      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundRepeat = 'no-repeat';
      document.body.style.backgroundAttachment = 'fixed';
    }

    document.body.style.backgroundColor = '#f3f4f6';
"""
new_page = """    document.body.classList.remove('mobile-bg-fallback');

    const url = cssBackgroundUrl(backgroundUrl);
    const overlay = mobile
      ? 'linear-gradient(180deg, rgba(248,250,252,.20) 0%, rgba(248,250,252,.48) 48%, rgba(248,250,252,.86) 100%)'
      : 'linear-gradient(180deg, rgba(248,250,252,.46) 0%, rgba(248,250,252,.68) 48%, rgba(248,250,252,.86) 100%)';

    document.body.style.backgroundImage = [overlay, url].join(', ');
    document.body.style.backgroundPosition = 'center top, center top';
    document.body.style.backgroundSize = '100% 100%, 100% auto';
    document.body.style.backgroundRepeat = 'no-repeat, repeat-y';
    document.body.style.backgroundAttachment = 'scroll, scroll';
    document.body.style.backgroundColor = '#f3f4f6';
"""
replace_once(old_page, new_page, 'background global contínuo')

# Inicialização explícita, concorrente e independente de falhas individuais.
old_init = """  checkBackendVersion();
  loadPageBackground();
  loadHeroBackground();
  loadAthletes();
  setupFixedVotingOffsets();
"""
new_init = """  async function initializePublicPage() {
    setupFixedVotingOffsets();

    const tasks = [
      checkBackendVersion(),
      loadPageBackground(),
      loadHeroBackground(),
      loadAthletes()
    ];

    const results = await Promise.allSettled(tasks);
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        console.error(`[Inicialização pública] Falha na tarefa ${index + 1}:`, result.reason);
      }
    });
  }

  initializePublicPage();
"""
replace_once(old_init, new_init, 'inicialização pública isolada')

path.write_text(text, encoding='utf-8', newline='\n')

required = [
    'async function apiGetWithRetry(params, retries = 2, baseDelayMs = 700)',
    'function reportBackendCompatibilityIssue(result)',
    "apiGetWithRetry('athletes=1', 2)",
    "backgroundRepeat = 'no-repeat, repeat-y'",
    'async function initializePublicPage()',
    'Promise.allSettled(tasks)',
]
for marker in required:
    if marker not in text:
        raise SystemExit(f'Marcador ausente: {marker}')

for forbidden in [
    'function blockIncompatibleBackend(result)',
    "if (backendCompatibility === 'incompatible') return;",
    "document.body.style.backgroundRepeat = 'no-repeat';",
]:
    if forbidden in text:
        raise SystemExit(f'Trecho antigo ainda presente: {forbidden}')

scripts = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', text, flags=re.S | re.I)
Path('/tmp/index-public-loading.js').write_text('\n'.join(scripts), encoding='utf-8')
