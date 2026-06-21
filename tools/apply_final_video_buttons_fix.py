from pathlib import Path

path = Path('index.html')
text = path.read_text(encoding='utf-8')

old_html = '''    <div class="mt-6 overflow-hidden rounded-2xl border-4 border-yellow-300 bg-black shadow-2xl">
      <div class="relative w-full" style="aspect-ratio:16/9;">
        <iframe
          id="finalVideoFrame"
          class="absolute inset-0 h-full w-full"
          src=""
          title="Mensagem final da avaliação"
          loading="lazy"
          referrerpolicy="strict-origin-when-cross-origin"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowfullscreen>
        </iframe>
      </div>
    </div>

    <h2 id="finalVideoTitle" class="mt-4 text-sm md:text-base font-black text-gray-800 leading-snug"></h2>
    <a
      id="finalVideoLink"
      href="#"
      target="_blank"
      rel="noopener noreferrer"
      class="mt-4 inline-flex items-center justify-center gap-2 rounded-full bg-blue-600 px-5 py-3 text-xs md:text-sm font-black text-white shadow-lg transition hover:bg-blue-700 active:scale-95">
      ▶ Assistir no YouTube
    </a>'''

new_html = '''    <p class="mt-5 text-xs md:text-sm font-bold text-gray-500">Escolha um vídeo para continuar no clima da Seleção:</p>
    <div id="finalVideoButtons" class="mt-4 grid gap-3"></div>'''

if old_html not in text:
    raise RuntimeError('Bloco atual do player final não foi localizado.')
text = text.replace(old_html, new_html, 1)

old_function = '''  function loadFinalVideo() {
    const frame = document.getElementById('finalVideoFrame');
    const title = document.getElementById('finalVideoTitle');
    const link = document.getElementById('finalVideoLink');
    if (!frame || !title || !link || !FINAL_VIDEOS.length) return;

    const selected = FINAL_VIDEOS[Math.floor(Math.random() * FINAL_VIDEOS.length)];
    frame.src = `https://www.youtube-nocookie.com/embed/${selected.id}?rel=0&modestbranding=1&playsinline=1`;
    frame.title = selected.title;
    title.innerText = selected.title;
    link.href = `https://www.youtube.com/watch?v=${selected.id}`;
  }'''

new_function = '''  function loadFinalVideo() {
    const container = document.getElementById('finalVideoButtons');
    if (!container || !FINAL_VIDEOS.length) return;

    container.innerHTML = FINAL_VIDEOS.map((video, index) => `
      <a
        href="https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}"
        target="_blank"
        rel="noopener noreferrer"
        class="flex w-full items-center gap-3 rounded-2xl border border-blue-200 bg-blue-600 px-4 py-3 text-left text-white shadow-lg transition hover:bg-blue-700 active:scale-[.99]"
        aria-label="Abrir vídeo ${index + 1} no YouTube: ${escapeAttr(video.title)}">
        <span class="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-white/20 text-base">▶</span>
        <span class="text-xs md:text-sm font-black leading-snug">${escapeHtml(video.title)}</span>
      </a>
    `).join('');
  }'''

if old_function not in text:
    raise RuntimeError('Função loadFinalVideo atual não foi localizada.')
text = text.replace(old_function, new_function, 1)

path.write_text(text, encoding='utf-8')
print('Player removido e botões dos três vídeos adicionados.')
