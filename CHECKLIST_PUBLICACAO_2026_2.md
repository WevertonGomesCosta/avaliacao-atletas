# Checklist de publicação — Avaliação de Atletas 2026.2

Use este checklist após qualquer alteração relevante no repositório, após atualizar o Google Apps Script e antes de abrir ou encerrar a votação.

## Escopo desta revisão

A Etapa 2A altera somente:

- `status.html`;
- `CHECKLIST_PUBLICACAO_2026_2.md`.

Nesta etapa não foram alterados:

- `index.html`;
- `APPS_SCRIPT_2026_2.gs`;
- carregamento de atletas, fotos ou backgrounds da votação ativa;
- autenticação, rascunho ou submissão;
- versão operacional `2026_2-2026-06-19-versionamento`.

A Etapa 2A não exige nova implantação do Apps Script.

## 1. Conferência do repositório

- [ ] `main` está atualizada localmente.
- [ ] `index.html` continua sendo a rota ativa da votação.
- [ ] `pagina_avaliacao.html` permanece apenas como legado.
- [ ] `pagina_encerramento.html` será usada somente após o encerramento.
- [ ] `status.html` está disponível como página auxiliar de diagnóstico.
- [ ] a versão operacional permanece `2026_2-2026-06-19-versionamento`.
- [ ] não existe dependência operacional da aba `Eventos`.

## 2. Arquivos de imagem confirmados

Existem somente os seguintes recursos operacionais desta etapa:

```text
churrasco-2025-07.jpg
background-avaliacao-atletas-2026-2.png
background-avaliacao-atletas-2026-2-mobile-portrait.png
```

- [ ] `churrasco-2025-07.jpg` é a imagem única do painel no desktop e no celular.
- [ ] não existe dependência de `churrasco-2025-07-mobile.jpg`.
- [ ] o fundo global desktop existe.
- [ ] o fundo global mobile em retrato existe.

## 3. Configuração pública do Web App

Ao publicar uma futura alteração do Apps Script, confirmar obrigatoriamente:

- [ ] **Executar como: Eu**.
- [ ] **Quem pode acessar: Qualquer pessoa**.
- [ ] não está selecionada a opção que exige Conta do Google.
- [ ] a URL `/exec` publicada é a mesma configurada no repositório.

A configuração deve ser validada em janela anônima, sem sessão Google.

## 4. Segurança ao copiar o Apps Script

Quando houver uma etapa futura que altere `APPS_SCRIPT_2026_2.gs`:

1. abrir o arquivo no GitHub;
2. clicar em **Raw**;
3. copiar todo o conteúdo Raw;
4. substituir integralmente o conteúdo do `Código.gs`.

Não copiar código pela aba **Files changed** do pull request.

Antes de salvar no Apps Script, pesquisar e confirmar ausência total de:

```text
<<<<<<<
=======
>>>>>>>
@@
```

Também não podem existir linhas de diff iniciadas por `+` ou `-`.

## 5. Testes diretos do Web App

Substitua `SEU_WEB_APP` pela URL publicada e execute em janela anônima.

### 5.1 Ping

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?ping=1&callback=teste
```

Resultado esperado:

- [ ] contém `ok: true`;
- [ ] contém `rodada: "2026_2"`;
- [ ] contém `versao: "2026_2-2026-06-19-versionamento"`;
- [ ] não redireciona para login.

### 5.2 Atletas

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?athletes=1&callback=teste
```

Resultado esperado:

- [ ] contém uma lista `athletes`;
- [ ] atletas vêm da aba `Notas pelada`;
- [ ] atletas removidos da planilha-fonte não aparecem;
- [ ] fotos extras no Drive não criam atletas;
- [ ] ao menos um atleta contém `fotoUrl`;
- [ ] a `fotoUrl` abre em janela anônima.

### 5.3 Painel compartilhado

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=churrasco-2025-07.jpg&size=w1600&callback=teste
```

- [ ] retorna `backgroundUrl`;
- [ ] a URL carrega a imagem real;
- [ ] não solicita login;
- [ ] o endpoint não altera permissões no Drive.

### 5.4 Fundo global desktop

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2.png&size=w2000&callback=teste
```

- [ ] retorna `backgroundUrl`;
- [ ] a URL carrega a imagem real;
- [ ] não solicita login.

