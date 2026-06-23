# Protocolo de auditoria pré-encerramento — 2026.2

Esta fase é estritamente somente leitura. Ela confere o estado da coleta, a integridade dos votos e a consistência entre `Respostas`, `Controle` e `Submissoes`.

## Regra principal

Não executar `encerrarVotacao2026_2()` nesta fase.

## Procedimento local

```bash
git switch main
git pull --ff-only origin main
git fetch origin
git switch --track origin/audit/pre-encerramento-2026-2

python -m py_compile auditar_pre_encerramento.py
python auditar_repositorio.py
python auditar_repositorio.py --strict
python auditar_pre_encerramento.py
python validar_implantacao_publica_2026_2.py --expected-state aberta

git status -sb
git log -3 --oneline
```

Todos os comandos devem terminar sem falhas e a coleta pública deve continuar `aberta`.

## Execução manual no Apps Script

1. Criar um arquivo chamado `PreEncerramento.gs` no projeto ativo.
2. Copiar integralmente a visualização **Raw** de `PRE_ENCERRAMENTO_2026_2.gs`.
3. Salvar o projeto sem criar nova implantação.
4. Executar somente `auditoriaPreEncerramento2026_2()`.
5. Copiar integralmente o JSON retornado no log.
6. Interromper o procedimento.

A rotina não adquire trava, não grava dados, não recalcula ranking e não exporta XLSX.

## Critério mínimo

O relatório deve conter:

```text
readOnly = true
ok = true
snapshotEstavel = true
prontoParaSolicitarAutorizacao = true
autorizadoExecutarEncerramento = false
estadoColeta = aberta
submissoesEmProcessamento = 0
```

Rascunhos de não finalizados e submissões antigas com erro sem escrita residual são avisos. Duplicidades, avaliações incompletas, submissões em processamento, inconsistências entre abas ou mudança do snapshot durante a leitura são bloqueios.

## Registro da auditoria de 22/06/2026

A execução manual concluída às 22:35 BRT retornou:

- `readOnly = true`;
- `ok = true`;
- `snapshotEstavel = true`;
- `prontoParaSolicitarAutorizacao = true`;
- `autorizadoExecutarEncerramento = false`;
- 34 atletas na fonte oficial;
- 3 avaliadores finalizados;
- 99 respostas registradas e 99 esperadas;
- 3 submissões finalizadas;
- 0 submissões em processamento;
- 0 submissões com erro;
- nenhuma anomalia bloqueante.

Foram encontrados quatro rascunhos ativos de avaliadores ainda não finalizados:

- Douglas Pimpim;
- Garrafa;
- Mateus Pizuim;
- Weverton.

### Decisão operacional

Como a votação permanece aberta, os quatro rascunhos devem ser preservados integralmente. Não excluir, limpar, migrar, consolidar ou alterar essas linhas enquanto a coleta estiver em andamento.

Os rascunhos permanecem evidência de avaliações em curso e não constituem anomalia. Eles deverão ser reavaliados apenas na auditoria final imediatamente anterior ao encerramento.

Enquanto a coleta estiver aberta:

- manter autosave e recuperação normais;
- permitir que os respectivos avaliadores retomem e concluam a avaliação;
- não executar limpeza administrativa de `Rascunho`;
- não executar `encerrarVotacao2026_2()`;
- repetir a auditoria pré-encerramento antes de qualquer autorização futura.

## Validação posterior

Após a execução manual foi executado novamente:

```bash
python validar_implantacao_publica_2026_2.py --expected-state aberta
```

A validação pública foi aprovada sem falhas, confirmando que a coleta continuou aberta e que a auditoria não alterou a implantação.

## Próxima frente

Com esta auditoria registrada, a próxima frente é o monitoramento somente leitura da votação ativa. O objetivo é acompanhar o estado público e repetir a auditoria completa somente quando houver intenção real de encerrar a coleta.

A autorização final para o encerramento deve ocorrer apenas em etapa posterior e de forma explícita.
