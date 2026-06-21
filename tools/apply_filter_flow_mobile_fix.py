from pathlib import Path
import re

path = Path('index.html')
text = path.read_text(encoding='utf-8')
original = text

old_layout = '''      <div id="filterWrapper">
        <div class="filter-inner max-w-4xl mx-auto">
          <div id="athleteFilterBar" class="wc26-card-accent wc26-voting-panel rounded-2xl bg-white p-3 shadow border border-gray-100">
            <input id="searchAthlete" oninput="filterAthletes()" type="text" placeholder="Buscar atleta..." class="w-full rounded-xl border-2 border-gray-200 p-3 text-sm font-semibold outline-none focus:border-blue-500">
            <div class="mt-3 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              <button class="filter-btn rounded-full bg-blue-600 text-white px-5 py-2 text-[10px] font-black whitespace-nowrap" data-filter="TODOS" onclick="setFilter('TODOS')">📋 TODOS</button>
              <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="D" onclick="setFilter('D')">🛡️ DEFESA</button>
              <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="M" onclick="setFilter('M')">🧠 MEIO</button>
              <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="A" onclick="setFilter('A')">⚡ ATAQUE</button>
              <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="G" onclick="setFilter('G')">🧤 GOLEIROS</button>
            </div>
            <p class="mt-2 text-[11px] text-gray-400 text-center">Os filtros por posição só exibem atletas após a posição ser definida pelo avaliador.</p>
          </div>
        </div>
      </div>

      <div id="listWrapper" class="pt-0 md:pt-0">
'''

new_layout = '''      <div id="listWrapper" class="pt-0 md:pt-0">
        <div id="filterWrapper" class="mb-4">
          <div class="filter-inner max-w-4xl mx-auto">
            <div id="athleteFilterBar" class="wc26-card-accent wc26-voting-panel rounded-2xl bg-white p-3 shadow border border-gray-100">
              <input id="searchAthlete" oninput="filterAthletes()" type="text" placeholder="Buscar atleta..." class="w-full rounded-xl border-2 border-gray-200 p-3 text-sm font-semibold outline-none focus:border-blue-500">
              <div class="mt-3 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                <button class="filter-btn rounded-full bg-blue-600 text-white px-5 py-2 text-[10px] font-black whitespace-nowrap" data-filter="TODOS" onclick="setFilter('TODOS')">📋 TODOS</button>
                <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="D" onclick="setFilter('D')">🛡️ DEFESA</button>
                <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="M" onclick="setFilter('M')">🧠 MEIO</button>
                <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="A" onclick="setFilter('A')">⚡ ATAQUE</button>
                <button class="filter-btn rounded-full bg-white text-gray-500 px-5 py-2 text-[10px] font-black border whitespace-nowrap" data-filter="G" onclick="setFilter('G')">🧤 GOLEIROS</button>
              </div>
              <p class="mt-2 text-[11px] text-gray-400 text-center">Os filtros por posição só exibem atletas após a posição ser definida pelo avaliador.</p>
            </div>
          </div>
        </div>
'''

if old_layout not in text:
    raise RuntimeError('Bloco HTML atual do filtro não foi localizado.')
text = text.replace(old_layout, new_layout, 1)

old_position_css = '''    #filterWrapper {
      position:fixed;
      top:calc(var(--header-h) + var(--draft-h));
      left:0;
      right:0;
      z-index:60;
      padding:0 1rem;
      pointer-events:none;
    }

    #filterWrapper > .filter-inner {
      pointer-events:auto;
    }

    #athleteFilterBar {
      background:#fff!important;
      border:1px solid rgba(229,231,235,.95)!important;
      margin:0!important;
    }

    #listWrapper {
      padding-top:calc(var(--header-h) + var(--draft-h) + var(--filter-h) + 18px);
      margin-top:0;
      overflow:visible;
    }
'''

new_position_css = '''    #filterWrapper {
      position:relative;
      z-index:2;
      width:100%;
      margin:0 0 1rem;
    }

    #filterWrapper > .filter-inner {
      width:100%;
      max-width:100%;
    }

    #athleteFilterBar {
      background:#fff!important;
      border:1px solid rgba(229,231,235,.95)!important;
      margin:0!important;
    }

    #listWrapper {
      padding-top:calc(var(--header-h) + var(--draft-h) + 18px);
      margin-top:0;
      overflow:visible;
    }
'''

if old_position_css not in text:
    raise RuntimeError('Contrato CSS de posicionamento atual não foi localizado.')
text = text.replace(old_position_css, new_position_css, 1)

old_desktop_padding = '''    @media (min-width:768px) {
      #filterWrapper {
        padding-left:2rem;
        padding-right:2rem;
      }
    }
'''
new_desktop_padding = '''    @media (min-width:768px) {
      #filterWrapper {
        margin-bottom:1rem;
      }
    }
'''
if old_desktop_padding not in text:
    raise RuntimeError('Ajuste desktop antigo do filtro não foi localizado.')
text = text.replace(old_desktop_padding, new_desktop_padding, 1)

