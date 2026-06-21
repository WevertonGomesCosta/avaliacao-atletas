from pathlib import Path

path = Path('index.html')
text = path.read_text(encoding='utf-8')
original = text

replacements = {
    '<div id="photoModal" class="fixed inset-0 z-[70]':
        '<div id="photoModal" class="fixed inset-0 z-[90]',
    '<div id="sendingOverlay" class="hidden fixed inset-0 bg-black/70 z-[60]':
        '<div id="sendingOverlay" class="hidden fixed inset-0 bg-black/70 z-[100]',
}

for old, new in replacements.items():
    if old not in text:
        raise RuntimeError(f'Trecho não localizado: {old}')
    text = text.replace(old, new, 1)

if text == original:
    raise RuntimeError('Nenhuma alteração aplicada.')

path.write_text(text, encoding='utf-8')
print('Camadas dos overlays corrigidas.')
