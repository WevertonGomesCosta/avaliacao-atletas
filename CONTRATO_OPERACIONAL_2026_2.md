# Contrato operacional — Avaliação de Atletas 2026.2

## 1. Objetivo

Preparar e manter a rodada de votação 2026.2 para atualização das notas dos atletas, usando a planilha `AvaliacaoAtletas_2026_2` como base operacional e preservando a primeira avaliação como fonte de defaults individuais.

## 2. Planilhas oficiais

| Papel | Planilha | Uso |
|---|---|---|
| Base atual de nomes e notas | `https://docs.google.com/spreadsheets/d/1XS8kSPTD7H7uc7_fbQs4THWW7OuFT9FcjsA8rY1nHIs/edit?usp=sharing` | Ler a aba `Notas pelada` para obter somente os atletas válidos da votação atual. |
| Primeira avaliação | `https://docs.google.com/spreadsheets/d/1C_E1trL849jJfosEDLSSmxjEQmMjZJZfOE4XyC2VSfw/edit?usp=sharing` | Ler a aba `Respostas` para preencher defaults de quem já votou na primeira rodada. |
| Segunda avaliação | `https://docs.google.com/spreadsheets/d/1l1kXDCVGEc5eQxW-FzTZ3jzvLVBH5oNqIo89D6uY9DM/edit?usp=sharing` | Receber `Respostas`, `Controle`, `Rascunho`, `Credenciais`, `Ranking` e exportação final. |

## 3. Regra de nomes e atletas disponíveis

A votação deve seguir apenas os nomes existentes na aba `Notas pelada` da planilha de base atual.

Colunas esperadas na aba `Notas pelada`:

1. `Nome`
2. `Posição`
3. `Nota`
4. `Velocidade`
5. `Movimentação`

A ordem das colunas pode variar, desde que os cabeçalhos sejam preservados.

Regras obrigatórias:

- somente atletas presentes na aba `Notas pelada` são expostos para votação;
- o frontend não deve manter lista fixa de atletas no código;
- atleta removido da planilha-fonte deixa de aparecer na votação;
- foto na pasta do Drive não cria atleta novo.

## 4. Fotos dos atletas

As fotos devem ser lidas dinamicamente da pasta Google Drive configurada em `DRIVE_FOTOS_FOLDER_ID`.

Regras:

1. o nome do arquivo da foto, sem extensão, deve corresponder ao nome do atleta após normalização;
2. somente atletas presentes na aba `Notas pelada` são expostos para votação;
3. fotos de arquivos que não correspondem a atletas da aba `Notas pelada` podem existir na pasta, mas não criam atletas na votação;
4. novas fotos adicionadas à pasta devem aparecer no próximo carregamento da página;
5. se houver mais de uma imagem com o mesmo nome normalizado, o arquivo mais recentemente atualizado é usado;
6. a URL de thumbnail inclui parâmetro de versão baseado na última atualização do arquivo para reduzir cache visual antigo no navegador;
7. a interface deve permitir ampliar a foto na própria página para facilitar identificação visual.

## 5. Imagem de fundo dinâmica

A imagem de fundo do painel principal e da página de encerramento deve ser lida da mesma pasta Google Drive usada para as fotos.

Contrato da imagem:

- nome base esperado: `churrasco-2025-07`;
- extensões permitidas: qualquer extensão de imagem suportada pelo Drive, pois a busca remove a extensão antes de normalizar;
- endpoint Apps Script: `background=churrasco-2025-07`;
- retorno esperado: `backgroundUrl`;
- tamanho de thumbnail: `w1600`;
- páginas consumidoras: `index.html` e `pagina_encerramento.html`;
- se a imagem não for encontrada, a interface deve permanecer funcional com fallback visual em gradiente.

O endpoint `background` é somente leitura. Ele deve apenas retornar a URL de thumbnail da imagem de fundo e não deve alterar permissões no Drive.

A permissão pública por link da imagem de fundo deve ser preparada por rotina administrativa manual:

```js
prepararImagemFundo2026_2()
```

Essa rotina deve localizar o arquivo mais recentemente atualizado com nome normalizado `churrasco-2025-07`, aplicar permissão `ANYONE_WITH_LINK` e retornar/logar a URL de thumbnail.

## 6. Goleiros

Goleiros só entram na votação quando estiverem presentes na aba `Notas pelada` da planilha-fonte e identificados com posição `G`.

Regras:

- se não houver goleiros na planilha-fonte, a seção de goleiros não deve criar atletas artificialmente;
- se houver goleiros na planilha-fonte, eles também podem ser avaliados;
- a posição `G` é válida;
- a classificação como goleiro deve depender da posição informada na fonte de dados, não apenas do nome do atleta.

Na tela, os goleiros usam rótulos próprios para facilitar a avaliação:

| Campo interno salvo na planilha | Rótulo para jogadores de linha | Rótulo para goleiros |
|---|---|---|
| `nota` / `Nota Técnica` | Nota Técnica | Técnica de Goleiro |
| `velocidade` / `Velocidade` | Velocidade | Reflexo / Agilidade |
| `movimentacao` / `Movimentação` | Movimentação | Jogo com os pés |

