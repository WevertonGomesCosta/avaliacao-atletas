# Checklist operacional — Avaliação de Atletas 2026.2

Use este checklist após alterações relevantes, ao publicar o Apps Script, durante a votação e antes/depois do encerramento.

Versão esperada:

```text
2026_2-2026-06-19-versionamento
```

## 1. Gate do repositório

- [ ] `main` está atualizada e limpa.
- [ ] não há PR pendente para a rodada.
- [ ] `index.html` continua sendo a rota ativa.
- [ ] `pagina_avaliacao.html` permanece legado.
- [ ] somente `README.md`, `CONTRATO_OPERACIONAL_2026_2.md` e este checklist atuam como documentação normativa.
- [ ] não existem protocolos ou relatórios Markdown concorrentes.
- [ ] existe somente `auditar_repositorio.py` como script Python de auditoria.

```bash
git switch main
git pull --ff-only origin main
git status -sb
python auditar_repositorio.py
python auditar_repositorio.py --strict
```

## 2. Arquivos obrigatórios

- [ ] `index.html`;
- [ ] `APPS_SCRIPT_2026_2.gs`;
- [ ] `DIAGNOSTICO_2026_2.gs`;
- [ ] `PRE_ENCERRAMENTO_2026_2.gs`;
- [ ] `status.html`;
- [ ] `instrucoes.html`;
- [ ] `pagina_encerramento.html`;
- [ ] `pagina_avaliacao.html`;
- [ ] `README.md`;
- [ ] `CONTRATO_OPERACIONAL_2026_2.md`;
- [ ] `CHECKLIST_PUBLICACAO_2026_2.md`;
- [ ] `auditar_repositorio.py`.

## 3. Fundos e imagens

Arquivos oficiais:

```text
churrasco-2025-07.jpg
background-avaliacao-atletas-2026-2.png
background-avaliacao-atletas-2026-2-mobile-portrait.png
```

- [ ] painel e banner usam `churrasco-2025-07.jpg`;
- [ ] todas as páginas HTML referenciam o mesmo arquivo de fundo geral desktop do `index.html`;
- [ ] todas as páginas HTML referenciam o mesmo arquivo de fundo geral mobile do `index.html`;
- [ ] cada página seleciona o arquivo coerente com o viewport;
- [ ] `index.html` e `status.html` usam camada móvel fixa com `background-size: cover`;
- [ ] as demais páginas não introduzem arquivo alternativo de fundo geral;
- [ ] `status.html` aplica o fundo e também testa os três endpoints;
- [ ] o endpoint público não altera permissões.

Rotinas administrativas, somente após troca de imagem:

