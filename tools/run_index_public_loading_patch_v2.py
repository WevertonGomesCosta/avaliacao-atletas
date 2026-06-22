#!/usr/bin/env python3
from pathlib import Path
import runpy

patch_path = Path('/tmp/fix_index_public_loading.py')
text = patch_path.read_text(encoding='utf-8')
old = r'''    r"\n\s*checkBackendVersion\(\);\s*\n\s*loadPageBackground\(\);\s*\n\s*loadHeroBackground\(\);\s*\n\s*loadAthletes\(\);\s*\n\s*setupFixedVotingOffsets\(\);\s*\n",'''
new = r'''    r"\s*checkBackendVersion\(\);\s*loadPageBackground\(\);\s*loadHeroBackground\(\);\s*loadAthletes\(\);\s*setupFixedVotingOffsets\(\);",'''
if text.count(old) != 1:
    raise SystemExit(f'Expressão antiga da inicialização não localizada: {text.count(old)}')
patch_path.write_text(text.replace(old, new, 1), encoding='utf-8')
runpy.run_path(str(patch_path), run_name='__main__')
