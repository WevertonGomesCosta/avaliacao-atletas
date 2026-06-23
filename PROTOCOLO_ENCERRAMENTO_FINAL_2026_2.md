# Protocolo final de encerramento — Avaliação de Atletas 2026.2

## Objetivo

Definir a sequência controlada para executar `encerrarVotacao2026_2()` após o término oficial da votação. A inclusão deste documento não autoriza nem executa o encerramento.

## Pré-condições obrigatórias

Antes de qualquer autorização:

- votação oficialmente concluída;
- `main` limpa e sincronizada com `origin/main`;
- nenhuma alteração pendente para a rodada;
- Apps Script versão 29 na implantação ativa;
- implantação mantida no ID `AKfycbxftw_r_sSRHhdUebWZ_0DbPsw9m0rpbr-AEQf1TxyqLpTJRzWSYP1TnUzfFpSKCAuHCA`;
- coleta pública em `estado = aberta` e `aberta = true`;
- `auditoriaPreEncerramento2026_2()` executada imediatamente antes;
- `readOnly = true`;
- `ok = true`;
- `snapshotEstavel = true`;
- `prontoParaSolicitarAutorizacao = true`;
- `autorizadoExecutarEncerramento = false`;
- `submissoesEmProcessamento = 0`;
- respostas registradas iguais às esperadas;
- anomalias bloqueantes ausentes;
- rascunhos remanescentes revisados e com decisão registrada.

Rascunhos de avaliadores não finalizados podem permanecer quando houver decisão explícita de encerrar sem esses votos. Não devem ser apagados durante o procedimento.

## Gate local final

```bash
git switch main
git pull --ff-only origin main
git status -sb
git log -3 --oneline

python -m py_compile auditar_pre_encerramento.py
python auditar_repositorio.py
python auditar_repositorio.py --strict
python auditar_pre_encerramento.py
python validar_implantacao_publica_2026_2.py --expected-state aberta
```

Todos os comandos devem terminar sem falhas.

## Auditoria final no Apps Script

Executar somente:

```javascript
auditoriaPreEncerramento2026_2()
```

Copiar integralmente o JSON e confirmar os critérios anteriores. Se qualquer valor divergir, interromper.

## Autorização explícita

A execução exige mensagem posterior e inequívoca do responsável:

```text
AUTORIZO a execução única de encerrarVotacao2026_2() para a rodada 2026.2 com base na auditoria final apresentada.
```

## Execução única

Após autorização:

1. selecionar `encerrarVotacao2026_2` no projeto Apps Script ativo;
2. executar uma única vez;
3. não iniciar segunda execução enquanto a primeira estiver em andamento;
4. copiar integralmente o JSON do log.

`doPost()` e `encerrarVotacao2026_2()` usam o mesmo `ScriptLock`. Votos, rascunhos e encerramento são serializados pela mesma trava.

Não repetir a função após sucesso: uma nova execução recalcularia o ranking e substituiria novamente o XLSX oficial.

## Critérios de sucesso

O relatório deve conter:

```text
status = sucesso
rodada = 2026_2
estado = encerrada
iniciadoEm preenchido
encerradoEm preenchido
xlsxUrl preenchido
xlsxFileId preenchido
```

Também conferir:

- avaliadores finalizados iguais à auditoria final;
- respostas registradas iguais à auditoria final;
- atletas no ranking iguais ao total esperado;
- `xlsxSubstituido` coerente com a existência de arquivo anterior.

## Validação pós-encerramento

```bash
python validar_implantacao_publica_2026_2.py --expected-state encerrada
```

No Apps Script, executar somente:

```javascript
statusColeta2026_2()
```

Esperado:

```text
estado = encerrada
aberta = false
erro vazio
encerradoEm preenchido
ultimoRelatorio.status = sucesso
```

## Conferência dos artefatos

### Ranking

Confirmar cabeçalho, quantidade de atletas, número de votos, métricas preenchidas e ausência de linhas internas vazias. Não editar manualmente.

### XLSX oficial

Abrir `xlsxUrl` e confirmar nome `AvaliacaoAtletas_2026_2.xlsx`, abas esperadas, dados da rodada legíveis e `xlsxFileId` igual ao relatório administrativo.

## Tratamento de falha

Se ocorrer falha:

1. não repetir imediatamente;
2. registrar erro e JSON;
3. executar `statusColeta2026_2()`;
4. executar o validador com `--expected-state erro` quando o estado tiver sido alterado;
5. conferir rollback de ranking e XLSX;
6. não publicar resultados;
7. não executar `reabrirColeta2026_2()` sem diagnóstico e autorização separados.

## Rascunhos após o encerramento

O encerramento não exige limpeza da aba `Rascunho`. Após o fechamento, novos autosaves e envios ficam bloqueados; as linhas remanescentes permanecem como evidência histórica.

## Publicação visual

A publicação de `pagina_encerramento.html` é uma frente separada. Somente iniciar após estado `encerrada`, ranking e XLSX conferidos e evidências registradas. Não alterar `index.html` no mesmo procedimento do backend.

## Registro obrigatório

```text
Data/hora de início:
Data/hora de conclusão:
Responsável pela autorização:
Commit da main:
Versão do Apps Script:
ID da implantação:
Estado final:
Avaliadores finalizados:
Respostas registradas:
Atletas no ranking:
XLSX URL:
XLSX File ID:
XLSX substituído:
Resultado da validação pública:
Observações:
```