### 5.5 Fundo global mobile

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2-mobile-portrait.png&size=w1600&callback=teste
```

- [ ] retorna `backgroundUrl`;
- [ ] a URL carrega a imagem real;
- [ ] não solicita login.

## 6. Página `status.html`

Abrir:

```text
https://wevertongomescosta.github.io/avaliacao-atletas/status.html
```

Executar também em janela anônima.

Resultado esperado:

- [ ] ping e versão aprovados;
- [ ] painel `churrasco-2025-07.jpg` aprovado somente após `load` real;
- [ ] fundo global desktop aprovado somente após `load` real;
- [ ] fundo global mobile aprovado somente após `load` real;
- [ ] atletas carregados;
- [ ] ao menos uma foto real de atleta carregada;
- [ ] resumo final mostra `Diagnóstico público aprovado`.

Teste negativo recomendado:

- [ ] alterar temporariamente um nome de imagem apenas em uma cópia local do `status.html`;
- [ ] confirmar que a URL ausente reprova o bloco;
- [ ] confirmar que receber uma string `backgroundUrl` não basta: a imagem precisa disparar `load`;
- [ ] restaurar o arquivo imediatamente após o teste.

## 7. Fluxo de autenticação

Com um avaliador de teste:

- [ ] selecionar nome;
- [ ] criar código no primeiro acesso, se não houver credencial;
- [ ] autenticar com código existente;
- [ ] tentar código errado e confirmar bloqueio;
- [ ] confirmar que login não grava linha em `Controle`.

## 8. Rascunho

Com um avaliador de teste ainda não finalizado:

- [ ] alterar posição, nota, velocidade ou movimentação;
- [ ] aguardar salvamento automático;
- [ ] confirmar mensagem de rascunho salvo;
- [ ] recarregar a página;
- [ ] escolher `Continuar rascunho`;
- [ ] confirmar restauração correta;
- [ ] escolher `Começar do zero` em novo teste;
- [ ] confirmar que o rascunho é apagado apenas da aba `Rascunho`.

## 9. Envio completo

- [ ] preencher todos os atletas aplicáveis;
- [ ] finalizar a avaliação;
- [ ] revisar o modal de resumo;
- [ ] confirmar o envio;
- [ ] verificar linhas em `Respostas`;
- [ ] verificar uma linha em `Controle` com `status = Finalizado` e `rodada = 2026_2`;
- [ ] verificar o registro correspondente na aba `Submissoes`;
- [ ] confirmar a remoção do rascunho.

## 10. Envio incompleto controlado

- [ ] preencher apenas parte dos atletas;
- [ ] clicar em finalizar;
- [ ] confirmar o alerta de avaliações pendentes;
- [ ] voltar e completar, ou enviar apenas os preenchidos;
- [ ] confirmar que avaliações zeradas não são gravadas em `Respostas`.

## 11. Bloqueio de reenvio

Após o envio final:

- [ ] tentar entrar novamente com o mesmo avaliador;
- [ ] confirmar o bloqueio de nova finalização;
- [ ] confirmar que o bloqueio considera apenas `Controle` com `status = Finalizado` e `rodada = 2026_2`.

## 12. Goleiros

Quando houver atleta com posição `G` na aba `Notas pelada`:

- [ ] aparece na votação;
- [ ] usa os rótulos de goleiro;
- [ ] pode ser avaliado;
- [ ] a classificação depende da posição `G`, não do nome.

Quando não houver posição `G`:

- [ ] o sistema não cria goleiro artificialmente.

## 13. Página de encerramento

Antes de substituir a votação ativa:

- [ ] abrir `pagina_encerramento.html`;
- [ ] confirmar a imagem do painel;
- [ ] confirmar os fundos globais desktop e mobile;
- [ ] confirmar o texto de encerramento;
- [ ] confirmar que não existe formulário ativo.

## 14. Encerramento operacional

Executar manualmente:

```js
encerrarVotacao2026_2()
```

Resultado esperado:

- [ ] ranking recalculado na aba `Ranking`;
- [ ] XLSX exportado;
- [ ] nenhuma rotina pesada executada durante submissões individuais;
- [ ] dados preservados em `Respostas`, `Controle`, `Rascunho`, `Credenciais`, `Submissoes` e `Ranking`.
