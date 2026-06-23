# Contrato operacional — Avaliação de Atletas 2026.2

## 1. Hierarquia documental

As únicas fontes documentais normativas são:

1. `CONTRATO_OPERACIONAL_2026_2.md` — regras obrigatórias;
2. `CHECKLIST_PUBLICACAO_2026_2.md` — execução operacional;
3. `README.md` — visão geral e arquitetura.

Protocolos transitórios, relatórios de auditoria e registros de publicação devem permanecer no histórico Git, nos pull requests e nos logs, sem criar documentos concorrentes.

## 2. Rota oficial e versão

A rota ativa é:

```text
index.html → APPS_SCRIPT_2026_2.gs → AvaliacaoAtletas_2026_2
```

Versão operacional:

```text
2026_2-2026-06-19-versionamento
```

`pagina_avaliacao.html` é legado. `pagina_encerramento.html` só pode substituir a votação após o encerramento validado.

## 3. Fonte oficial de atletas

A lista vem exclusivamente da aba `Notas pelada`.

Regras:

- fotos no Drive não criam atletas;
- atletas removidos da fonte deixam de aparecer;
- o frontend não mantém lista fixa;
- goleiros dependem da posição `G` na fonte.

## 4. Fotos e fundos

As imagens vêm da pasta configurada em `DRIVE_FOTOS_FOLDER_ID`.

| Camada | Arquivo | Validação |
|---|---|---|
| Painel e banner | `churrasco-2025-07.jpg` | `w1600` |
| Fundo geral desktop | `background-avaliacao-atletas-2026-2.png` | `w2000` |
| Fundo geral mobile | `background-avaliacao-atletas-2026-2-mobile-portrait.png` | `w1600` |

Regras obrigatórias:

- nomes com extensão e correspondência exata;
- `index.html`, `status.html`, `instrucoes.html`, `pagina_encerramento.html` e `pagina_avaliacao.html` referenciam o mesmo par de arquivos de fundo geral;
- cada página seleciona o arquivo desktop ou mobile conforme o viewport;
- `index.html` e `status.html` usam camada fixa com `background-size: cover` no mobile;
- as demais páginas podem manter composição de camadas específica ao seu layout, sem introduzir outro arquivo de fundo geral;
- fallback mobile pode usar o arquivo desktop;
- o endpoint `background` é somente leitura;
- alterações de compartilhamento ficam restritas às rotinas administrativas.

Rotinas administrativas:

```javascript
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

## 5. Abas operacionais

| Aba | Papel |
|---|---|
| `Credenciais` | Autenticação dos avaliadores. |
| `Rascunho` | Estado parcial por avaliador e rodada. |
| `Controle` | Finalizações válidas. |
| `Respostas` | Votos finais. |
| `Submissoes` | Estado idempotente das submissões. |
| `Ranking` | Resultado recalculado no encerramento. |

`Controle` só bloqueia reenvio quando houver `status = Finalizado` e `rodada = 2026_2`.

Não existe dependência operacional da aba `Eventos`.

## 6. Autenticação

O avaliador cria ou usa um código pessoal. Credenciais usam salt e hash. Login não registra finalização em `Controle`.

## 7. Rascunho

Contrato obrigatório:

- autosave após alteração de posição, nota, velocidade ou movimentação;
- debounce aproximado de 1,8 segundo;
- confirmação por leitura posterior;
- retries `[5000, 15000, 45000, 120000]`;
- pausa após esgotar tentativas;
- sessão inválida interrompe autosave;
- salvamento manual reinicia o retry;
- começar do zero exige confirmação remota;
- rascunho só é removido após envio final confirmado.

Durante votação aberta, rascunhos ativos devem ser preservados. No encerramento, rascunhos remanescentes permanecem como evidência histórica e não são apagados automaticamente.

## 8. Submissão e idempotência

O envio usa:

- `requestId` para acompanhamento;
- `submissionId` para identidade lógica e idempotência.

Regras:

- a tela final só aparece após confirmação do backend;
- a mesma `submissionId` retorna sucesso idempotente;
- escrita parcial em `Respostas` e `Controle` é revertida em caso de falha;
- avaliações incompletas não são gravadas como completas;
- `doPost()` usa `ScriptLock`.

## 9. Processamento pesado

Submissões individuais não executam ranking completo, consistência, outliers, Bradley–Terry, comparativos ou XLSX.

A rota oficial de encerramento executa somente o escopo implementado: recálculo do ranking e exportação do XLSX oficial.

## 10. Estado da coleta

Estados válidos:

```text
aberta → encerrando → encerrada
                 ↘ erro
