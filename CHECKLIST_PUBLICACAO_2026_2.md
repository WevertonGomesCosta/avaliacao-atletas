# Checklist de publicação — Avaliação de Atletas 2026.2

Use este checklist após qualquer alteração relevante, após atualizar o Google Apps Script e antes de abrir ou encerrar a votação.

Versão operacional esperada:

```text
2026_2-2026-06-19-versionamento
```

## 1. Gate do repositório

- [ ] `main` está atualizada localmente.
- [ ] `index.html` continua sendo a rota ativa.
- [ ] `pagina_avaliacao.html` permanece apenas como legado.
- [ ] `pagina_encerramento.html` está reservada para o encerramento.
- [ ] não existe dependência operacional da aba `Eventos`.
- [ ] `python auditar_repositorio.py` termina sem falhas.
- [ ] `python auditar_repositorio.py --strict` termina sem falhas.

Comandos:

```bash
git checkout main
git pull origin main
python auditar_repositorio.py
python auditar_repositorio.py --strict
```

## 2. Arquivos obrigatórios

Confirmar a presença de:

- [ ] `index.html`;
- [ ] `APPS_SCRIPT_2026_2.gs`;
- [ ] `DIAGNOSTICO_2026_2.gs`;
- [ ] `status.html`;
- [ ] `pagina_encerramento.html`;
- [ ] `README.md`;
- [ ] `CONTRATO_OPERACIONAL_2026_2.md`;
- [ ] `auditar_repositorio.py`.

## 3. Imagens oficiais

Existem três recursos operacionais:

```text
churrasco-2025-07.jpg
background-avaliacao-atletas-2026-2.png
background-avaliacao-atletas-2026-2-mobile-portrait.png
```

- [ ] painel e banner usam `churrasco-2025-07.jpg` com `w1600`;
- [ ] fundo desktop usa `background-avaliacao-atletas-2026-2.png` com `w2000`;
- [ ] fundo mobile retrato usa `background-avaliacao-atletas-2026-2-mobile-portrait.png` com `w1600`;
- [ ] os nomes são usados com extensão e correspondência exata;
- [ ] o endpoint público de background não altera permissões.

Antes da abertura ou após trocar imagens, executar manualmente:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

- [ ] cada rotina encontra o arquivo correto;
- [ ] cada rotina aplica compartilhamento público por link;
- [ ] nenhuma função pública de leitura usa `setSharing()`.

## 4. Configuração do Web App

Ao publicar uma alteração do Apps Script:

- [ ] **Executar como: Eu**;
- [ ] **Quem pode acessar: Qualquer pessoa**;
- [ ] acesso não exige Conta do Google;
- [ ] a URL `/exec` publicada é a mesma configurada nos frontends;
- [ ] a validação foi feita em janela anônima.

## 5. Segurança ao copiar o Apps Script

Quando houver alteração em `APPS_SCRIPT_2026_2.gs` ou `DIAGNOSTICO_2026_2.gs`:

1. abrir o arquivo no GitHub;
2. usar a visualização **Raw**;
3. copiar o arquivo integralmente;
4. substituir integralmente o conteúdo correspondente no Apps Script.

- [ ] o código copiado não contém marcadores de conflito Git;
- [ ] o código copiado não contém cabeçalhos de diff;
- [ ] o código copiado não contém linhas adicionadas ou removidas pela visualização de patch;
- [ ] o projeto foi salvo antes da implantação.

## 6. Testes públicos diretos

Substitua `SEU_WEB_APP` pela implantação ativa e execute em janela anônima.

### 6.1 Ping

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?ping=1&callback=teste
```

- [ ] contém `ok: true`;
- [ ] contém `rodada: "2026_2"`;
- [ ] contém `versao: "2026_2-2026-06-19-versionamento"`;
- [ ] não redireciona para login.

### 6.2 Atletas

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?athletes=1&callback=teste
```

- [ ] retorna uma lista `athletes`;
- [ ] atletas vêm da aba `Notas pelada`;
- [ ] atletas removidos da fonte não aparecem;
- [ ] fotos extras no Drive não criam atletas;
- [ ] ao menos uma `fotoUrl` carrega em janela anônima;
- [ ] goleiros dependem da posição `G`.

### 6.3 Painel

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=churrasco-2025-07.jpg&size=w1600&callback=teste
```

- [ ] retorna `backgroundUrl`;
- [ ] a imagem carrega realmente;
- [ ] não solicita login.

### 6.4 Fundo desktop

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2.png&size=w2000&callback=teste
```

- [ ] retorna `backgroundUrl`;
- [ ] a imagem carrega realmente;
- [ ] não solicita login.

