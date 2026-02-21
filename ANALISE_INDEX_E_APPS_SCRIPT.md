# Análise técnica — `index.html` x Google Apps Script

## Escopo avaliado
- Frontend: `index.html` do repositório.
- Backend: código de Apps Script enviado na solicitação (GET/POST com `check`, `draft`, `count`, `saveDraft`, `clearDraft` e submit final).

## Resumo executivo
A integração está **funcional e coerente** para o fluxo principal (confirmar identidade, validar duplicidade, salvar rascunho, enviar avaliação final e atualizar ranking). O frontend conversa com os mesmos contratos esperados pelo Apps Script (`?check=`, `?draft=`, `?count=1`, `POST action=saveDraft/clearDraft`, `POST final com votos`).

Pontos de atenção mais relevantes:
1. Há perda de granularidade de nota na camada de exibição e persistência (UI usa step 0.5, mas exibe inteiro e backend arredonda para inteiro).
2. A hora exibida ao restaurar rascunho não reflete o horário real salvo no servidor.
3. A validação de duplicidade depende de igualdade textual estrita do nome (sensível a variações de espaços/capitalização entre ambientes).

## Compatibilidade de contrato (frontend ↔ backend)

### 1) Verificação de duplicata
- Frontend chama `GET ?check=<nome>` antes de iniciar a sessão. ✅
- Backend retorna `{ exists: true|false }`. ✅

### 2) Carregamento de rascunho
- Frontend chama `GET ?draft=<nome>` e espera `{ draft, savedAt }`. ✅
- Backend retorna exatamente esse formato quando encontra rascunho válido. ✅

### 3) Contador de votantes
- Frontend chama `GET ?count=1` e espera `{ count }`. ✅
- Backend retorna contagem com base na aba `Controle`. ✅

### 4) Salvamento/remoção de rascunho
- Frontend envia `POST` com `{ action:"saveDraft", avaliador, state }` e `{ action:"clearDraft", avaliador }`. ✅
- Backend implementa ambos com upsert/remoção na aba `Rascunho`. ✅

### 5) Envio final
- Frontend envia `POST` com `{ avaliador, votos:[...] }`, incluindo `atleta`, `posicao`, `nota`, `velocidade`, `movimentacao`. ✅
- Backend recebe, sanitiza, grava em `Respostas`, marca `Controle`, remove rascunho e recalcula `Ranking`. ✅

## Achados e riscos

### A. Granularidade de notas inconsistente (Médio)
- Os sliders permitem `step="0.5"`, mas o texto de UI usa `parseInt`, descartando casas decimais.
- No backend, as notas são arredondadas com `Math.round`, também removendo 0.5.

**Impacto**: percepção de “nota quebrada” pelo avaliador e perda de precisão estatística.

### B. Hora do rascunho restaurado é artificial (Baixo)
- Na restauração (`applyDraft`), a barra de rascunho mostra `new Date().toISOString()` em vez do `savedAt` do backend.

**Impacto**: mensagem de “salvo às HH:MM” pode ficar incorreta.

### C. Anti-duplicata por nome literal (Médio)
- A proteção depende de string exata do nome em `Controle`.
- Se houver pequenas diferenças de formatação fora do select oficial (importação manual, ajuste na planilha, etc.), pode escapar duplicidade.

**Impacto**: risco de votos duplicados por divergência textual.

### D. Custo de escrita no submit final (Baixo/Médio)
- Backend usa `appendRow` dentro de `forEach` para cada voto.

**Impacto**: maior latência em lotes grandes; pode melhorar com escrita em bloco (`setValues`).

## Recomendações objetivas
1. **Padronizar escala de notas**:
   - Opção 1: manter decimais (0.5) em frontend e backend, sem `parseInt/Math.round`.
   - Opção 2: tornar tudo inteiro (step 1) para evitar expectativa de decimal.
2. **Usar `savedAt` real no restore** no frontend.
3. **Normalizar chave do avaliador** (ex.: trim + lower-case) para anti-duplicata robusta.
4. **Escrita em lote** no submit final para reduzir chamadas à planilha.
5. **Opcional**: incluir cabeçalho `Content-Type: application/json` nos `fetch` POST para deixar o contrato explícito.

## Conclusão
A solução está bem estruturada para uso prático e já cobre os fluxos críticos de operação. Com os ajustes acima, ganha em confiabilidade, rastreabilidade e consistência de dados.

## Melhorias recomendadas especificamente no Apps Script

Como você perguntou sobre o backend, aqui estão melhorias de alto impacto no script da planilha:

1. **Lock para evitar corrida em envios simultâneos**
   - Use `LockService.getScriptLock()` no início do `doPost` (especialmente no submit final).
   - Evita condição de corrida onde duas requisições do mesmo avaliador passam na checagem de duplicata quase ao mesmo tempo.

2. **Normalização de chave do avaliador**
   - Criar helper `normalizeName(name)` com `trim().toLowerCase()` e (opcional) remoção de acentos.
   - Aplicar em `check`, `draft`, `saveDraft`, `clearDraft` e submit final.

3. **Escrita em lote no submit final**
   - Montar `rowsToInsert` e usar `setValues` em bloco, em vez de `appendRow` por voto.
   - Reduz latência e chamadas à API do Sheets.

4. **Índice em memória por aba para busca de avaliador**
   - Hoje varre linha a linha em vários pontos.
   - Consolidar helper para localizar linha do avaliador uma única vez por operação.

5. **Validação de payload e limites de segurança**
   - Validar tamanho máximo de `votos` e formato esperado de cada item.
   - Rejeitar payloads inválidos cedo com mensagem clara.

6. **Ranking incremental/assíncrono (opcional)**
   - Se o volume crescer, atualizar `Ranking` via trigger agendado em vez de recalcular a cada submit.
   - Melhora tempo de resposta percebido no envio.

7. **Padronização de timezone no retorno de datas**
   - Hoje mistura `Date` local e `toISOString`.
   - Padronizar `savedAt` e timestamps em UTC (`toISOString`) para consistência entre clientes.
