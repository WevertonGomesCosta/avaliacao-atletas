# Avaliação de Atletas

Sistema web para avaliação coletiva dos atletas da pelada, com frontend estático em HTML e backend em Google Apps Script integrado ao Google Sheets e ao Google Drive.

Rodada ativa: **2026.2**

Versão operacional:

```text
2026_2-2026-06-19-versionamento
```

## Documentação autoritativa

O projeto mantém somente três documentos normativos:

| Documento | Finalidade |
|---|---|
| `README.md` | Visão geral, arquitetura e operação corrente. |
| `CONTRATO_OPERACIONAL_2026_2.md` | Regras obrigatórias da rodada. |
| `CHECKLIST_PUBLICACAO_2026_2.md` | Procedimento operacional de publicação, auditoria e encerramento. |

Relatórios históricos, protocolos transitórios e evidências pontuais devem permanecer no histórico de commits, pull requests e logs de execução, não em novos documentos Markdown concorrentes.

## Arquitetura atual

| Componente | Arquivo / aba | Função |
|---|---|---|
| Página ativa | `index.html` | Interface pública de votação. |
| Backend | `APPS_SCRIPT_2026_2.gs` | Autenticação, atletas, imagens, rascunhos, submissões e encerramento. |
| Diagnóstico administrativo | `DIAGNOSTICO_2026_2.gs` | Verificação geral somente leitura. |
| Auditor pré-encerramento | `PRE_ENCERRAMENTO_2026_2.gs` | Conferência somente leitura de votos, abas e estado operacional. |
| Status público | `status.html` | Verificação pública da versão, atletas e imagens. |
| Instruções | `instrucoes.html` | Orientação aos avaliadores. |
| Página de encerramento | `pagina_encerramento.html` | Página reservada para depois do encerramento. |
| Página legada | `pagina_avaliacao.html` | Referência histórica, fora da rota ativa. |
| Auditor unificado | `auditar_repositorio.py` | Auditoria local, pré-encerramento e validação pública GET. |

## Rota oficial

```text
index.html → APPS_SCRIPT_2026_2.gs → AvaliacaoAtletas_2026_2
```

`pagina_avaliacao.html` não integra a rota ativa.

## Fonte oficial de atletas

A lista vem exclusivamente da aba:

```text
Notas pelada
```

Regras:

- fotos no Drive não criam atletas;
- atletas removidos da planilha-fonte deixam de aparecer;
- o frontend não mantém lista fixa;
- goleiros dependem da posição `G` na fonte.

## Fotos e imagens de fundo

As fotos vêm da pasta configurada em `DRIVE_FOTOS_FOLDER_ID`.

Os três recursos visuais oficiais são:

| Uso | Arquivo | Thumbnail de validação |
|---|---|---|
| Painel e banner | `churrasco-2025-07.jpg` | `w1600` |
| Fundo geral desktop | `background-avaliacao-atletas-2026-2.png` | `w2000` |
| Fundo geral mobile | `background-avaliacao-atletas-2026-2-mobile-portrait.png` | `w1600` |

Todas as páginas HTML usam os mesmos arquivos de fundo geral do `index.html`. O endpoint público é somente leitura:

```text
?background=NOME_DO_ARQUIVO&size=TAMANHO
```

Rotinas administrativas de preparação:

```javascript
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

Somente essas rotinas podem alterar compartilhamento no Drive.

## Abas operacionais

| Aba | Papel |
|---|---|
| `Credenciais` | Salt e hash dos códigos. |
| `Rascunho` | Estado parcial por avaliador e rodada. |
| `Controle` | Finalizações válidas. |
| `Respostas` | Votos finais. |
| `Submissoes` | Estado idempotente das submissões. |
| `Ranking` | Resultado recalculado no encerramento. |

`Controle` bloqueia reenvio somente quando houver `status = Finalizado` e `rodada = 2026_2`.

## Rascunhos e envio final

O rascunho usa autosave com confirmação posterior e retries progressivos. O envio final usa:

- `requestId` para acompanhar a requisição;
- `submissionId` para garantir idempotência.

O rascunho só é removido após confirmação do envio. Falhas parciais acionam rollback de `Respostas` e `Controle`.

## Processamento pesado

Durante submissões individuais não são executados ranking, consistência, outliers, Bradley–Terry, comparativos ou exportação XLSX.

O encerramento oficial executa somente o fluxo implementado em `encerrarVotacao2026_2()`: bloqueio da coleta, recálculo do ranking, exportação do XLSX e registro do relatório operacional.

## Auditor unificado

Auditoria local completa:

```bash
python auditar_repositorio.py
python auditar_repositorio.py --strict
```

Auditoria estática focada no pré-encerramento:

```bash
python auditar_repositorio.py pre-encerramento
```

Validação pública somente leitura:

```bash
python auditar_repositorio.py publico --expected-state aberta
```

Execução integrada local, pré-encerramento e pública:

```bash
python auditar_repositorio.py completo --strict --expected-state aberta
```

No Apps Script, a auditoria administrativa autorizada é:

```javascript
auditoriaPreEncerramento2026_2()
```

A auditoria não autoriza automaticamente o encerramento.

## Encerramento

Após votação concluída, auditoria final aprovada e autorização explícita, executar uma única vez:

```javascript
encerrarVotacao2026_2()
```

Depois, validar:

```bash
python auditar_repositorio.py publico --expected-state encerrada
```

As regras completas estão no contrato e a sequência operacional está no checklist.

## Publicação

Mudanças apenas em HTML, Python ou documentação não exigem nova implantação do Apps Script.

Mudanças em arquivos `.gs` exigem atualização do projeto Apps Script e, quando aplicável, nova versão da implantação existente.

Antes de publicar ou encerrar, seguir integralmente `CHECKLIST_PUBLICACAO_2026_2.md`.