```javascript
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

## 4. Auditor Python unificado

### Auditoria local

```bash
python auditar_repositorio.py
python auditar_repositorio.py --strict
```

- [ ] arquivos obrigatórios aprovados;
- [ ] apenas três documentos Markdown normativos;
- [ ] nenhum script Python redundante;
- [ ] rodada e versão coerentes;
- [ ] imagens, permissões e backgrounds aprovados;
- [ ] autenticação, idempotência e rascunhos aprovados;
- [ ] encerramento seguro aprovado;
- [ ] pré-encerramento estático aprovado;
- [ ] higiene Git sem `trailing whitespace`.

### Pré-encerramento focado

```bash
python auditar_repositorio.py pre-encerramento
```

- [ ] `PRE_ENCERRAMENTO_2026_2.gs` não contém escrita nem trava;
- [ ] `readOnly = true`;
- [ ] `prontoParaSolicitarAutorizacao` permanece separado da autorização;
- [ ] `autorizadoExecutarEncerramento = false`;
- [ ] respostas, controle, submissões e rascunhos são conferidos;
- [ ] snapshot estável e fingerprint são exigidos.

### Validação pública

```bash
python auditar_repositorio.py publico --expected-state aberta
```

- [ ] usa exclusivamente GET/JSONP;
- [ ] ping retorna rodada e versão corretas;
- [ ] estado público é `aberta` durante a votação;
- [ ] atletas e fotos carregam;
- [ ] painel e fundos carregam;
- [ ] `status.html` responde HTTP 200;
- [ ] nenhum campo administrativo é exposto.

### Execução integrada

```bash
python auditar_repositorio.py completo --strict --expected-state aberta
```

- [ ] auditoria local aprovada;
- [ ] auditoria pré-encerramento aprovada;
- [ ] validação pública aprovada.

## 5. Configuração do Web App

Ao publicar alteração em arquivo `.gs`:

- [ ] executar como **Eu**;
- [ ] acesso para **Qualquer pessoa**;
- [ ] manter a implantação existente e a URL `/exec`;
- [ ] criar nova versão;
- [ ] validar em janela anônima;
- [ ] registrar número da versão, commit, data e resultado.

Ao copiar código para o Apps Script:

1. abrir o arquivo no GitHub;
2. usar **Raw**;
3. copiar integralmente;
4. substituir o arquivo correspondente;
5. salvar antes da implantação.

## 6. Diagnóstico administrativo

Executar somente:

```javascript
diagnostico2026_2()
```

- [ ] retorna `readOnly: true`;
- [ ] não cria nem altera abas;
- [ ] não escreve células;
- [ ] não altera permissões;
- [ ] verifica atletas, goleiros, fotos, fundos e abas operacionais.

## 7. Votação ativa

- [ ] autenticação funciona sem registrar finalização;
- [ ] autosave confirma a gravação por leitura posterior;
- [ ] rascunhos ativos são preservados;
- [ ] envio final grava `Respostas`, `Controle` e `Submissoes`;
- [ ] mesma `submissionId` não duplica votos;
- [ ] rascunho só é removido após sucesso;
- [ ] ranking e XLSX não são produzidos por submissão individual.

## 8. Auditoria administrativa final antes do encerramento

No Apps Script, executar somente:

```javascript
auditoriaPreEncerramento2026_2()
```

Critérios obrigatórios:

- [ ] `readOnly = true`;
- [ ] `ok = true`;
- [ ] `snapshotEstavel = true`;
- [ ] `prontoParaSolicitarAutorizacao = true`;
- [ ] `autorizadoExecutarEncerramento = false`;
- [ ] `estadoColeta = aberta`;
- [ ] `submissoesEmProcessamento = 0`;
- [ ] respostas registradas iguais às esperadas;
- [ ] anomalias bloqueantes vazias;
- [ ] rascunhos remanescentes revisados;
- [ ] decisão de encerrar sem votos pendentes registrada, quando aplicável.

A auditoria não autoriza o encerramento.

## 9. Autorização

- [ ] o responsável declarou oficialmente o fim da votação;
- [ ] a saída final da auditoria foi revisada;
- [ ] existe autorização explícita para uma única execução de `encerrarVotacao2026_2()`.

## 10. Execução do encerramento

Executar uma única vez:

```javascript
encerrarVotacao2026_2()
```

- [ ] não iniciar segunda execução em paralelo;
- [ ] copiar integralmente o JSON do log;
- [ ] `status = sucesso`;
- [ ] `estado = encerrada`;
- [ ] horários preenchidos;
- [ ] contagens iguais à auditoria final;
- [ ] `xlsxUrl` e `xlsxFileId` preenchidos;
- [ ] não repetir a função após sucesso.

## 11. Validação pós-encerramento

```bash
python auditar_repositorio.py publico --expected-state encerrada
```

No Apps Script:

```javascript
statusColeta2026_2()
```

- [ ] `estado = encerrada`;
- [ ] `aberta = false`;
- [ ] erro vazio;
- [ ] relatório final com `status = sucesso`.

## 12. Conferência dos artefatos

### Ranking

- [ ] cabeçalho correto;
- [ ] número esperado de atletas;
- [ ] número de votos coerente;
- [ ] métricas preenchidas;
- [ ] nenhuma edição manual.

### XLSX

- [ ] nome `AvaliacaoAtletas_2026_2.xlsx`;
- [ ] arquivo acessível e legível;
- [ ] abas esperadas;
- [ ] `xlsxFileId` igual ao relatório;
- [ ] apenas um arquivo oficial rastreado.

## 13. Falha no encerramento

- [ ] não repetir imediatamente;
- [ ] registrar erro e JSON;
- [ ] executar `statusColeta2026_2()`;
- [ ] validar estado `erro`, quando aplicável;
- [ ] conferir rollback do ranking e XLSX;
- [ ] não publicar resultados;
- [ ] não executar `reabrirColeta2026_2()` sem diagnóstico e autorização separados.

## 14. Publicação da página de encerramento

Somente após backend, ranking e XLSX aprovados:

- [ ] abrir `pagina_encerramento.html`;
- [ ] confirmar fundo desktop e mobile;
- [ ] confirmar painel do churrasco;
- [ ] confirmar ausência de formulário ativo;
- [ ] publicar a alteração visual separadamente;
- [ ] não alterar o backend na mesma etapa.

## 15. Registro final

- [ ] data e hora;
- [ ] responsável pela autorização;
- [ ] commit da `main`;
- [ ] versão do Apps Script e ID da implantação;
- [ ] estado final;
- [ ] avaliadores e respostas;
- [ ] atletas no ranking;
- [ ] URL e ID do XLSX;
- [ ] resultado das auditorias;
- [ ] observações e eventual rollback.
