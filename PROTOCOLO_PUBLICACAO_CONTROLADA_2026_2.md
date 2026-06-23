# Protocolo de publicação controlada — Apps Script 2026.2

## Objetivo

Publicar o conteúdo consolidado de `APPS_SCRIPT_2026_2.gs` na implantação ativa do Google Apps Script, mantendo a mesma URL `/exec`, sem executar rotinas administrativas e sem encerrar a coleta.

Commit de referência da implementação segura:

```text
13c9f3a6f079a1cd77085b77cd60aba29f041c56
```

URL pública que deve ser preservada:

```text
https://script.google.com/macros/s/AKfycbxftw_r_sSRHhdUebWZ_0DbPsw9m0rpbr-AEQf1TxyqLpTJRzWSYP1TnUzfFpSKCAuHCA/exec
```

## 1. Proibições desta etapa

Não executar nenhuma destas funções:

```js
encerrarVotacao2026_2()
reabrirColeta2026_2()
exportarPlanilhaXlsx2026_2()
prepararPlanilhaOperacional2026_2()
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

Não alterar:

- `index.html`;
- `status.html`;
- `pagina_encerramento.html`;
- URL pública `/exec`;
- planilhas ou permissões do Drive.

## 2. Gate local antes da publicação

Na `main` atualizada:

```bash
git switch main
git pull --ff-only origin main
git status -sb
git log -1 --oneline
python auditar_repositorio.py
python auditar_repositorio.py --strict
python validar_implantacao_publica_2026_2.py --expected-state aberta
```

Antes da publicação, o último comando pode reprovar apenas os controles novos de estado da coleta, pois a implantação ativa ainda pode estar usando o backend anterior. Registrar a saída como linha de base.

Aprovação para continuar:

- `main` limpa e sincronizada;
- commit `13c9f3a` presente;
- auditorias local e estrita aprovadas;
- implantação pública anterior ainda responde aos endpoints já existentes;
- estado operacional da votação confirmado como aberto por conferência manual.

## 3. Cópia segura do código

1. Abrir `APPS_SCRIPT_2026_2.gs` na `main` do GitHub.
2. Abrir a visualização **Raw**.
3. Selecionar e copiar o arquivo integralmente.
4. No projeto Apps Script ativo, substituir integralmente o conteúdo do arquivo correspondente.
5. Salvar o projeto.
6. Não clicar em **Executar**.

Conferências:

- início contém `var CONFIG_2026_2`;
- contém `COLLECTION_STATE_PROPERTY`;
- contém `OFFICIAL_XLSX_FILE_ID_PROPERTY`;
- contém `function encerrarVotacao2026_2()`;
- não contém marcadores `<<<<<<<`, `=======` ou `>>>>>>>`;
- não contém prefixos de diff `+` ou `-` copiados de patch.

## 4. Atualização da implantação existente

Usar implantação versionada. No projeto Apps Script:

1. abrir **Deploy > Manage deployments**;
2. selecionar a implantação ativa cuja URL termina no identificador já configurado;
3. clicar em **Edit**;
4. selecionar **New version**;
5. usar a descrição:

```text
2026.2 — encerramento seguro — commit 13c9f3a
```

6. manter **Execute as: Me**;
7. manter acesso público equivalente a **Anyone**;
8. clicar em **Deploy**;
9. confirmar que a URL `/exec` não mudou.

Não criar uma segunda implantação pública quando a implantação ativa puder ser editada para apontar para a nova versão.

## 5. Validação pública imediatamente após publicar

Executar:

```bash
python validar_implantacao_publica_2026_2.py --expected-state aberta
```

Aprovação obrigatória:

- `ping` retorna rodada e versão esperadas;
- `ping.coleta.estado` é `aberta`;
- `collectionStatus=1` retorna `estado = aberta` e `aberta = true`;
- nenhum campo administrativo é exposto publicamente;
- atletas e fotos carregam;
- os três backgrounds carregam;
- `status.html` público continua aprovado;
- nenhuma requisição POST é realizada pelo validador.

Também abrir em janela anônima:

```text
https://wevertongomescosta.github.io/avaliacao-atletas/status.html
```

## 6. Smoke test sem escrita

Em janela anônima:

1. abrir a página ativa;
2. confirmar carregamento da lista de avaliadores e atletas;
3. não autenticar;
4. não criar código;
5. não salvar rascunho;
6. não enviar votos.

A publicação desta etapa é aprovada sem teste de escrita porque a votação está ativa e os endpoints públicos permitem verificar que o novo backend foi implantado.

## 7. Rollback da implantação

Se a validação pública reprovar:

1. abrir **Deploy > Manage deployments**;
2. editar a mesma implantação ativa;
3. selecionar a versão imediatamente anterior;
4. publicar mantendo a mesma URL;
5. executar novamente:

```bash
python validar_implantacao_publica_2026_2.py
```

O rollback da implantação não deve executar nenhuma função administrativa.

## 8. Registro da publicação

### Registro efetivado

- **Data e hora da publicação:** 22/06/2026, 21:37 BRT (`America/Sao_Paulo`)
- **Versão criada no Google Apps Script:** 29
- **Commit Git publicado:** `13c9f3a6f079a1cd77085b77cd60aba29f041c56`
- **Versão operacional:** `2026_2-2026-06-19-versionamento`
- **ID da implantação mantida:** `AKfycbxftw_r_sSRHhdUebWZ_0DbPsw9m0rpbr-AEQf1TxyqLpTJRzWSYP1TnUzfFpSKCAuHCA`
- **URL `/exec`:** preservada
- **Validação anterior à publicação:** reprovada apenas pela ausência esperada de `ping.coleta` e `collectionStatus`
- **Validação posterior à publicação:** aprovada sem falhas
- **Estado da coleta após a publicação:** `aberta`
- **Rollback:** não necessário
- **`encerrarVotacao2026_2()`: não executada**
- **`reabrirColeta2026_2()`: não executada**
- **`exportarPlanilhaXlsx2026_2()`: não executada**

Comando de validação pós-publicação:

```bash
python validar_implantacao_publica_2026_2.py --expected-state aberta
```

Resultado registrado:

```text
Validação pública aprovada. Nenhuma falha encontrada.
```

## 9. Encerramento permanece separado

A aprovação desta publicação não autoriza executar:

```js
encerrarVotacao2026_2()
```

O encerramento deverá ocorrer somente em etapa posterior, com autorização explícita e conferência final dos votos.
