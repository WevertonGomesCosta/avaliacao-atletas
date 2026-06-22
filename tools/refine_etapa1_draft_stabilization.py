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


replace_once(
    """  let draftAutoSavePaused = false;
  let lastDraftSaveError = '';
  const DRAFT_RETRY_DELAYS_MS = [5000, 15000, 45000, 120000];
""",
    """  let draftAutoSavePaused = false;
  const DRAFT_RETRY_DELAYS_MS = [5000, 15000, 45000, 120000];
""",
    'remoção de estado não consumido'
)

replace_once(
    """    draftConsecutiveFailures = 0;
    draftAutoSavePaused = false;
    lastDraftSaveError = '';
""",
    """    draftConsecutiveFailures = 0;
    draftAutoSavePaused = false;
""",
    'reset do retry'
)

replace_once(
    """    lastDraftSaveError = lastError;
    draftConsecutiveFailures += 1;
""",
    """    draftConsecutiveFailures += 1;
""",
    'registro de falha'
)

replace_once(
    """      pauseDraftAutoSave('💾 Sessão expirada — entre novamente para salvar');
      showToast('Sua sessão expirou. As alterações permanecem nesta tela, mas é necessário entrar novamente para salvá-las.', 'warning', 7500);
""",
    """      pauseDraftAutoSave('💾 Sessão expirada — recarregue para entrar novamente');
      showToast('Sua sessão expirou. As alterações permanecem nesta tela. Recarregue a página e entre novamente para continuar.', 'warning', 7500);
""",
    'orientação de sessão expirada'
)

replace_once(
    """  window.saveDraftManual = async () => {
    if (!sessionToken) { showToast('Sessão expirada. Faça login novamente.', 'warning'); return; }
""",
    """  window.saveDraftManual = async () => {
    if (!sessionToken) { showToast('Sessão expirada. Recarregue a página e entre novamente.', 'warning'); return; }
""",
    'orientação do salvamento manual'
)

replace_once(
    """      clearTimeout(draftSaveTimer);
      draftSaveTimer = null;
      if (draftSaveInFlight) await draftSaveInFlight;
""",
    """      clearTimeout(draftSaveTimer);
      draftSaveTimer = null;
      clearDraftRetryTimer();
      if (draftSaveInFlight) await draftSaveInFlight;
""",
    'cancelamento do retry antes do envio final'
)

path.write_text(text, encoding='utf-8', newline='\n')

required = [
    'clearDraftRetryTimer();\n      if (draftSaveInFlight) await draftSaveInFlight;',
    'Sessão expirada — recarregue para entrar novamente',
    'DRAFT_RETRY_DELAYS_MS = [5000, 15000, 45000, 120000]',
]
for marker in required:
    if marker not in text:
        raise SystemExit(f'Marcador ausente: {marker}')
if 'lastDraftSaveError' in text:
    raise SystemExit('Estado não consumido ainda presente.')

inline = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', text, flags=re.S | re.I)
Path('/tmp/index-inline.js').write_text('\n'.join(inline), encoding='utf-8')
