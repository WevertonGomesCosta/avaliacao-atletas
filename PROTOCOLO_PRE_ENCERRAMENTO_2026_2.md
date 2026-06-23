# Protocolo de auditoria pré-encerramento — 2026.2

Esta fase é estritamente somente leitura. Ela confere o estado da coleta, a integridade dos votos e a consistência entre `Respostas`, `Controle` e `Submissoes`.

## Regra principal

Não executar `encerrarVotacao2026_2()` nesta fase.

## Procedimento

1. Atualizar a branch `audit/pre-encerramento-2026-2`.
2. Executar as auditorias local e estrita.
3. Confirmar publicamente que a coleta permanece `aberta`.
4. Copiar `PRE_ENCERRAMENTO_2026_2.gs` para um arquivo `PreEncerramento.gs` no projeto Apps Script.
5. Salvar sem criar nova implantação.
6. Executar somente `auditoriaPreEncerramento2026_2()`.
7. Copiar integralmente o JSON retornado e interromper o procedimento.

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

Após a execução, rodar novamente:

```bash
python validar_implantacao_publica_2026_2.py --expected-state aberta
```

A autorização final para o encerramento deve ocorrer apenas em etapa posterior e de forma explícita.
