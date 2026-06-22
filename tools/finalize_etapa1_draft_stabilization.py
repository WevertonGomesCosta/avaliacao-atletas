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
    """    if (draftAutoSavePaused) {
      document.getElementById('draftStatus').innerText = '💾 Salvamento automático pausado — use “Salvar rascunho”';
      return;
    }

    clearDraftRetryTimer();
    document.getElementById('draftStatus').innerText = '💾 Alterações pendentes...';
""",
    """    if (draftAutoSavePaused) {
      document.getElementById('draftStatus').innerText = '💾 Salvamento automático pausado — use “Salvar rascunho”';
      return;
    }

    if (draftConsecutiveFailures > 0) {
      scheduleDraftRetry();
      return;
    }

    clearDraftRetryTimer();
    document.getElementById('draftStatus').innerText = '💾 Alterações pendentes...';
""",
    'preservação do backoff durante novas alterações'
)

replace_once(
    """      pauseDraftAutoSave('💾 Sessão expirada — recarregue para entrar novamente');
      showToast('Sua sessão expirou. As alterações permanecem nesta tela. Recarregue a página e entre novamente para continuar.', 'warning', 7500);
""",
    """      pauseDraftAutoSave('💾 Sessão expirada — alterações pendentes não salvas');
      showToast('Sua sessão expirou. As alterações pendentes desta tela não foram salvas. Recarregue a página e entre novamente para continuar.', 'warning', 7500);
""",
    'mensagem precisa para sessão expirada'
)

replace_once(
    """  window.preSubmitCheck = () => {
    if (!sessionToken) { showToast('Sessão expirada. Faça login novamente.', 'warning'); return; }
""",
    """  window.preSubmitCheck = () => {
    if (!sessionToken) { showToast('Sessão expirada. Recarregue a página e entre novamente.', 'warning'); return; }
""",
    'orientação antes da revisão final'
)

replace_once(
    """  window.executeSubmit = async () => {
    if (!sessionToken) { showToast('Sessão expirada. Faça login novamente.', 'warning'); return; }
""",
    """  window.executeSubmit = async () => {
    if (!sessionToken) { showToast('Sessão expirada. Recarregue a página e entre novamente.', 'warning'); return; }
""",
    'orientação antes do envio final'
)

path.write_text(text, encoding='utf-8', newline='\n')

required = [
    "if (draftConsecutiveFailures > 0) {\n      scheduleDraftRetry();\n      return;\n    }",
    'Sessão expirada — alterações pendentes não salvas',
    'clearDraftRetryTimer();\n      if (draftSaveInFlight) await draftSaveInFlight;',
]
for marker in required:
    if marker not in text:
        raise SystemExit(f'Marcador ausente: {marker}')

if 'saveDraft();\n        }, 0);' in text:
    raise SystemExit('Retry imediato antigo ainda presente.')

inline = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', text, flags=re.S | re.I)
Path('/tmp/index-inline.js').write_text('\n'.join(inline), encoding='utf-8')
