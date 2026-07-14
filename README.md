# Avaliação de Atletas

Sistema web para avaliação coletiva dos atletas da pelada, com frontend estático em HTML e backend em Google Apps Script integrado ao Google Sheets e ao Google Drive.

Estado da rodada: **reabertura autorizada — coleta ativa após validação do backend**

Rodada: **2026.2**

Versão operacional:

```text
2026_2-2026-06-19-versionamento
```

## Registro da reabertura

| Campo | Registro |
|---|---|
| Data da autorização | 14/07/2026 |
| Hora da autorização | 08:21:49 — America/Sao_Paulo |
| Decisão | Reabrir a coleta da rodada `2026_2` |
| Regra de preservação | Manter respostas, controle, submissões, credenciais, rascunhos e ranking existentes |
| Avaliadores já finalizados | Permanecem bloqueados contra reenvio pela aba `Controle` |
| Avaliadores ainda não finalizados | Podem autenticar, recuperar rascunho e enviar uma submissão válida |
| Função administrativa | `reabrirColeta2026_2()` |
| Estado público esperado | `aberta` |

A reabertura não reinicia a rodada e não apaga votos. Ela apenas volta o estado administrativo da coleta para `aberta`.

## Snapshot preservado do primeiro encerramento

O encerramento de 10/07/2026 permanece registrado como snapshot histórico anterior à reabertura:

| Campo | Registro |
|---|---|
| Data da publicação da página de encerramento | 10/07/2026 |
| Hora da publicação | 13:53:25 — America/Sao_Paulo |
| Commit da publicação visual | `720585aea66d63276c7bb37b42b63e39f7c239bb` |
| Arquivo exportado naquele encerramento | `AvaliacaoAtletas_2026_2.xlsx` |
| SHA-256 do snapshot XLSX | `0232f4f1ea4dfac817c1a4b47761a2df59c31d3618177364495ac319c464bac1` |
| Tamanho do snapshot | 46.664 bytes |
| Submissões finalizadas naquele momento | 24 |
| Avaliações individuais naquele momento | 713 |
| Atletas no ranking naquele momento | 34 |
| Rascunhos preservados naquele momento | 2 |

Depois que uma nova submissão for aceita, esse XLSX deixa de representar o resultado corrente e deve ser tratado somente como snapshot intermediário. O próximo encerramento deverá recalcular o ranking e gerar um novo XLSX oficial.

## Ordem obrigatória de publicação

1. No Apps Script, executar `statusColeta2026_2()` e confirmar o estado anterior.
2. Executar uma única vez `reabrirColeta2026_2()`.
3. Executar novamente `statusColeta2026_2()` e confirmar:

```text
estado = aberta
aberta = true
erro = vazio
```

4. Executar a validação pública:

```bash
python auditar_repositorio.py publico --expected-state aberta
```

5. Somente depois publicar a restauração de `index.html` e o ajuste de `status.html` contidos na branch de reabertura.

Essa ordem evita expor o formulário enquanto o backend ainda estiver encerrado.

## Documentação autoritativa

O projeto mantém somente três documentos normativos:

| Documento | Finalidade |
|---|---|
| `README.md` | Estado corrente, arquitetura, reabertura e registros históricos. |
| `CONTRATO_OPERACIONAL_2026_2.md` | Regras obrigatórias aplicadas à rodada. |
| `CHECKLIST_PUBLICACAO_2026_2.md` | Procedimentos de publicação, auditoria e encerramento. |

Relatórios transitórios e evidências pontuais permanecem no histórico de commits, pull requests, logs e artefatos, sem criar documentos Markdown concorrentes.

## Arquitetura durante a reabertura

| Componente | Arquivo / aba | Função |
|---|---|---|
| Página pública oficial | `index.html` | Interface pública de votação restaurada. |
| Página de votação preservada | `pagina_avaliacao.html` | Fonte histórica usada para restaurar `index.html`. |
| Página de encerramento | `pagina_encerramento.html` | Mantida para o próximo encerramento. |
| Backend | `APPS_SCRIPT_2026_2.gs` | Autenticação, rascunhos, submissões, estado da coleta e encerramento. |
| Diagnóstico administrativo | `DIAGNOSTICO_2026_2.gs` | Verificação geral somente leitura. |
| Auditor pré-encerramento | `PRE_ENCERRAMENTO_2026_2.gs` | Conferência somente leitura antes do próximo encerramento. |
| Status público | `status.html` | Verificação pública da versão, atletas, imagens e links. |
| Instruções | `instrucoes.html` | Orientações aos avaliadores. |
| Auditor unificado | `auditar_repositorio.py` | Auditoria local e validação pública somente leitura. |

## Rota oficial reaberta

```text
index.html → interface pública de votação
APPS_SCRIPT_2026_2.gs → backend com coleta aberta
AvaliacaoAtletas_2026_2 → dados existentes preservados e novas submissões válidas
```

## Efeito sobre avaliadores e votos

- as 24 submissões já finalizadas permanecem válidas;
- o mesmo avaliador não pode votar novamente enquanto houver registro `Finalizado` em `Controle` para `2026_2`;
- os rascunhos remanescentes permanecem disponíveis para seus respectivos avaliadores;
- novas respostas são acrescentadas às existentes;
- nenhuma linha de `Respostas`, `Controle`, `Submissoes` ou `Credenciais` deve ser apagada para reabrir;
- o ranking existente permanece como snapshot e só deve ser recalculado no próximo encerramento oficial.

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

Os recursos visuais oficiais permanecem:

| Uso | Arquivo | Thumbnail de validação |
|---|---|---|
| Painel e banner | `churrasco-2025-07.jpg` | `w1600` |
| Fundo geral desktop | `background-avaliacao-atletas-2026-2.png` | `w2000` |
| Fundo geral mobile | `background-avaliacao-atletas-2026-2-mobile-portrait.png` | `w1600` |

O endpoint público de imagens permanece somente leitura.

## Próximo encerramento

Quando o novo prazo terminar:

1. executar a auditoria pré-encerramento;
2. conferir submissões em processamento, respostas, controle e rascunhos;
3. autorizar formalmente uma nova execução de `encerrarVotacao2026_2()`;
4. recalcular o ranking e gerar o novo XLSX oficial pela função de encerramento;
5. validar o estado `encerrada`;
6. publicar novamente `pagina_encerramento.html` como `index.html`;
7. registrar as novas contagens e o novo SHA-256 do XLSX.

## Restrições

- não apagar votos ou finalizações existentes;
- não permitir segundo voto de avaliador já finalizado;
- não executar `encerrarVotacao2026_2()` enquanto a nova janela estiver aberta;
- não tratar o XLSX de 10/07/2026 como resultado definitivo após entrada de novos votos;
- não criar tag final enquanto a coleta estiver aberta;
- qualquer novo congelamento deve ocorrer somente depois do próximo encerramento validado.

## Publicação

Mudanças apenas em HTML, Python ou documentação não exigem nova implantação do Apps Script.

A função `reabrirColeta2026_2()` já existe no backend publicado. Não é necessário alterar o arquivo `.gs`; basta executar a função administrativa no projeto correto e validar o estado antes de publicar a rota de votação.