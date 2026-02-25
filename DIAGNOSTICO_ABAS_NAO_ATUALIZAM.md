# Diagnóstico: abas finais não atualizam junto com Ranking

## Sintoma
A aba `Ranking` atualiza, mas as abas derivadas (consistência, dados finais e comparativos) às vezes não atualizam no mesmo submit.

## Causas mais prováveis no script enviado

1. **Erros são engolidos no fluxo do `submitVotes_`**
   - No seu fluxo, cada etapa pós-ranking está em `try/catch` separado e apenas faz `Logger.log(...)` no erro.
   - Isso faz o `POST` retornar sucesso mesmo quando as abas seguintes falham.

2. **Tempo de execução alto dentro do `doPost`**
   - Você executa, no mesmo request:
     - ranking,
     - consistência,
     - dados finais,
     - 3 comparativos.
   - Em Apps Script Web App, esse pipeline pode exceder tempo/quotas dependendo do volume.
   - Resultado típico: as primeiras etapas (ex.: `Ranking`) gravam, as últimas não concluem.

3. **Dependência de planilha externa nos comparativos**
   - As funções de comparação usam `SpreadsheetApp.openByUrl(...)` em uma planilha externa.
   - Se houver problema de permissão/timeout, essas etapas falham isoladamente.

4. **Dependência de ordem entre abas derivadas**
   - `compararComPlanilhaNotasUsandoMediasFinais()` depende de `Médias Finais` já atualizada.
   - Se `gerarDadosFinaisCompletos()` falhar antes, comparativos seguintes falham também.

## Como confirmar rapidamente

1. Abra **Executions** no Apps Script.
2. Filtre por `doPost` e veja logs do mesmo horário do envio.
3. Procure mensagens como:
   - `Erro na consistência: ...`
   - `Erro nos dados finais: ...`
   - `compararComPlanilhaNotasUsandoMediasFinais erro ...`

## Correção recomendada (mais estável)

### A) Tirar processamento pesado do caminho síncrono do `doPost`
- Em `submitVotes_`, manter apenas:
  - salvar votos,
  - atualizar `Controle`,
  - remover rascunho,
  - atualizar `Ranking`.
- Mover as demais abas para função assíncrona disparada por trigger (time-driven curto, ex.: a cada 1 min) ou por fila.

### B) Registrar status em aba de jobs
- Criar aba `Jobs` com:
  - timestamp,
  - etapa,
  - status,
  - mensagem de erro.
- Assim você não depende só de `Logger.log`.

### C) Falha explícita quando necessário
- Se você quer “tudo ou nada”, não engolir erro silenciosamente.
- Em vez de apenas logar, retornar status parcial ao frontend (ex.: `status: "sucesso_parcial"`).

## Patch mínimo sugerido no seu script atual

1. Em `submitVotes_`, trocar bloco pós-ranking por algo enxuto:
- manter `updateRanking_(ss)`;
- chamar `agendarAtualizacoesDerivadas_()`.

2. Criar:
- `agendarAtualizacoesDerivadas_()` -> grava job simples (ou seta flag em PropertiesService);
- `processarAtualizacoesDerivadas_()` -> executa consistência/dados finais/comparativos fora do `doPost`.

Isso elimina o gargalo principal e aumenta confiabilidade das abas finais.

## Observação prática
Mesmo com `LockService`, ele só protege concorrência; não resolve timeout de pipeline pesado dentro do request HTTP.