```

Regras:

- autenticação, salvamento, limpeza de rascunho e envio final exigem `aberta`;
- `encerrarVotacao2026_2()` usa o mesmo `ScriptLock` do `doPost()`;
- durante `encerrando`, novas gravações ficam bloqueadas;
- sucesso grava relatório, horário final e estado `encerrada`;
- falha após início grava estado `erro` e tenta restaurar ranking e XLSX anterior;
- `reabrirColeta2026_2()` exige diagnóstico e autorização separados.

## 11. Diagnósticos somente leitura

### Diagnóstico geral

```javascript
diagnostico2026_2()
```

Deve redirecionar para `diagnosticoSomenteLeitura2026_2()` e não escrever em planilhas nem alterar permissões.

### Pré-encerramento

```javascript
auditoriaPreEncerramento2026_2()
```

Deve retornar `readOnly: true`, conferir `Respostas`, `Controle`, `Submissoes`, `Rascunho`, atletas e estabilidade do snapshot.

A auditoria nunca autoriza automaticamente o encerramento.

## 12. Auditor Python unificado

O único script Python oficial é `auditar_repositorio.py`.

Modos permitidos:

```bash
python auditar_repositorio.py
python auditar_repositorio.py --strict
python auditar_repositorio.py pre-encerramento
python auditar_repositorio.py publico --expected-state aberta
python auditar_repositorio.py completo --strict --expected-state aberta
```

Contratos:

- o modo padrão executa toda a auditoria estática, incluindo o pré-encerramento;
- `pre-encerramento` executa somente o gate estático específico;
- `publico` usa exclusivamente GET/JSONP;
- `completo` executa auditoria local e validação pública;
- nenhum modo autentica, envia POST ou executa funções administrativas;
- o código de saída é `0` apenas quando não houver falhas.

## 13. Encerramento

Pré-condições:

- votação oficialmente concluída;
- auditorias local, estrita, pública e pré-encerramento aprovadas;
- `submissoesEmProcessamento = 0`;
- respostas registradas iguais às esperadas;
- nenhuma anomalia bloqueante;
- decisão registrada sobre rascunhos remanescentes;
- autorização explícita do responsável.

Execução única:

```javascript
encerrarVotacao2026_2()
```

Resultado esperado:

- `status = sucesso`;
- `estado = encerrada`;
- contagens coerentes com a auditoria final;
- ranking recalculado;
- `xlsxUrl` e `xlsxFileId` preenchidos;
- apenas um XLSX oficial rastreado.

Não repetir a função após sucesso.

## 14. Publicação visual

A página de encerramento só pode ser publicada após:

- estado público e administrativo `encerrada`;
- ranking conferido;
- XLSX conferido;
- registro final preenchido.

A alteração visual é separada da execução do backend.

## 15. Gates obrigatórios

```bash
python auditar_repositorio.py
python auditar_repositorio.py --strict
python auditar_repositorio.py pre-encerramento
python auditar_repositorio.py publico --expected-state aberta
```

Alternativamente, a sequência pode ser executada de forma integrada:

```bash
python auditar_repositorio.py completo --strict --expected-state aberta
```

Depois do encerramento:

```bash
python auditar_repositorio.py publico --expected-state encerrada
```

Todos os comandos devem terminar sem falhas.
