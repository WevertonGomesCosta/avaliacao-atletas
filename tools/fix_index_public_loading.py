#!/usr/bin/env python3
from pathlib import Path
import re

path = Path('index.html')
text = path.read_text(encoding='utf-8')


def sub_once(pattern: str, replacement: str, label: str, flags: int = 0) -> None:
    global text
    text, count = re.subn(pattern, replacement, text, count=1, flags=flags)
    if count != 1:
        raise SystemExit(f'{label}: esperado 1 trecho, encontrado {count}')


# 1. Retry curto para leituras públicas iniciais.
if 'async function apiGetWithRetry(params, retries = 2, baseDelayMs = 700)' not in text:
    sub_once(
        r"(\n\s*async function waitForRequestResult\(requestId, timeoutMs = 60000\) \{)",
        """

  async function apiGetWithRetry(params, retries = 2, baseDelayMs = 700) {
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
\1""",
        'inserção de apiGetWithRetry',
    )

# 2. Incompatibilidade de versão vira aviso, sem bloquear atletas e imagens.
if 'function reportBackendCompatibilityIssue(result)' not in text:
    sub_once(
        r"\n\s*function blockIncompatibleBackend\(result\) \{.*?\n\s*\}\n\n\s*async function checkBackendVersion\(\)",
        """

  function reportBackendCompatibilityIssue(result) {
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

  async function checkBackendVersion()""",
        'substituição do bloqueio de versão',
        flags=re.S,
    )

text = text.replace("const result = await apiGet('ping=1');", "const result = await apiGetWithRetry('ping=1', 1);")
text = text.replace('blockIncompatibleBackend(', 'reportBackendCompatibilityIssue(')

# 3. Retry limitado em backgrounds e atletas.
text = text.replace(
    "const primary = await apiGet(`background=${encodeURIComponent(primaryFile)}&size=${encodeURIComponent(size)}`);",
    "const primary = await apiGetWithRetry(`background=${encodeURIComponent(primaryFile)}&size=${encodeURIComponent(size)}`, 2);",
)
text = text.replace(
    "const fallback = await apiGet(`background=${encodeURIComponent(fallbackFile)}&size=${encodeURIComponent(fallbackSize)}`);",
    "const fallback = await apiGetWithRetry(`background=${encodeURIComponent(fallbackFile)}&size=${encodeURIComponent(fallbackSize)}`, 1);",
)
text = text.replace("const result = await apiGet('athletes=1');", "const result = await apiGetWithRetry('athletes=1', 2);")
text = re.sub(r"\n\s*if \(backendCompatibility === 'incompatible'\) return;", '', text)

# 4. Fundo global contínuo, repetido verticalmente em desktop e mobile.
new_page_loader = r'''
  async function loadPageBackground() {
    const mobile = isMobileViewport();
    const primary = mobile ? PAGE_BACKGROUND_MOBILE_FILE : PAGE_BACKGROUND_FILE;
    const fallback = mobile ? PAGE_BACKGROUND_FILE : '';
    const result = await resolveBackgroundUrl(primary, fallback, mobile ? 'w1200' : 'w2000', {
      context: 'background geral',
      expectedMobileFile: mobile ? PAGE_BACKGROUND_MOBILE_FILE : '',
      fallbackSize: mobile ? 'w1600' : 'w2000'
    });

    const backgroundUrl = result.url;

    if (!backgroundUrl) {
      document.body.classList.toggle('mobile-bg-fallback', mobile);
      document.body.style.backgroundImage = '';
      document.body.style.backgroundPosition = '';
      document.body.style.backgroundSize = '';
      document.body.style.backgroundRepeat = '';
      document.body.style.backgroundAttachment = '';
      return;
    }

    document.body.classList.remove('mobile-bg-fallback');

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
  }


  async function loadHeroBackground()'''
sub_once(
    r"\n\s*async function loadPageBackground\(\) \{.*?\n\s*async function loadHeroBackground\(\)",
    new_page_loader,
    'substituição do carregador de background global',
    flags=re.S,
)

# 5. Inicialização independente: uma falha não cancela as demais tarefas.
new_init = r'''
  async function initializePublicPage() {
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
'''
sub_once(
    r"\n\s*checkBackendVersion\(\);\s*\n\s*loadPageBackground\(\);\s*\n\s*loadHeroBackground\(\);\s*\n\s*loadAthletes\(\);\s*\n\s*setupFixedVotingOffsets\(\);\s*\n",
    new_init,
    'substituição da inicialização pública',
)

path.write_text(text, encoding='utf-8', newline='\n')

required = [
    'async function apiGetWithRetry(params, retries = 2, baseDelayMs = 700)',
    'function reportBackendCompatibilityIssue(result)',
    "apiGetWithRetry('athletes=1', 2)",
    "document.body.style.backgroundRepeat = 'no-repeat, repeat-y'",
    'async function initializePublicPage()',
    'Promise.allSettled(tasks)',
]
for marker in required:
    if marker not in text:
        raise SystemExit(f'Marcador ausente: {marker}')

for forbidden in [
    'function blockIncompatibleBackend(result)',
    "if (backendCompatibility === 'incompatible') return;",
]:
    if forbidden in text:
        raise SystemExit(f'Trecho antigo ainda presente: {forbidden}')

scripts = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', text, flags=re.S | re.I)
Path('/tmp/index-public-loading.js').write_text('\n'.join(scripts), encoding='utf-8')
