# Avaliação de Atletas

Sistema web para avaliação coletiva de atletas da pelada, com frontend estático em HTML e backend em Google Apps Script integrado a Google Sheets e Google Drive.

A versão ativa do repositório é a rodada **2026.2**.

## Estado operacional atual

| Componente | Arquivo / aba | Função |
|---|---|---|
| Página ativa | `index.html` | Interface pública de votação da rodada 2026.2. |
| Backend | `APPS_SCRIPT_2026_2.gs` | Web App em Google Apps Script responsável por autenticação, leitura de atletas, rascunhos e votos. |
| Contrato operacional | `CONTRATO_OPERACIONAL_2026_2.md` | Documento de referência para regras da rodada, planilhas, abas e fluxo de publicação. |
| Página de encerramento | `pagina_encerramento.html` | Página preservada para substituir a votação ativa após encerramento da coleta. |
| Status operacional | `status.html` | Página auxiliar para validar versão do Web App, imagem de fundo e atletas carregados. |
| Página legada | `pagina_avaliacao.html` | Versão histórica mantida como referência, não usada como rota ativa. |

## Fonte oficial de atletas

A lista de atletas disponíveis para votação deve vir exclusivamente da planilha-fonte oficial, aba:

```text
Notas pelada
```

Regras:

- somente nomes presentes na aba `Notas pelada` são exibidos para votação;
- fotos existentes na pasta do Drive não criam atletas novos;
- atletas removidos da planilha-fonte deixam de aparecer na votação;
- o frontend não deve manter lista fixa de atletas no código.

## Fotos dinâmicas

As fotos dos atletas são lidas dinamicamente da pasta oficial no Google Drive.

Regras:

- a associação é feita pelo nome do arquivo sem extensão;
- a normalização ignora diferenças simples de acento, caixa e espaçamento;
- quando houver mais de uma foto compatível com o mesmo atleta, deve prevalecer a imagem mais recentemente atualizada;
- novas fotos adicionadas à pasta devem aparecer no próximo carregamento da página;
- fotos sem atleta correspondente na planilha-fonte são ignoradas.

Na interface, a foto do atleta pode ser ampliada na própria página para facilitar identificação visual pelo avaliador.

## Imagem de fundo dinâmica

A imagem de fundo do painel principal e da página de encerramento também vem da pasta oficial do Google Drive.

Contrato atual:

- arquivo esperado na pasta de fotos: `churrasco-2025-07.jpg`;
- endpoint público do Apps Script: `background=churrasco-2025-07.jpg`;
- retorno esperado: `backgroundUrl`;
- arquivos que usam esse endpoint: `index.html` e `pagina_encerramento.html`;
- se o Drive falhar, as páginas mantêm fallback visual em gradiente;
- o fundo global da página usa `background-avaliacao-atletas-2026-2.png`;
- o fundo do painel de avaliação continua usando `churrasco-2025-07.jpg`.

O endpoint `background` é somente leitura. Ele não deve alterar permissões no Drive.

Antes de abrir a votação ou após trocar a imagem de fundo, execute manualmente no Apps Script:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
```

Essa rotina localiza `churrasco-2025-07.jpg`, aplica permissão `ANYONE_WITH_LINK` e registra no `Logger` a URL da imagem.

Teste direto:

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?background=churrasco-2025-07&callback=teste
```

O retorno deve conter:

```js
teste({
  backgroundUrl: "https://drive.google.com/thumbnail?id=..."
})
```

## Goleiros

Goleiros só aparecem como goleiros se estiverem presentes na aba `Notas pelada` da planilha-fonte e com posição `G`.

Regras:

- se não houver goleiros na planilha-fonte, o sistema não cria goleiros artificialmente;
- se houver goleiros na planilha-fonte, eles também podem ser avaliados;
- a classificação como goleiro depende da posição informada na fonte de dados.

## Critérios de avaliação

### Jogadores de linha

| Campo interno | Rótulo na interface |
|---|---|
| `nota` | Nota Técnica |
| `velocidade` | Velocidade |
| `movimentacao` | Movimentação |

### Goleiros

| Campo interno | Rótulo na interface |
|---|---|
| `nota` | Técnica de Goleiro |
| `velocidade` | Reflexo / Agilidade |
| `movimentacao` | Jogo com os pés |

O campo interno `movimentacao` é preservado para compatibilidade com a estrutura da planilha, ranking e exportação.

## Abas operacionais da planilha 2026.2

| Aba | Papel |
|---|---|
| `Credenciais` | Armazena credenciais por avaliador com salt e hash do código. |
| `Rascunho` | Guarda o estado parcial da votação por avaliador e rodada. |
| `Controle` | Registra apenas avaliadores que finalizaram a votação. Usada para bloqueio de duplicidade. |
| `Respostas` | Recebe os votos finais enviados. |
| `Ranking` | Recebe ranking recalculado no encerramento da votação. |

## Regra da aba Controle

A aba `Controle` é decisória e restrita a finalizações.

Estrutura esperada:

```text
timestamp | avaliador | status | rodada
```

Uso permitido:

- bloquear reenvio;
- contar avaliadores que finalizaram;
- registrar `Finalizado` após envio válido.

A lógica deve considerar apenas linhas com:

```text
status = Finalizado
rodada = 2026_2
```

## Rascunho

A votação possui salvamento automático de rascunho.

Contrato atual:

