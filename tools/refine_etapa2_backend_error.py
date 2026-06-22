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
    """      window[callbackName] = data => {
        cleanup();
        if (data && data.error) reject(new Error(data.error));
        else resolve(data || {});
      };
""",
    """      window[callbackName] = data => {
        cleanup();
        if (data && data.error) {
          const backendError = new Error(data.error);
          backendError.isBackendResponse = true;
          backendError.responsePayload = data;
          reject(backendError);
        } else {
          resolve(data || {});
        }
      };
""",
    'classificação da resposta de erro do backend'
)

replace_once(
    """    const actualVersion = result && result.versao ? result.versao : 'ausente';
    const alert = document.getElementById('configAlert');
    if (alert) {
      alert.textContent = `Sistema temporariamente indisponível: backend incompatível. Rodada recebida: ${actualRound}; versão recebida: ${actualVersion}; versão esperada: ${EXPECTED_BACKEND_VERSION}.`;
""",
    """    const actualVersion = result && result.versao ? result.versao : 'ausente';
    const backendError = result && result.error ? ` Erro retornado: ${result.error}.` : '';
    const alert = document.getElementById('configAlert');
    if (alert) {
      alert.textContent = `Sistema temporariamente indisponível: backend incompatível. Rodada recebida: ${actualRound}; versão recebida: ${actualVersion}; versão esperada: ${EXPECTED_BACKEND_VERSION}.${backendError}`;
""",
    'detalhe visível da incompatibilidade'
)

replace_once(
    """    } catch (err) {
      backendCompatibility = 'unknown';
      console.warn('Não foi possível confirmar a versão operacional. O acesso não será bloqueado por uma falha transitória:', err);
    }
""",
    """    } catch (err) {
      if (err && err.isBackendResponse) {
        console.error('O backend respondeu ao ping com erro e foi considerado incompatível:', err);
        blockIncompatibleBackend(err.responsePayload || { error:err.message || 'Resposta de erro do backend.' });
        return;
      }

      backendCompatibility = 'unknown';
      console.warn('Não foi possível confirmar a versão operacional. O acesso não será bloqueado por uma falha transitória:', err);
    }
""",
    'tratamento distinto para resposta do backend'
)

path.write_text(text, encoding='utf-8', newline='\n')

checklist = Path('CHECKLIST_PUBLICACAO_2026_2.md')
checklist_text = checklist.read_text(encoding='utf-8')
old = """- [ ] falha transitória de rede não bloqueia definitivamente a página;
- [ ] uma resposta válida com rodada ou versão divergente bloqueia a entrada e mostra mensagem visível;
"""
new = """- [ ] falha transitória de rede não bloqueia definitivamente a página;
- [ ] resposta JSONP de erro do backend bloqueia a entrada como incompatibilidade confirmada;
- [ ] uma resposta válida com rodada ou versão divergente bloqueia a entrada e mostra mensagem visível;
"""
if checklist_text.count(old) != 1:
    raise SystemExit('Trecho do checklist não localizado.')
checklist.write_text(checklist_text.replace(old, new, 1), encoding='utf-8', newline='\n')

required = [
    'backendError.isBackendResponse = true',
    'backendError.responsePayload = data',
    'if (err && err.isBackendResponse)',
    'Erro retornado:',
]
for marker in required:
    if marker not in text:
        raise SystemExit(f'Marcador ausente: {marker}')

scripts = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', text, flags=re.S | re.I)
Path('/tmp/index-refined.js').write_text('\n'.join(scripts), encoding='utf-8')