Os nomes das colunas da planilha não mudam.

## 7. Defaults da primeira avaliação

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

## 8. Controle de duplicidade

A aba `Controle` da planilha da segunda avaliação pode conter dados copiados da primeira avaliação. Para evitar bloqueio indevido, a nova lógica só considera linhas com:

```text
status = Finalizado
rodada = 2026_2
```

A aba `Controle` é decisória e deve ser usada apenas para finalização/envio.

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

## 9. Rascunho

O sistema deve salvar rascunhos automaticamente durante a votação.

Regras:

- alterações em posição, nota, velocidade ou movimentação disparam agendamento de salvamento;
- o timer de salvamento usa debounce de aproximadamente 1,8 segundo;
- o salvamento é confirmado por leitura posterior do endpoint `draft`;
- o sucesso só deve ser informado após confirmação do conteúdo salvo;
- o botão manual `Salvar rascunho` usa a mesma rotina de verificação.

## 10. Processamento leve durante a votação

Durante o envio individual, o Apps Script deve fazer apenas:

1. validação do avaliador;
2. validação dos atletas contra a aba `Notas pelada` da planilha atual;
3. gravação dos votos em `Respostas`;
4. gravação do avaliador em `Controle`;
5. remoção do rascunho.

Não executar, durante o submit:

- ranking completo;
- consistência de avaliadores;
- remoção de outliers;
- Bradley–Terry;
- comparativos;
- exportação XLSX.

## 11. Encerramento da votação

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

## 12. Versionamento operacional

O backend deve expor a versão operacional pelo endpoint `ping`.

Versão esperada desta rodada:

```text
2026_2-2026-06-20-background-global
```

Contrato do `ping`:

```js
{
  ok: true,
  rodada: "2026_2",
  versao: "2026_2-2026-06-20-background-global",
  backend: "APPS_SCRIPT_2026_2.gs"
}
```

O frontend ativo deve manter a constante `EXPECTED_BACKEND_VERSION` com o mesmo valor. Se a versão publicada do Web App divergir, a interface deve emitir aviso operacional.

## 13. Diagnóstico operacional

Antes de abrir a votação, depois de republicar o Web App e antes do encerramento, recomenda-se executar manualmente:

```js
prepararImagemFundo2026_2()
diagnostico2026_2()
```

`prepararImagemFundo2026_2()` prepara a permissão da imagem de fundo. `diagnostico2026_2()` deve registrar no `Logger` e retornar um objeto com verificações sobre:

1. versão operacional do backend;
2. abas operacionais;
3. ausência operacional da aba `Eventos`;
4. carregamento de atletas;
5. goleiros por posição `G`;
6. fotos dinâmicas;
7. imagem de fundo `churrasco-2025-07`;
8. contagem de finalizados;
9. acesso à aba `Rascunho`.

Falha em qualquer item deve ser tratada antes da publicação ou encerramento.

## 14. Página de status operacional

A página `status.html` deve funcionar como diagnóstico público e somente leitura.

Ela pode consultar apenas endpoints públicos:

1. `ping=1`;
2. `background=churrasco-2025-07`;
3. `athletes=1`.

Ela não deve executar gravações, criar credenciais, salvar rascunhos, enviar votos ou alterar permissões no Drive.

A página deve ser usada após publicar nova versão do Apps Script e antes de liberar a votação para confirmar:

- versão operacional do backend;
- rodada ativa;
- imagem de fundo;
- carregamento dos atletas;
- resumo por posição e fotos.

## 15. Estrutura de páginas

| Arquivo | Papel |
|---|---|
| `index.html` | Página ativa da votação 2026.2. |
| `pagina_encerramento.html` | Página de encerramento preservada para substituir `index.html` após o fim da votação. |
| `status.html` | Página auxiliar de diagnóstico público dos endpoints `ping`, `background` e `athletes`. |
| `pagina_avaliacao.html` | Página legada mantida sem alteração imediata. |
| `instrucoes.html` | Instruções gerais da votação 2026.2. |

## 16. Pendências antes de publicar

1. Copiar `APPS_SCRIPT_2026_2.gs` para o Apps Script da planilha `AvaliacaoAtletas_2026_2` ou para um projeto com permissão de acesso às três planilhas.
2. Executar `prepararPlanilhaOperacional2026_2()` uma vez.
3. Executar `prepararImagemFundo2026_2()` uma vez, ou sempre que a imagem de fundo for trocada.
4. Publicar o Apps Script como Web App.
5. Substituir `APPS_SCRIPT_URL` no `index.html` pela URL real do Web App.
6. Testar com um avaliador que votou na primeira rodada para confirmar defaults.
7. Testar o fluxo de rascunho.
8. Testar com goleiro se houver atleta com posição `G` na planilha-fonte.
9. Fazer um envio real controlado e verificar se a linha gravada contém `status = Finalizado` e `rodada = 2026_2`.
