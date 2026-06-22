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
    """  function isSessionExpiredError(message) {
    return /sess[aã]o expirada|token.*inv[aá]lido|token.*expirado/i.test(String(message || ''));
  }
""",
    """  function isSessionInvalidError(message) {
    return /sess[aã]o (?:ausente|expirada|inv[aá]lida|n[aã]o corresponde)|token.*(?:inv[aá]lido|expirado)/i.test(String(message || ''));
  }
""",
    'classificação completa de erro de sessão'
)

replace_once(
    """    let lastError = '';
    let sessionExpired = false;
""",
    """    let lastError = '';
    let sessionInvalid = false;
""",
    'estado de erro de sessão'
)

replace_once(
    """        sessionExpired = isSessionExpiredError(lastError);
        if (sessionExpired) break;
""",
    """        sessionInvalid = isSessionInvalidError(lastError);
        if (sessionInvalid) break;
""",
    'detecção de erro de sessão'
)

replace_once(
    """    if (sessionExpired) {
      sessionToken = '';
      pauseDraftAutoSave('💾 Sessão expirada — alterações pendentes não salvas');
      showToast('Sua sessão expirou. As alterações pendentes desta tela não foram salvas. Recarregue a página e entre novamente para continuar.', 'warning', 7500);
""",
    """    if (sessionInvalid) {
      sessionToken = '';
      pauseDraftAutoSave('💾 Sessão inválida ou expirada — alterações não salvas');
      showToast('Sua sessão ficou inválida ou expirou. As alterações pendentes desta tela não foram salvas. Recarregue a página e entre novamente para continuar.', 'warning', 7500);
""",
    'tratamento de erro de sessão'
)

path.write_text(text, encoding='utf-8', newline='\n')

required = [
    'function isSessionInvalidError(message)',
    'sess[aã]o (?:ausente|expirada|inv[aá]lida|n[aã]o corresponde)',
    'if (sessionInvalid) {',
]
for marker in required:
    if marker not in text:
        raise SystemExit(f'Marcador ausente: {marker}')
if 'isSessionExpiredError' in text or 'sessionExpired' in text:
    raise SystemExit('Classificação antiga de sessão ainda presente.')

inline = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', text, flags=re.S | re.I)
Path('/tmp/index-inline.js').write_text('\n'.join(inline), encoding='utf-8')