mobile_pattern = re.compile(
    r'''      #filterWrapper \{\n'''
    r'''        width:100vw;\n'''
    r'''        max-width:100vw;\n'''
    r'''        padding-left:1rem;\n'''
    r'''        padding-right:1rem;\n'''
    r'''      \}\n\n'''
    r'''      #filterWrapper > \.filter-inner \{\n'''
    r'''        width:100%;\n'''
    r'''        max-width:100%;\n'''
    r'''      \}\n\n'''
    r'''      #athleteFilterBar \{\n'''
    r'''        width:100%;\n'''
    r'''        max-width:100%;\n'''
    r'''        border-radius:1\.15rem!important;\n'''
    r'''        padding:\.7rem!important;\n'''
    r'''      \}\n\n'''
    r'''      #athleteFilterBar input \{\n'''
    r'''        font-size:14px!important;\n'''
    r'''        padding-top:\.7rem!important;\n'''
    r'''        padding-bottom:\.7rem!important;\n'''
    r'''      \}\n\n'''
    r'''      #athleteFilterBar > div\.mt-3 \{\n'''
    r'''        display:grid!important;\n'''
    r'''        grid-template-columns:repeat\(2,minmax\(0,1fr\)\);\n'''
    r'''        gap:\.5rem!important;\n'''
    r'''        overflow-x:visible!important;\n'''
    r'''        padding-bottom:0!important;\n'''
    r'''      \}\n\n'''
    r'''      #athleteFilterBar \.filter-btn \{\n'''
    r'''        width:100%;\n'''
    r'''        min-width:0;\n'''
    r'''        justify-content:center;\n'''
    r'''        padding:\.55rem \.45rem!important;\n'''
    r'''        font-size:10px!important;\n'''
    r'''        line-height:1\.1;\n'''
    r'''      \}\n\n'''
    r'''      #athleteFilterBar \.filter-btn\[data-filter="TODOS"\] \{\n'''
    r'''        grid-column:1 / -1;\n'''
    r'''      \}\n\n'''
    r'''      #athleteFilterBar p \{\n'''
    r'''        margin-top:\.55rem!important;\n'''
    r'''        font-size:10px!important;\n'''
    r'''        line-height:1\.2;\n'''
    r'''      \}\n'''
)

new_mobile_css = '''      #filterWrapper {
        width:100%;
        max-width:100%;
        margin-bottom:.75rem;
      }

      #filterWrapper > .filter-inner {
        width:100%;
        max-width:100%;
      }

      #athleteFilterBar {
        width:100%;
        max-width:100%;
        border-radius:1rem!important;
        padding:.55rem!important;
      }

      #athleteFilterBar input {
        min-height:40px;
        font-size:13px!important;
        line-height:1.1;
        padding:.55rem .7rem!important;
        border-width:1px!important;
      }

      #athleteFilterBar > div.mt-3 {
        display:flex!important;
        flex-wrap:nowrap!important;
        gap:.4rem!important;
        margin-top:.5rem!important;
        overflow-x:auto!important;
        padding-bottom:.1rem!important;
        scroll-snap-type:x proximity;
      }

      #athleteFilterBar .filter-btn {
        flex:0 0 auto;
        width:auto;
        min-width:max-content;
        justify-content:center;
        padding:.45rem .7rem!important;
        font-size:9px!important;
        line-height:1;
        scroll-snap-align:start;
      }

      #athleteFilterBar .filter-btn[data-filter="TODOS"] {
        grid-column:auto;
      }

      #athleteFilterBar p {
        display:none!important;
      }
'''

text, count = mobile_pattern.subn(new_mobile_css, text, count=1)
if count != 1:
    raise RuntimeError('Contrato CSS mobile atual do filtro não foi localizado.')

old_offset_function = '''  function refreshFixedVotingOffsets() {
    const header = document.getElementById('evaluatorHeader');
    const draft = document.getElementById('draftBar');
    const filter = document.getElementById('filterWrapper');

    if (!header || !draft || !filter) return;

    const headerH = Math.ceil(header.getBoundingClientRect().height || header.offsetHeight || 0);
    const draftVisible = !draft.classList.contains('hidden');
    const draftH = draftVisible ? Math.ceil(draft.getBoundingClientRect().height || draft.offsetHeight || 0) : 0;
    const filterH = Math.ceil(filter.getBoundingClientRect().height || filter.offsetHeight || 0);
    const chromeOffset = headerH + draftH + filterH + 18;

    document.documentElement.style.setProperty('--header-h', `${headerH}px`);
    document.documentElement.style.setProperty('--draft-h', `${draftH}px`);
    document.documentElement.style.setProperty('--filter-h', `${filterH}px`);
    document.documentElement.style.setProperty('--chrome-offset', `${chromeOffset}px`);
  }
'''

new_offset_function = '''  function refreshFixedVotingOffsets() {
    const header = document.getElementById('evaluatorHeader');
    const draft = document.getElementById('draftBar');

    if (!header || !draft) return;

    const headerH = Math.ceil(header.getBoundingClientRect().height || header.offsetHeight || 0);
    const draftVisible = !draft.classList.contains('hidden');
    const draftH = draftVisible ? Math.ceil(draft.getBoundingClientRect().height || draft.offsetHeight || 0) : 0;
    const chromeOffset = headerH + draftH + 18;

    document.documentElement.style.setProperty('--header-h', `${headerH}px`);
    document.documentElement.style.setProperty('--draft-h', `${draftH}px`);
    document.documentElement.style.setProperty('--chrome-offset', `${chromeOffset}px`);
  }
'''

if old_offset_function not in text:
    raise RuntimeError('Função de offsets atual não foi localizada.')
text = text.replace(old_offset_function, new_offset_function, 1)

text = text.replace(
    "      ['evaluatorHeader', 'draftBar', 'filterWrapper'].forEach(id => {",
    "      ['evaluatorHeader', 'draftBar'].forEach(id => {",
    1,
)
text = text.replace(
    "    ['step2', 'evaluatorHeader', 'draftBar', 'filterWrapper', 'listWrapper'].forEach(id => {",
    "    ['step2', 'evaluatorHeader', 'draftBar', 'listWrapper'].forEach(id => {",
    1,
)

if text == original:
    raise RuntimeError('Nenhuma alteração foi aplicada.')

path.write_text(text, encoding='utf-8')
print('Filtro reposicionado no fluxo e compactado para mobile.')