### 6.5 Fundo mobile retrato

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2-mobile-portrait.png&size=w1600&callback=teste
```

- [ ] retorna `backgroundUrl`;
- [ ] a imagem carrega realmente;
- [ ] não solicita login.

## 7. Página `status.html`

Abrir em janela normal e anônima:

```text
https://wevertongomescosta.github.io/avaliacao-atletas/status.html
```

- [ ] ping e versão aprovados;
- [ ] atletas carregados;
- [ ] ao menos uma foto real carregada;
- [ ] os três backgrounds aprovados somente após evento real de carregamento;
- [ ] resumo final mostra diagnóstico público aprovado;
- [ ] a página não autentica, não grava dados e não altera permissões.

Teste negativo recomendado em cópia local:

- [ ] alterar temporariamente o nome de uma imagem;
- [ ] confirmar reprovação do respectivo bloco;
- [ ] restaurar o arquivo imediatamente.

## 8. Diagnóstico somente leitura

Executar manualmente:

```js
diagnostico2026_2()
```

- [ ] redireciona para `diagnosticoSomenteLeitura2026_2()`;
- [ ] retorna `readOnly: true`;
- [ ] não cria nem altera abas;
- [ ] não escreve células;
- [ ] não altera permissões;
- [ ] verifica `Credenciais`, `Rascunho`, `Controle`, `Respostas`, `Submissoes` e `Ranking`;
- [ ] verifica os três arquivos de imagem;
- [ ] verifica atletas, goleiros e fotos dinâmicas.

## 9. Autenticação

Com um avaliador de teste:

- [ ] criar código no primeiro acesso;
- [ ] autenticar com o código correto;
- [ ] confirmar bloqueio com código incorreto;
- [ ] confirmar que login não grava finalização em `Controle`;
- [ ] confirmar que sessão inválida bloqueia operações protegidas.

## 10. Rascunho

Com avaliador ainda não finalizado:

- [ ] alterar posição, nota, velocidade ou movimentação;
- [ ] aguardar o autosave;
- [ ] confirmar o salvamento por leitura posterior;
- [ ] recarregar a página e continuar o rascunho;
- [ ] testar começar do zero;
- [ ] confirmar remoção remota do rascunho;
- [ ] confirmar atrasos `[5000, 15000, 45000, 120000]` em falhas simuladas;
- [ ] confirmar pausa após esgotar tentativas;
- [ ] confirmar que o botão manual reinicia o retry;
- [ ] confirmar que sessão inválida interrompe o autosave.

## 11. Envio final

- [ ] preencher avaliações completas;
- [ ] revisar o resumo;
- [ ] confirmar o envio;
- [ ] verificar linhas em `Respostas`;
- [ ] verificar `Finalizado` em `Controle` para a rodada `2026_2`;
- [ ] verificar registro em `Submissoes`;
- [ ] verificar `submission_id` nos registros aplicáveis;
- [ ] confirmar remoção do rascunho somente após sucesso;
- [ ] confirmar que a tela final aparece somente após confirmação do backend.

## 12. Idempotência e recuperação

- [ ] repetir uma consulta de `requestStatus` para o mesmo `requestId`;
- [ ] confirmar retorno consistente;
- [ ] repetir a submissão com a mesma `submissionId`;
- [ ] confirmar sucesso idempotente sem votos duplicados;
- [ ] simular falha após escrita parcial em ambiente de teste;
- [ ] confirmar rollback em `Respostas` e `Controle`;
- [ ] confirmar preservação do rascunho quando não houver sucesso confirmado.

## 13. Bloqueio de reenvio

Após envio final:

- [ ] tentar entrar novamente com o mesmo avaliador;
- [ ] confirmar bloqueio de nova finalização;
- [ ] confirmar que o bloqueio usa apenas `status = Finalizado` e `rodada = 2026_2`.

## 14. Processamento pesado

Durante uma submissão individual:

- [ ] ranking completo não é recalculado;
- [ ] consistência de avaliadores não é executada;
- [ ] outliers não são processados;
- [ ] Bradley–Terry não é executado;
- [ ] comparativos não são gerados;
- [ ] XLSX não é exportado.

## 15. Página de encerramento

Antes de substituir a votação ativa:

- [ ] abrir `pagina_encerramento.html`;
- [ ] confirmar o painel `churrasco-2025-07.jpg`;
- [ ] confirmar o fundo desktop;
- [ ] confirmar o fundo mobile retrato;
- [ ] confirmar o texto de encerramento;
- [ ] confirmar ausência de formulário ativo.

## 16. Encerramento operacional

Executar manualmente:

```js
encerrarVotacao2026_2()
```

- [ ] ranking recalculado na aba `Ranking`;
- [ ] arquivo `AvaliacaoAtletas_2026_2.xlsx` exportado;
- [ ] dados preservados em `Respostas`, `Controle`, `Rascunho`, `Credenciais`, `Submissoes` e `Ranking`;
- [ ] a página de encerramento foi publicada somente após concluir a coleta.

## 17. Registro final

- [ ] commit e pull request identificados;
- [ ] auditoria normal anexada ao registro da mudança;
- [ ] auditoria estrita anexada ao registro da mudança;
- [ ] implantação do Apps Script registrada quando necessária;
- [ ] data de abertura ou encerramento registrada.