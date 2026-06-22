# Avaliação de Atletas

Sistema web para avaliação coletiva de atletas da pelada, com frontend estático em HTML e backend em Google Apps Script integrado a Google Sheets e Google Drive.

A versão ativa é a rodada **2026.2**, com versão operacional:

```text
2026_2-2026-06-19-versionamento
```

## Arquitetura atual

| Componente | Arquivo / aba | Função |
|---|---|---|
| Página ativa | `index.html` | Interface pública de votação. |
| Backend | `APPS_SCRIPT_2026_2.gs` | Autenticação, atletas, imagens, rascunhos e submissões. |
| Diagnóstico | `DIAGNOSTICO_2026_2.gs` | Verificação somente leitura do ambiente operacional. |
| Status público | `status.html` | Testes públicos de versão, atletas e imagens. |
| Página de encerramento | `pagina_encerramento.html` | Página reservada para depois do encerramento da coleta. |
| Página legada | `pagina_avaliacao.html` | Referência histórica, fora da rota ativa. |
| Contrato | `CONTRATO_OPERACIONAL_2026_2.md` | Regras normativas da rodada. |
| Checklist | `CHECKLIST_PUBLICACAO_2026_2.md` | Validação antes de abrir, atualizar ou encerrar. |
| Auditor local | `auditar_repositorio.py` | Gate estrutural e contratual do repositório. |

## Fonte oficial de atletas

A lista de atletas vem exclusivamente da aba:

```text
Notas pelada
```

Regras:

- fotos no Drive não criam atletas;
- atletas removidos da planilha-fonte deixam de aparecer;
- o frontend não mantém lista fixa de atletas;
- goleiros são identificados pela posição `G` informada na fonte.

## Fotos dinâmicas

As fotos são lidas da pasta configurada em `DRIVE_FOTOS_FOLDER_ID`.

A associação usa o nome do arquivo sem extensão, com normalização simples de acento, caixa e espaçamento. Quando houver mais de uma foto compatível com o mesmo atleta, prevalece a imagem mais recentemente atualizada.

## Imagens de fundo

Os três recursos visuais oficiais são:

| Uso | Arquivo exato | Thumbnail |
|---|---|---|
| Painel principal e banner de encerramento | `churrasco-2025-07.jpg` | `w1600` |
| Fundo global desktop | `background-avaliacao-atletas-2026-2.png` | `w2000` |
| Fundo global mobile retrato | `background-avaliacao-atletas-2026-2-mobile-portrait.png` | `w1600` |

O endpoint público usa o nome exato:

```text
?background=NOME_DO_ARQUIVO&size=TAMANHO
```

Ele é somente leitura e não altera permissões no Drive.

Antes de liberar a votação ou após substituir uma imagem, execute manualmente:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

Somente essas três rotinas administrativas podem usar `setSharing()`.

## Abas operacionais

| Aba | Papel |
|---|---|
| `Credenciais` | Salt e hash do código dos avaliadores. |
| `Rascunho` | Estado parcial por avaliador e rodada. |
| `Controle` | Finalizações válidas usadas para bloquear reenvio. |
| `Respostas` | Votos finais. |
| `Submissoes` | Estado idempotente das submissões. |
| `Ranking` | Resultado recalculado no encerramento. |

A aba `Controle` considera somente:

```text
status = Finalizado
rodada = 2026_2
```

Não existe dependência operacional da aba `Eventos`.

## Autenticação

O avaliador cria ou usa um código pessoal. A credencial é armazenada com salt e hash. Login não registra finalização em `Controle`.

## Rascunho e recuperação

Alterações em posição, nota, velocidade ou movimentação acionam salvamento automático.

Contrato atual:

- debounce aproximado de 1,8 segundo;
- confirmação do salvamento por leitura posterior;
- atrasos de retry `[5000, 15000, 45000, 120000]`;
- pausa após esgotar as tentativas;
- sessão inválida interrompe o autosave;
- o botão manual reinicia o estado de retry;
- começar do zero confirma a remoção remota do rascunho.

Quando houver rascunho, o avaliador escolhe entre continuar, começar do zero ou selecionar outro nome.

## Envio final e idempotência

O fluxo usa:

- `requestId` para acompanhar a execução e consultar `requestStatus`;
- `submissionId` para identificar a submissão lógica e impedir duplicidade.

Regras:

- a tela final só aparece após confirmação do backend;
- uma `submissionId` já processada retorna sucesso idempotente;
- falhas após escrita parcial acionam rollback em `Respostas` e `Controle`;
- `submission_id` é registrado nos cabeçalhos aplicáveis;
- o rascunho é removido somente após sucesso confirmado;
- avaliações incompletas não são gravadas como completas.

## Processamento pesado

Durante submissões individuais não são executados:

- ranking completo;
- consistência de avaliadores;
- outliers;
- Bradley–Terry;
- comparativos;
- exportação XLSX.

Essas rotinas ficam para o encerramento.

## Diagnóstico somente leitura

A função pública manual é:

```js
diagnostico2026_2()
```

Ela redireciona para `diagnosticoSomenteLeitura2026_2()`.

O diagnóstico:

- retorna `readOnly: true`;
- não escreve em planilhas;
- não altera permissões;
- verifica as abas operacionais, inclusive `Submissoes`;
- verifica atletas, goleiros e fotos;
- verifica os três arquivos de imagem.

## Status público

`status.html` consulta somente:

- `ping=1`;
- `athletes=1`;
- `background=churrasco-2025-07.jpg&size=w1600`;
- `background=background-avaliacao-atletas-2026-2.png&size=w2000`;
- `background=background-avaliacao-atletas-2026-2-mobile-portrait.png&size=w1600`.

A aprovação exige o carregamento real das imagens, não apenas a presença de uma URL no JSON.

## Versionamento

O endpoint `ping=1` deve retornar:

```js
{
  ok: true,
  rodada: "2026_2",
  versao: "2026_2-2026-06-19-versionamento"
}
```

`index.html`, `status.html` e `pagina_encerramento.html` mantêm `EXPECTED_BACKEND_VERSION` com o mesmo valor.

## Encerramento da rodada

Ao finalizar a coleta, execute manualmente:

```js
encerrarVotacao2026_2()
```

A rotina recalcula o ranking da rodada, exporta `AvaliacaoAtletas_2026_2.xlsx` e preserva os dados operacionais necessários para conferência.

## Auditoria obrigatória

Após qualquer alteração relevante:

```bash
python auditar_repositorio.py
python auditar_repositorio.py --strict
```

Os dois comandos devem terminar com:

```text
Auditoria aprovada. Nenhuma falha encontrada.
```

Quando Node.js estiver instalado, o auditor também executa `node --check` nos scripts JavaScript. Sem Node.js, as validações contratuais e estruturais permanecem ativas.

## Publicação

Mudanças somente em HTML ou documentação não exigem nova implantação do Apps Script.

Mudanças em `APPS_SCRIPT_2026_2.gs` ou `DIAGNOSTICO_2026_2.gs` exigem atualização do projeto Google Apps Script e, quando aplicável, nova implantação do Web App.

Antes de abrir ou encerrar a votação, siga integralmente `CHECKLIST_PUBLICACAO_2026_2.md`.