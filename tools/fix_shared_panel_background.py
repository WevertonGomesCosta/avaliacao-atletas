#!/usr/bin/env python3
from pathlib import Path
import re

OLD_VERSION = '2026_2-2026-06-22-diagnostico-v1'
NEW_VERSION = '2026_2-2026-06-22-diagnostico-v2'
VERSIONED_FILES = [
    'APPS_SCRIPT_2026_2.gs',
    'index.html',
    'status.html',
    'pagina_encerramento.html',
    'CHECKLIST_PUBLICACAO_2026_2.md',
    'README.md',
    'CONTRATO_OPERACIONAL_2026_2.md',
    'auditar_repositorio.py',
]


def read(path: str) -> str:
    return Path(path).read_text(encoding='utf-8')


def write(path: str, text: str) -> None:
    Path(path).write_text(text, encoding='utf-8', newline='\n')


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{label}: esperado 1 trecho, encontrado {count}')
    return text.replace(old, new, 1)


# -----------------------------------------------------------------------------
# Versão operacional: a correção precisa ser distinguível da versão anterior.
# -----------------------------------------------------------------------------
for file_name in VERSIONED_FILES:
    text = read(file_name)
    if OLD_VERSION not in text:
        raise SystemExit(f'Versão anterior ausente em {file_name}')
    write(file_name, text.replace(OLD_VERSION, NEW_VERSION))


# -----------------------------------------------------------------------------
# Apps Script: existe somente uma imagem de painel, compartilhada nos dois modos.
# -----------------------------------------------------------------------------
path = 'APPS_SCRIPT_2026_2.gs'
text = read(path)
pattern = re.compile(
    r"\nfunction prepararImagemFundoMobile2026_2\(\) \{.*?\n\}\n\nfunction prepararBackgroundPagina2026_2\(\)",
    re.S,
)
text, count = pattern.subn('\nfunction prepararBackgroundPagina2026_2()', text, count=1)
if count != 1:
    raise SystemExit('Função prepararImagemFundoMobile2026_2 não localizada.')

text = replace_once(
    text,
    """      { name: 'Painel desktop', file: 'churrasco-2025-07.jpg', size: 'w1600' },
      { name: 'Painel mobile', file: 'churrasco-2025-07-mobile.jpg', size: 'w1200' },
""",
    """      { name: 'Painel compartilhado desktop/mobile', file: 'churrasco-2025-07.jpg', size: 'w1600' },
""",
    'assets do painel no diagnóstico',
)
write(path, text)


# -----------------------------------------------------------------------------
# Frontend: preservar exatamente o tratamento visual mobile já existente, mas
# consultar a mesma imagem de paisagem churrasco-2025-07.jpg nos dois modos.
# -----------------------------------------------------------------------------
path = 'index.html'
text = read(path)
text = replace_once(
    text,
    "  const PANEL_BACKGROUND_MOBILE_FILE = 'churrasco-2025-07-mobile.jpg';\n",
    '',
    'constante inexistente do painel mobile',
)
text = replace_once(
    text,
    """    const primary = mobile ? PANEL_BACKGROUND_MOBILE_FILE : PANEL_BACKGROUND_FILE;
    const fallback = mobile ? PANEL_BACKGROUND_FILE : '';
    const result = await resolveBackgroundUrl(primary, fallback, mobile ? 'w1200' : 'w1600', {
    context: 'background do painel',
    fallbackSize: mobile ? 'w1600' : 'w1600'
  });
""",
    """    const result = await resolveBackgroundUrl(PANEL_BACKGROUND_FILE, '', mobile ? 'w1200' : 'w1600', {
      context: 'background do painel compartilhado',
      fallbackSize: mobile ? 'w1200' : 'w1600'
    });
""",
    'carregamento compartilhado do painel',
)
write(path, text)


