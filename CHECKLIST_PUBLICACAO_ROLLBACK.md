# ✅ Checklist de Publicação e Rollback (index.html + Apps Script)

## 1) Pré-publicação (local)
- [ ] Atualizar `index.html` com a URL correta em `APPS_SCRIPT_URL`.
- [ ] Garantir que não há erros de diff/whitespace:
  - `git diff --check`
- [ ] Revisar rapidamente os pontos críticos no frontend:
  - salvar rascunho;
  - restaurar rascunho;
  - abrir revisão final;
  - confirmar envio.

## 2) Publicação do Apps Script
- [ ] Colar o conteúdo de `APPS_SCRIPT_REVISADO.gs` no editor do Apps Script da planilha.
- [ ] **Implantar > Nova implantação > Aplicativo da Web**.
- [ ] Executar como: **você**.
- [ ] Quem tem acesso: **Qualquer pessoa** (ou política definida pelo projeto).
- [ ] Copiar URL gerada do `/exec`.

## 3) Publicação do frontend
- [ ] Atualizar `APPS_SCRIPT_URL` com a URL recém-publicada do Apps Script.
- [ ] Publicar `index.html` (GitHub Pages / Netlify / Vercel / hospedagem atual).
- [ ] Fazer hard refresh no navegador (Ctrl+F5 / limpar cache).

## 4) Smoke test pós-publicação (2–3 min)
- [ ] Abrir a página e selecionar avaliador.
- [ ] Confirmar que o modal de identidade abre normalmente.
- [ ] Alterar 1–2 cards e validar:
  - [ ] auto-save de rascunho;
  - [ ] botão "Salvar rascunho";
  - [ ] sem erro `Failed to fetch`.
- [ ] Clicar em "Finalizar Avaliação":
  - [ ] modal de revisão abre;
  - [ ] "Confirmar e Enviar" conclui sem erro.
- [ ] Validar na planilha:
  - [ ] aba `Controle` recebeu linha;
  - [ ] aba `Respostas` recebeu votos;
  - [ ] aba `Ranking` atualizou.

## 5) Plano de rollback rápido

### Rollback do Apps Script
1. Abrir Apps Script > **Implantações**.
2. Selecionar implantação anterior estável.
3. Reativar versão anterior (ou criar nova implantação apontando para versão estável).
4. Testar `?count=1` na URL do `/exec`.

### Rollback do frontend
1. Voltar para o commit/tag estável no repositório.
2. Republicar (ou redeploy automático da versão anterior).
3. Hard refresh no cliente.

## 6) Diagnóstico rápido (quando algo quebrar)
- `Failed to fetch`:
  - checar URL do Apps Script;
  - checar permissões da implantação;
  - checar se endpoint `/exec` está ativo.
- Modal de revisão não abre:
  - abrir console do navegador e verificar erro JS.
- Rascunho não salva:
  - testar rede;
  - validar retorno JSON do Apps Script.

## 7) Comandos úteis
- `git diff --check`
- `git status --short`
- `rg -n "APPS_SCRIPT_URL|saveDraftWithRetry|executeSubmit|showSummaryModal" index.html`
