from pathlib import Path

path = Path('index.html')
text = path.read_text(encoding='utf-8')

css = '''

    /* Correção mobile — barra de filtros sempre acima dos cards */
    @media (max-width: 768px) {
      #listWrapper {
        overflow: visible !important;
        padding-left: .75rem;
        padding-right: .75rem;
      }

      #athleteFilterBar {
        position: sticky !important;
        top: calc(env(safe-area-inset-top, 0px) + 118px) !important;
        z-index: 80 !important;
        margin-bottom: 1rem !important;
        background: rgba(255,255,255,.96) !important;
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        box-shadow: 0 14px 30px rgba(15,23,42,.18) !important;
      }

      #playersSection,
      #goalkeepersSection {
        position: relative;
        z-index: 1;
        overflow: visible !important;
      }

      #playersList,
      #goalkeepersList,
      .athlete-card {
        position: relative;
        z-index: 1;
      }
    }
'''

if 'Correção mobile — barra de filtros sempre acima dos cards' not in text:
    text = text.replace('    .athlete-photo-large { border-color:var(--br-yellow)!important; }\n  </style>',
                        '    .athlete-photo-large { border-color:var(--br-yellow)!important; }' + css + '\n  </style>')

old = '<div class="wc26-card-accent wc26-voting-panel sticky top-[130px] md:top-[140px] z-20 mb-4 rounded-2xl bg-white p-3 shadow border border-gray-100">'
new = '<div id="athleteFilterBar" class="wc26-card-accent wc26-voting-panel sticky top-[130px] md:top-[140px] z-20 mb-4 rounded-2xl bg-white p-3 shadow border border-gray-100">'
text = text.replace(old, new)

path.write_text(text, encoding='utf-8')
