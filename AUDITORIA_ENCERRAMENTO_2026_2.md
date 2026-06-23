# Auditoria do encerramento 2026.2

## Escopo

Revisão estática de `encerrarVotacao2026_2()` e funções associadas. Nenhuma função foi executada e nenhuma planilha foi alterada.

## Base auditada

- branch: `audit/encerramento-2026-2`
- commit-base: `6006b6f5e481d81294386182ba65e4ae8b87a79a`
- rodada: `2026_2`

## Achados

### Bloqueantes

1. **A rotina não encerra a coleta no backend.** Ela recalcula o ranking e exporta o XLSX, mas as operações de autenticação, rascunho e submissão continuam disponíveis. Uma página já aberta poderia enviar dados depois da consolidação.

2. **A exportação cria um novo XLSX a cada execução.** O uso direto de `DriveApp.createFile(blob)` pode gerar arquivos de mesmo nome e tornar ambíguo qual é o resultado oficial.

3. **Não existe uma trava cobrindo todo o ciclo de encerramento.** O processamento final pode concorrer com uma submissão.

### Recomendados

4. **Não há retorno estruturado.** A função deveria retornar estado, contagens, URL do XLSX e horário de conclusão.

5. **Falha parcial não fica formalmente registrada.** O ranking é regravado antes da exportação; se a exportação falhar, o ciclo termina incompleto.

6. **O escopo documental é maior que o executado.** A documentação menciona consistência, outliers, Bradley–Terry e comparativos; a rotina ativa executa somente ranking e XLSX.

## Próxima decisão técnica

Antes de modificar código, definir se o encerramento oficial deve produzir apenas:

- ranking descritivo e XLSX; ou
- ranking, consistência, tratamento de outliers, Bradley–Terry, comparativos e XLSX.

O script histórico não deve ser incorporado diretamente, pois usa contrato anterior e não contempla integralmente a rodada 2026.2.
