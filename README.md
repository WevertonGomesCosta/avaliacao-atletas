# Avaliação de Atletas

Sistema web para avaliação coletiva dos atletas da pelada, com frontend estático em HTML e backend em Google Apps Script integrado ao Google Sheets e ao Google Drive.

Estado da rodada: **encerrada e congelada**

Rodada: **2026.2**

Versão operacional:

```text
2026_2-2026-06-19-versionamento
```

## Registro final do encerramento

| Campo | Registro |
|---|---|
| Estado final | `encerrada` |
| Data da publicação da página de encerramento | 10/07/2026 |
| Hora da publicação da página de encerramento | 13:53:25 — America/Sao_Paulo |
| Commit da publicação visual | `720585aea66d63276c7bb37b42b63e39f7c239bb` |
| Arquivo XLSX oficial | `AvaliacaoAtletas_2026_2.xlsx` |
| SHA-256 do XLSX auditado | `0232f4f1ea4dfac817c1a4b47761a2df59c31d3618177364495ac319c464bac1` |
| Tamanho do XLSX auditado | 46.664 bytes |
| Submissões finalizadas | 24 |
| Avaliações individuais registradas | 713 |
| Atletas no ranking final | 34 |
| Rascunhos preservados como evidência | 2 |

As contagens acima foram conferidas no XLSX oficial exportado após o encerramento. Os rascunhos remanescentes foram preservados e não integram as 24 submissões finalizadas.

## Estado congelado

A rodada 2026.2 não deve receber novas alterações funcionais.

São permitidas apenas correções estritamente documentais ou de preservação histórica, sem reabrir a coleta, recalcular resultados, substituir o XLSX oficial ou alterar os votos registrados.

Uma rodada futura deve usar nova identificação, nova documentação operacional e novo ciclo de publicação, sem reutilizar o estado desta rodada.

## Documentação autoritativa

O projeto mantém somente três documentos normativos:

| Documento | Finalidade |
|---|---|
| `README.md` | Visão geral, arquitetura, encerramento e estado congelado. |
| `CONTRATO_OPERACIONAL_2026_2.md` | Regras obrigatórias aplicadas à rodada. |
| `CHECKLIST_PUBLICACAO_2026_2.md` | Procedimento operacional de publicação, auditoria e encerramento. |

Relatórios transitórios e evidências pontuais permanecem no histórico de commits, pull requests, logs de execução e no XLSX final, sem criar documentos Markdown concorrentes.

## Arquitetura final

| Componente | Arquivo / aba | Função no estado final |
|---|---|---|
| Página pública oficial | `index.html` | Informa que a avaliação foi encerrada. |
| Página de encerramento | `pagina_encerramento.html` | Fonte da página pública final. |
| Página de votação preservada | `pagina_avaliacao.html` | Cópia histórica da interface usada durante a coleta; fora da rota ativa. |
| Backend | `APPS_SCRIPT_2026_2.gs` | Preserva autenticação, dados, submissões e rotinas de encerramento da rodada. |
| Diagnóstico administrativo | `DIAGNOSTICO_2026_2.gs` | Verificação geral somente leitura. |
| Auditor pré-encerramento | `PRE_ENCERRAMENTO_2026_2.gs` | Conferência somente leitura usada antes do encerramento. |
| Status público | `status.html` | Verificação pública da versão, atletas e imagens. |
| Instruções | `instrucoes.html` | Orientação histórica aos avaliadores. |
| Auditor unificado | `auditar_repositorio.py` | Auditoria local e validação pública somente leitura. |

## Rota oficial encerrada

```text
index.html → página pública de encerramento
pagina_avaliacao.html → interface histórica de votação, fora da rota ativa
APPS_SCRIPT_2026_2.gs → backend preservado e com coleta encerrada
```

`index.html` e `pagina_encerramento.html` representam a página final. `pagina_avaliacao.html` não deve voltar a ser publicada como rota principal sem um procedimento formal e separado de reabertura.

## Fonte oficial de atletas

A lista utilizada durante a rodada veio exclusivamente da aba:

```text
Notas pelada
```

Regras preservadas:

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

O endpoint público de imagens permanece somente leitura:

```text
?background=NOME_DO_ARQUIVO&size=TAMANHO
```

## Abas preservadas no XLSX final

| Aba | Conteúdo |
|---|---|
| `Respostas` | 713 avaliações individuais registradas. |
| `Submissoes` | 24 submissões finalizadas e seus identificadores idempotentes. |
| `Credenciais` | Registro operacional das credenciais utilizadas. |
| `Controle` | 24 finalizações válidas da rodada. |
| `Rascunho` | Dois rascunhos remanescentes preservados como evidência. |
| `Ranking` | Resultado final de 34 atletas. |

## Encerramento e validação

A função oficial usada no encerramento é:

```javascript
encerrarVotacao2026_2()
```

A validação pública pós-encerramento deve usar:

```bash
python auditar_repositorio.py publico --expected-state encerrada
```

A auditoria não autentica avaliadores, não envia votos e não altera dados.

## Política de preservação

- não executar novamente `encerrarVotacao2026_2()` após sucesso;
- não executar `reabrirColeta2026_2()` sem novo diagnóstico e autorização formal;
- não editar manualmente `Ranking`, `Respostas`, `Controle` ou `Submissoes`;
- não substituir o XLSX oficial sem registrar nova auditoria e novo hash;
- não alterar a rota pública para a página de votação;
- manter o repositório privado e congelado para referência histórica;
- usar a tag `v2026.2-final` como referência definitiva do código encerrado.

## Publicação

Mudanças apenas em HTML, Python ou documentação não exigem nova implantação do Apps Script.

Mudanças em arquivos `.gs` exigiriam atualização do projeto Apps Script; no estado congelado, essas mudanças não devem ser realizadas.

O histórico anterior ao encerramento permanece documentado em `CONTRATO_OPERACIONAL_2026_2.md` e `CHECKLIST_PUBLICACAO_2026_2.md`.