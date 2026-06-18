# Contrato operacional — Avaliação de Atletas 2026.2

## 1. Objetivo

Preparar uma nova rodada de votação para atualização das notas dos atletas, usando a planilha `AvaliacaoAtletas_2026_2` como base operacional e preservando a primeira avaliação como fonte de defaults individuais.

## 2. Planilhas oficiais

| Papel | Planilha | Uso |
|---|---|---|
| Base atual de nomes e notas | `https://docs.google.com/spreadsheets/d/1XS8kSPTD7H7uc7_fbQs4THWW7OuFT9FcjsA8rY1nHIs/edit?usp=sharing` | Ler a aba `Notas pelada` para obter somente os atletas válidos da votação atual. |
| Primeira avaliação | `https://docs.google.com/spreadsheets/d/1C_E1trL849jJfosEDLSSmxjEQmMjZJZfOE4XyC2VSfw/edit?usp=sharing` | Ler a aba `Respostas` para preencher defaults de quem já votou na primeira rodada. |
| Segunda avaliação | `https://docs.google.com/spreadsheets/d/1l1kXDCVGEc5eQxW-FzTZ3jzvLVBH5oNqIo89D6uY9DM/edit?usp=sharing` | Receber `Respostas`, `Controle`, `Rascunho`, `Credenciais`, `Eventos`, `Ranking` e exportação final. |

## 3. Regra de nomes

A votação deve seguir apenas os nomes existentes na aba `Notas pelada` da planilha de base atual. O frontend não deve manter lista fixa de atletas no código.

Colunas esperadas na aba `Notas pelada`:

1. `Nome`
2. `Posição`
3. `Nota`
4. `Velocidade`
5. `Movimentação`

A ordem das colunas pode variar, desde que os cabeçalhos sejam preservados.

## 4. Fotos dos atletas

As fotos devem ser lidas dinamicamente da pasta Google Drive configurada em `DRIVE_FOTOS_FOLDER_ID`.

Regras:

1. o nome do arquivo da foto, sem extensão, deve corresponder ao nome do atleta após normalização;
2. somente atletas presentes na aba `Notas pelada` são expostos para votação;
3. fotos de arquivos que não correspondem a atletas da aba `Notas pelada` podem existir na pasta, mas não criam atletas na votação;
4. novas fotos adicionadas à pasta devem aparecer no próximo carregamento da página;
5. se houver mais de uma imagem com o mesmo nome normalizado, o arquivo mais recentemente atualizado é usado;
6. a URL de thumbnail inclui um parâmetro de versão baseado na última atualização do arquivo para reduzir cache visual antigo no navegador.


## 5. Goleiros

Goleiros entram normalmente na votação. A posição `G` passa a ser válida.

Na tela, os goleiros usam rótulos próprios para facilitar a avaliação:

| Campo interno salvo na planilha | Rótulo para jogadores de linha | Rótulo para goleiros |
|---|---|---|
| `nota` / `Nota Técnica` | Nota Técnica | Técnica de Goleiro |
| `velocidade` / `Velocidade` | Velocidade | Reflexo / Agilidade |
| `movimentacao` / `Movimentação` | Movimentação | Jogo com os pés |

Os nomes das colunas da planilha não mudam.

## 6. Defaults da primeira avaliação

Para cada avaliador:

1. o sistema consulta a aba `Respostas` da primeira avaliação;
2. recupera somente os atletas que esse avaliador já avaliou;
3. aplica esses valores como default na nova votação;
4. atletas novos ou não avaliados anteriormente permanecem zerados;
5. rascunho da rodada 2026.2 tem prioridade sobre defaults da primeira avaliação, exceto quando o avaliador escolhe começar do zero.

Ordem de carregamento:

1. rascunho atual em `Rascunho` com `rodada = 2026_2`, se o avaliador escolher continuar;
2. defaults da primeira avaliação, quando não há rascunho;
3. valores zerados, quando não há rascunho/defaults ou quando o avaliador escolhe começar do zero.

## 7. Controle de duplicidade

