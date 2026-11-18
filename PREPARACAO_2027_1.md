# Preparação da avaliação 2027_1

**Estado:** implementação isolada para testes; coleta **não autorizada** e **não publicada**.

## Planilhas e responsabilidades

| Fonte | ID | Uso |
|---|---|---|
| AvaliacaoAtletas_2027_1 | `16_y--j2Hz9qsUbNb1S3jRYgem84l3SKSifpF5DKSzn8` | Escrita, exclusivamente quando a rodada estiver aberta |
| AvaliacaoAtletas_2026_2 | `1l1kXDCVGEc5eQxW-FzTZ3jzvLVBH5oNqIo89D6uY9DM` | Histórico individual, **somente leitura** |
| AvaliacaoAtletas_2026_1 | `1C_E1trL849jJfosEDLSSmxjEQmMjZJZfOE4XyC2VSfw` | Histórico individual, **somente leitura** |
| Controle Pelada — 1º Semestre de 2027 | `1Z2ka_kuc1huKSiN7fTFDAJyIqPbMiqOZ9Ky6yGe4iEc` | Atletas atuais na aba `Notas pelada` |

A planilha de destino já contém registros históricos `2026_2`, cuja integridade deve ser preservada. As rotinas de contagem, bloqueio de reenvio, rascunho e ranking filtram a rodada `2027_1`. Não remover registros históricos por padrão; jamais enviar o backend novo à planilha `2026_2`.

## Arquivos novos nesta etapa

- `APPS_SCRIPT_2027_1.gs`: backend da edição, com estado inicial `preparacao`, validação de sessão e leitura histórica.
- `DIAGNOSTICO_2027_1.gs`: rotina administrativa somente leitura da edição.
- `PRE_ENCERRAMENTO_2027_1.gs`: auditoria somente leitura para o momento de encerramento.
- `pagina_avaliacao_2027_1.html`: interface de prévia; a URL da **nova** implantação ainda é um placeholder deliberado. A `index.html` pública **não é modificada**.
- `tests/avaliacao_2027_1.test.cjs`: testes isolados, sem credenciais nem acesso real às planilhas.
- `.github/workflows/avaliacao-2027-1.yml`: CI dos testes isolados em PR.

Os arquivos `2026_2` e a página pública existente são preservados como estavam.

## Contrato funcional do histórico

1. Após autenticação, o endpoint POST `getHistory` retorna apenas as avaliações feitas pelo avaliador autenticado. Nunca aceita o nome de outro avaliador via filtro livre.
2. `2026_1` usa `Respostas` sem coluna `rodada`; `2026_2` usa `Respostas` com `rodada = 2026_2`.
3. Os nomes são associados por chave normalizada (acentos e maiúsculas/minúsculas), restrita à lista atual de atletas.
4. Em cada atleta, o preenchimento inicial prioriza `2026_2`, depois `2026_1`. Rascunho existente de `2027_1` tem precedência.
5. O seletor de edição mostra notas históricas **sem chamar salvamento, regravar rascunhos ou alterar os controles da avaliação**. Uma edição sem voto deve mostrar ausência, não criar nota fictícia.
6. As credenciais clonadas na nova planilha são tratadas como credenciais da conta, não como votos novos. Finalizações `2026_2` não bloqueiam `2027_1`.

## Barreiras para a liberação

- O backend novo começa com `preparacao` quando não há estado definido em Script Properties.
- Todo POST verifica que a coleta está aberta **antes** de criar ou alterar abas.
- A função `reabrirColeta2027_1()` exige que a propriedade administrativa `AVALIACAO_ATLETAS_2027_1_ABERTURA_AUTORIZADA` esteja exatamente como `sim`; ela **não deve ser configurada** nesta etapa.
- A página de prévia recusa backend com versão/rodada incompatível e também recusa coleta fechada.
- A URL do Apps Script anterior **não** aparece na nova página; `index.html` e a implantação de `2026_2` não devem ser modificadas.
- As três novas rotinas `.gs` devem ir a um **novo projeto** de Apps Script, e não ser coladas junto às rotinas globais antigas no mesmo projeto.

## Validações antes da autorização de abertura

1. Executar `node --test tests/avaliacao_2027_1.test.cjs` e obter sucesso no GitHub Actions.
2. Conferir correspondência e alterações de nomes da lista atual, em especial atletas sem histórico.
3. Em implantação de teste separada, verificar `ping=1` e `collectionStatus=1`: rodada e versão corretas; `estado=preparacao`; `aberta=false`.
4. Confirmar a recusa de POST enquanto fechada, inclusive autenticação, rascunho e envio, sem alterações em `Respostas`, `Controle` e `Submissoes`.
5. Usar uma **cópia de teste** das planilhas para simular fluxo de autenticação, leitura histórica, rascunho, preenchimento, idempotência, envio e ranking de `2027_1`. Nunca lançar votos artificiais na planilha oficial.
6. Revisar permissões de consulta do Apps Script ao histórico; a URL das planilhas históricas não deve ficar exposta no frontend.
7. Após auditoria aprovada e autorização administrativa, definir a propriedade de liberação, executar manualmente `reabrirColeta2027_1()` e verificar o estado. Somente então substituir o placeholder pela nova URL `/exec`, promover a prévia para a `index.html` e validar a rota pública. Remover a propriedade de liberação após a abertura, evitando nova reabertura sem autorização.

**Esta branch não inclui publicação, liberação, alterações às planilhas ou implantação de Apps Script.** As validações automatizadas cobrem lógica isolada; testes de integração live ainda são pré-requisitos.
