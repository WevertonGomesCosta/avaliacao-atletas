from pathlib import Path

for path in [
    Path('.github/workflows/validate-etapa2-pr.yml'),
    Path('.github/workflows/validate-etapa2-pr-v2.yml'),
    Path('.github/workflows/publish-etapa2-clean-branch.yml'),
    Path('.github/workflows/publish-etapa2-clean-branch-v2.yml'),
]:
    if path.exists():
        path.unlink()