- alterações em posição, nota, velocidade ou movimentação disparam agendamento de salvamento;
- o timer de salvamento usa debounce de aproximadamente 1,8 segundo;
- o salvamento é confirmado por leitura posterior do endpoint `draft`;
- o sucesso só é informado após confirmação do conteúdo salvo;
- o botão manual **Salvar rascunho** usa a mesma rotina de verificação.

Quando existir rascunho salvo, o avaliador deve escolher explicitamente:

```text
Continuar rascunho
Começar do zero
Escolher outro nome
```

## Envio final

O envio final registra apenas avaliações completas.

Regras:

- avaliações incompletas não são enviadas;
- se houver avaliações pendentes, o avaliador recebe confirmação antes do envio incompleto;
- se não houver nenhuma avaliação completa, o envio é bloqueado;
- após envio válido, o backend grava respostas, registra `Finalizado` em `Controle` e remove o rascunho.

## Processamento pesado

Durante o envio individual, o Apps Script não deve executar rotinas pesadas.

Não executar durante o submit:

- ranking completo;
- consistência de avaliadores;
- outliers;
- Bradley–Terry;
- comparativos;
- exportação XLSX.

Essas rotinas ficam para o encerramento da votação.

## Encerramento da rodada

Ao encerrar a coleta, executar manualmente no Apps Script:

```js
encerrarVotacao2026_2()
```

Essa rotina deve:

1. recalcular ranking da rodada `2026_2`;
2. gerar/exportar o arquivo XLSX final;
3. preservar os dados operacionais necessários para conferência.

## Versionamento operacional

O backend publica a versão operacional pelo endpoint `ping`.

Versão esperada desta rodada:

```text
2026_2-2026-06-19-versionamento
```

Teste direto:

```text
https://script.google.com/macros/s/SEU_WEB_APP/exec?ping=1&callback=teste
```

Retorno esperado:

```js
teste({
  ok: true,
  rodada: "2026_2",
  versao: "2026_2-2026-06-19-versionamento"
})
```

O `index.html` também verifica essa versão ao carregar. Se o Web App publicado estiver desatualizado ou sem versão, a interface exibe aviso operacional ao avaliador.

## Diagnóstico operacional

O Apps Script contém as funções manuais:

```js
prepararImagemFundo2026_2()
diagnostico2026_2()
```

`prepararImagemFundo2026_2()` prepara a permissão pública por link da imagem de fundo. `diagnostico2026_2()` deve ser usada antes de abrir a votação, após republicar o Web App e antes do encerramento. Ela verifica:

- versão operacional do backend;
- abas operacionais esperadas;
- ausência operacional da aba `Eventos`;
- carregamento de atletas da fonte;
- identificação de goleiros por posição `G`;
- mapeamento de fotos no Drive;
- imagem de fundo `churrasco-2025-07`;
- contagem de finalizados por `status = Finalizado` e `rodada = 2026_2`.

O checklist operacional completo está em:

```text
CHECKLIST_PUBLICACAO_2026_2.md
```

## Página de status operacional

O arquivo `status.html` é uma página auxiliar de diagnóstico público. Ele não grava dados e não substitui o checklist manual.

A página consulta:

- `ping=1`;
- `background=churrasco-2025-07.jpg`;
- `athletes=1`.

Ela valida:

- se a rodada retornada é `2026_2`;
- se a versão do backend é a esperada;
- se a imagem de fundo retorna `backgroundUrl`;
- se a lista de atletas é carregada;
- quantidade de atletas por posição e presença de fotos.

Uso recomendado:

```text
https://wevertongomescosta.github.io/avaliacao-atletas/status.html
```

Use essa página após publicar uma nova versão do Apps Script e antes de liberar a votação.

## Publicação

Fluxo recomendado após mudanças no frontend:

```bash
git checkout main
git pull origin main

git add index.html
git commit -m "Descreva a alteração"
git push origin main
```

Fluxo recomendado após mudanças no backend:

```bash
git checkout main
git pull origin main

git add APPS_SCRIPT_2026_2.gs
git commit -m "Descreva a alteração"
git push origin main
```

Depois disso, atualizar o código no editor do Google Apps Script e publicar uma nova versão do Web App.

## Validação mínima após publicação

Após cada atualização relevante, validar:

1. carregamento da página;
2. lista de atletas vinda da aba `Notas pelada`;
3. fotos dinâmicas vindas da pasta do Drive;
3.1. status público em `status.html`;
4. criação/login por código;
5. salvamento e restauração de rascunho;
6. escolha entre continuar rascunho e começar do zero;
7. ausência de registro em `Controle` antes do envio final;
8. envio completo;
9. envio incompleto controlado;
10. bloqueio de reenvio após finalização.

## Arquivos que não devem ser usados como rota ativa

| Arquivo | Status |
|---|---|
| `pagina_avaliacao.html` | Legado preservado. |
| `pagina_encerramento.html` | Usar apenas quando a votação estiver encerrada. |
| scripts antigos de análise | Referência histórica, não rota de envio da votação 2026.2. |

## Princípio operacional

A rota oficial da rodada 2026.2 é:

```text
index.html
→ APPS_SCRIPT_2026_2.gs
→ planilha operacional AvaliacaoAtletas_2026_2
```

A lista de atletas vem da planilha-fonte. As fotos vêm da pasta oficial do Drive. A aba `Controle` registra apenas finalização.