# -----------------------------------------------------------------------------
# Status público: testar a apresentação desktop e mobile usando o mesmo arquivo.
# -----------------------------------------------------------------------------
path = 'status.html'
text = read(path)
text = replace_once(
    text,
    """          <p>churrasco-2025-07.jpg</p>
          <p>churrasco-2025-07-mobile.jpg</p>
""",
    """          <p>churrasco-2025-07.jpg — painel desktop e mobile</p>
""",
    'lista de arquivos esperados no status',
)
text = replace_once(
    text,
    '<div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">3. Painel mobile</h2><span id="panelMobileDot" class="status-dot warn"></span></div>',
    '<div class="flex items-center justify-between mb-3"><h2 class="font-black text-gray-800">3. Painel mobile — mesma imagem</h2><span id="panelMobileDot" class="status-dot warn"></span></div>',
    'rótulo do painel mobile no status',
)
text = replace_once(
    text,
    "      panelMobile: { file:'churrasco-2025-07-mobile.jpg', size:'w1200' },",
    "      panelMobile: { file:'churrasco-2025-07.jpg', size:'w1200' },",
    'asset mobile compartilhado no status',
)
text = replace_once(
    text,
    "? 'Web App, versão, quatro backgrounds, atletas e foto real foram validados.'",
    "? 'Web App, versão, painel compartilhado nos dois modos, dois fundos globais, atletas e foto real foram validados.'",
    'resumo aprovado do status',
)
write(path, text)


# -----------------------------------------------------------------------------
# Checklist: remover a imagem e a rotina que não existem.
# -----------------------------------------------------------------------------
path = 'CHECKLIST_PUBLICACAO_2026_2.md'
text = read(path)
text = text.replace('- [ ] quatro backgrounds localizados;', '- [ ] imagem compartilhada do painel e os dois fundos globais localizados;')
text = text.replace('prepararImagemFundoMobile2026_2()\n', '')
text = text.replace('- [ ] painel desktop preparado;\n- [ ] painel mobile preparado;', '- [ ] imagem `churrasco-2025-07.jpg` preparada para o painel desktop e mobile;')
text = text.replace('- [ ] as quatro URLs abrem no navegador.', '- [ ] as três URLs únicas abrem no navegador.')
text = text.replace('SEU_WEB_APP/exec?background=churrasco-2025-07-mobile.jpg&callback=teste\n', '')
text = text.replace('- [ ] painel mobile aprovado após carregamento real da imagem;', '- [ ] painel mobile aprovado usando a mesma imagem `churrasco-2025-07.jpg`;')
text = text.replace('execução das quatro rotinas de preparação de imagens', 'execução das três rotinas de preparação de imagens')
write(path, text)


# -----------------------------------------------------------------------------
# Validações estáticas.
# -----------------------------------------------------------------------------
for file_name in VERSIONED_FILES:
    text = read(file_name)
    if OLD_VERSION in text:
        raise SystemExit(f'Versão anterior ainda presente em {file_name}')
    if NEW_VERSION not in text:
        raise SystemExit(f'Versão nova ausente em {file_name}')

for file_name in ['APPS_SCRIPT_2026_2.gs', 'index.html', 'status.html', 'CHECKLIST_PUBLICACAO_2026_2.md']:
    text = read(file_name)
    for forbidden in [
        'churrasco-2025-07-mobile.jpg',
        'prepararImagemFundoMobile2026_2',
        'PANEL_BACKGROUND_MOBILE_FILE',
    ]:
        if forbidden in text:
            raise SystemExit(f'Referência inexistente ainda presente em {file_name}: {forbidden}')

apps = read('APPS_SCRIPT_2026_2.gs')
if "Painel compartilhado desktop/mobile" not in apps:
    raise SystemExit('Diagnóstico não identifica o painel compartilhado.')

index = read('index.html')
if "resolveBackgroundUrl(PANEL_BACKGROUND_FILE, '', mobile ? 'w1200' : 'w1600'" not in index:
    raise SystemExit('Frontend não usa a imagem única do painel nos dois modos.')
if "calc(100% - 18px) auto" not in index:
    raise SystemExit('Tratamento visual mobile anterior foi alterado ou removido.')

status = read('status.html')
if status.count("panelMobile: { file:'churrasco-2025-07.jpg'") != 1:
    raise SystemExit('Status não testa o painel mobile com a imagem compartilhada.')

for html_file in ['index.html', 'status.html', 'pagina_encerramento.html']:
    html = read(html_file)
    scripts = re.findall(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', html, flags=re.S | re.I)
    Path('/tmp/' + html_file + '.shared-panel.js').write_text('\n'.join(scripts), encoding='utf-8')
