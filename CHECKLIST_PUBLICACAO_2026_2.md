# Checklist de publicação — Avaliação de Atletas 2026.2

Use este checklist após qualquer alteração relevante no repositório, após atualizar o código no Google Apps Script e antes de abrir ou encerrar a votação.

## 1. Conferência do repositório

- [ ] `main` está atualizado localmente.
- [ ] `index.html` é a rota ativa da votação.
- [ ] `pagina_encerramento.html` só será usada após encerramento.
- [ ] `pagina_avaliacao.html` permanece apenas como legado.
- [ ] `status.html` está disponível como página auxiliar de diagnóstico.
- [ ] `README.md` e `CONTRATO_OPERACIONAL_2026_2.md` estão consistentes com a rodada `2026_2`.
- [ ] Não existe dependência operacional da aba `Eventos`.

## 2. Publicação do Apps Script

- [ ] Copiar o conteúdo atual de `APPS_SCRIPT_2026_2.gs` para o editor do Google Apps Script.
- [ ] Salvar o projeto.
- [ ] Executar `prepararImagemFundo2026_2()` para preparar a permissão pública por link da foto do painel.
- [ ] Executar `prepararBackgroundPagina2026_2()` para preparar a permissão pública por link do fundo global da página.
- [ ] Executar `diagnostico2026_2()` e confirmar `ok: true`.
- [ ] Publicar nova versão do Web App.
- [ ] Confirmar que a URL publicada é a mesma configurada em `index.html`.
- [ ] Confirmar que a URL publicada é a mesma configurada em `pagina_encerramento.html`.
- [ ] Confirmar que `EXPECTED_BACKEND_VERSION` em `index.html` e `pagina_encerramento.html` é `2026_2-2026-06-20-background-global`.

## 3. Testes diretos do Web App

Substitua `SEU_WEB_APP` pela URL publicada.

### 3.1 Ping

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?ping=1&callback=teste
```

Resultado esperado:

- [ ] retorno contém `ok: true`;
- [ ] retorno contém `rodada: "2026_2"`;
- [ ] retorno contém `versao: "2026_2-2026-06-20-background-global"`.

### 3.2 Atletas

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?athletes=1&callback=teste
```

Resultado esperado:

- [ ] retorno contém lista `athletes`;
- [ ] atletas vêm da aba `Notas pelada`;
- [ ] atletas removidos da planilha-fonte não aparecem;
- [ ] fotos extras no Drive não criam atletas.

### 3.3 Imagem de fundo

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=churrasco-2025-07&callback=teste
```

Resultado esperado:

- [ ] retorno contém `backgroundUrl`;
- [ ] o endpoint apenas retorna a URL e não altera permissões no Drive;
- [ ] a URL abre uma imagem do Drive;
- [ ] `index.html` mostra a imagem no painel inicial;
- [ ] `pagina_encerramento.html` mostra a imagem no banner de encerramento.

## 3.4 Página de status operacional

Abrir:

```text
https://wevertongomescosta.github.io/avaliacao-atletas/status.html
```

Resultado esperado:

- [ ] bloco `Ping e versão` aprovado;
- [ ] bloco `Imagem de fundo` aprovado;
- [ ] bloco `Atletas carregados` aprovado;
- [ ] versão retornada igual à versão esperada;
- [ ] resumo de atletas por posição exibido;
- [ ] prévia da imagem de fundo exibida.

## 4. Rotinas manuais no Apps Script

Executar manualmente:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
diagnostico2026_2()
```

Resultado esperado:

- [ ] `prepararImagemFundo2026_2()` retorna `status: "sucesso"`;
- [ ] `prepararBackgroundPagina2026_2()` retorna `status: "sucesso"`;
- [ ] a rotina retorna `backgroundUrl`;
- [ ] a URL da imagem de fundo abre no navegador;
- [ ] `diagnostico2026_2()` retorna `ok: true`;
- [ ] o diagnóstico informa versão operacional `2026_2-2026-06-20-background-global`;
- [ ] abas operacionais verificadas;
- [ ] atletas carregados;
- [ ] imagem de fundo encontrada;
- [ ] contagem de finalizados executada;
- [ ] nenhum erro no `Logger`.

## 5. Fluxo de autenticação

Com um avaliador de teste:

- [ ] selecionar nome;
- [ ] criar código no primeiro acesso, se não houver credencial;
- [ ] autenticar com código existente;
- [ ] tentar código errado e confirmar bloqueio;
- [ ] confirmar que login não grava linha em `Controle`.

## 6. Rascunho

Com um avaliador de teste ainda não finalizado:

- [ ] alterar posição, nota, velocidade ou movimentação;
- [ ] aguardar salvamento automático;
- [ ] confirmar mensagem de rascunho salvo e confirmado;
- [ ] recarregar página;
- [ ] escolher `Continuar rascunho`;
- [ ] confirmar restauração correta;
- [ ] escolher `Começar do zero` em novo teste;
- [ ] confirmar que rascunho é apagado apenas da aba `Rascunho`.

## 7. Envio completo

- [ ] preencher todos os atletas aplicáveis;
- [ ] finalizar avaliação;
- [ ] revisar modal de resumo;
- [ ] confirmar envio;
- [ ] verificar linhas em `Respostas`;
- [ ] verificar uma linha em `Controle` com `status = Finalizado` e `rodada = 2026_2`;
- [ ] confirmar remoção do rascunho.

## 8. Envio incompleto controlado

- [ ] preencher apenas parte dos atletas;
- [ ] clicar em finalizar;
- [ ] confirmar alerta de avaliações pendentes;
- [ ] voltar e completar, ou enviar apenas preenchidos;
- [ ] confirmar que avaliações zeradas não são gravadas em `Respostas`.

## 9. Bloqueio de reenvio

Após envio final:

- [ ] tentar entrar novamente com o mesmo avaliador;
- [ ] confirmar bloqueio de nova finalização;
- [ ] confirmar que o bloqueio considera apenas `Controle` com `status = Finalizado` e `rodada = 2026_2`.

## 10. Goleiros

Se houver atleta com posição `G` na aba `Notas pelada`:

- [ ] confirmar que aparece na votação;
- [ ] confirmar que usa rótulos de goleiro;
- [ ] confirmar que pode ser avaliado;
- [ ] confirmar que a classificação como goleiro depende da posição `G`, não do nome.

Se não houver posição `G`:

- [ ] confirmar que o sistema não cria goleiro artificialmente.

## 11. Página de encerramento

Antes de substituir a votação ativa:

- [ ] abrir `pagina_encerramento.html`;
- [ ] confirmar imagem de fundo;
- [ ] confirmar texto de encerramento;
- [ ] confirmar que não há formulário de envio ativo.

## 12. Encerramento operacional

Executar manualmente:

```js
encerrarVotacao2026_2()
```

Resultado esperado:

- [ ] ranking recalculado na aba `Ranking`;
- [ ] XLSX exportado;
- [ ] nenhuma rotina pesada executada durante submits individuais;
- [ ] dados preservados em `Respostas`, `Controle`, `Rascunho`, `Credenciais` e `Ranking`.