A aba `Controle` da planilha da segunda avaliação pode conter dados copiados da primeira avaliação. Para evitar bloqueio indevido, a nova lógica só considera linhas com a coluna `rodada = 2026_2`.

A aba `Controle` é decisória e deve ser usada apenas para finalização/envio. Eventos intermediários, como login ou rascunho salvo, não devem ser gravados nela.

Estrutura operacional esperada:

### `Controle`

| timestamp | avaliador | status | rodada |
|---|---|---|---|

### `Respostas`

| timestamp | avaliador | atleta_avaliado | posicao | nota | velocidade | movimentacao | rodada |
|---|---|---|---|---|---|---|---|

### `Rascunho`

| timestamp | avaliador | draft_json | rodada |
|---|---|---|---|

### `Credenciais`

| timestamp | avaliador | avaliador_key | salt | codigo_hash | status | ultimo_login |
|---|---|---|---|---|---|---|

### `Eventos`

| timestamp | avaliador | evento | detalhe | rodada | meta_json |
|---|---|---|---|---|---|

A aba `Eventos` é auxiliar e não decisória. Ela serve apenas para auditoria operacional.

Eventos previstos:

| Evento | Significado |
|---|---|
| `codigo_criado` | Avaliador criou credencial no primeiro acesso. |
| `login_ok` | Avaliador autenticou com credencial existente. |
| `rascunho_salvo` | Rascunho salvo ou atualizado. |
| `rascunho_limpo` | Rascunho removido manualmente pelo avaliador. |
| `rascunho_restaurado` | Avaliador escolheu continuar rascunho existente. |
| `inicio_do_zero` | Avaliador ignorou rascunho existente e começou do zero. |
| `envio_finalizado` | Envio finalizado com todos os atletas esperados. |
| `envio_incompleto_finalizado` | Envio finalizado com parte dos atletas avaliados. |

## 8. Processamento leve durante a votação

Durante o envio individual, o Apps Script deve fazer apenas:

1. validação do avaliador;
2. validação dos atletas contra a aba `Notas pelada` da planilha atual;
3. gravação dos votos em `Respostas`;
4. gravação do avaliador em `Controle`;
5. remoção do rascunho;
6. gravação de evento auxiliar em `Eventos`.

Não executar, durante o submit:

- ranking completo;
- consistência de avaliadores;
- remoção de outliers;
- Bradley–Terry;
- comparativos;
- exportação XLSX.

## 9. Encerramento da votação

Ao encerrar a coleta, deve-se executar manualmente no Apps Script:

```js
encerrarVotacao2026_2()
```

Essa rotina deve:

1. recalcular o ranking da rodada `2026_2` usando apenas linhas com `rodada = 2026_2`;
2. exportar a planilha operacional como arquivo XLSX.

Nome de saída esperado:

```text
AvaliacaoAtletas_2026_2.xlsx
```

## 10. Estrutura de páginas

| Arquivo | Papel |
|---|---|
| `index.html` | Página ativa da votação 2026.2. |
| `pagina_encerramento.html` | Página de encerramento preservada para substituir `index.html` após o fim da votação. |
| `pagina_avaliacao.html` | Página legada mantida sem alteração imediata. |
| `instrucoes.html` | Instruções gerais, a revisar depois para incluir goleiros e rodada 2026.2. |

## 11. Pendências antes de publicar

1. Copiar `APPS_SCRIPT_2026_2.gs` para o Apps Script da planilha `AvaliacaoAtletas_2026_2` ou para um projeto com permissão de acesso às três planilhas.
2. Executar `prepararPlanilhaOperacional2026_2()` uma vez.
3. Publicar o Apps Script como Web App.
4. Substituir `APPS_SCRIPT_URL` no `index.html` pela URL real do Web App.
5. Testar com um avaliador que votou na primeira rodada para confirmar defaults.
6. Testar com um goleiro para confirmar rótulos específicos.
7. Fazer um envio real controlado e verificar se a linha gravada contém `rodada = 2026_2`.
8. Verificar a aba `Eventos` após login, rascunho e envio.
