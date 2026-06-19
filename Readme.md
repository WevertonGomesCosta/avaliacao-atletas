# Avaliação de Atletas

Sistema web para avaliação coletiva de atletas da pelada, com frontend estático em HTML e backend em Google Apps Script integrado a Google Sheets e Google Drive.

A versão ativa do repositório é a rodada **2026.2**.

## Estado operacional atual

| Componente | Arquivo / aba | Função |
|---|---|---|
| Página ativa | `index.html` | Interface pública de votação da rodada 2026.2. |
| Backend | `APPS_SCRIPT_2026_2.gs` | Web App em Google Apps Script responsável por autenticação, leitura de atletas, rascunhos, votos e auditoria. |
| Contrato operacional | `CONTRATO_OPERACIONAL_2026_2.md` | Documento de referência para regras da rodada, planilhas, abas e fluxo de publicação. |
| Página de encerramento | `pagina_encerramento.html` | Página preservada para substituir a votação ativa após encerramento da coleta. |
| Página legada | `pagina_avaliacao.html` | Versão histórica mantida como referência, não usada como rota ativa. |

## Fonte oficial de atletas

A lista de atletas disponíveis para votação deve vir exclusivamente da planilha-fonte oficial, aba:

```text
Notas pelada
```

Regras contratuais:

- somente nomes presentes na aba `Notas pelada` são exibidos para votação;
- fotos existentes na pasta do Drive não criam atletas novos;
- atletas removidos da planilha-fonte deixam de aparecer na votação;
- o frontend não deve manter lista fixa de atletas no código.

## Fotos dinâmicas

As fotos dos atletas são lidas dinamicamente da pasta oficial no Google Drive.

Regras:

- a associação é feita pelo nome do arquivo sem extensão;
- a normalização ignora diferenças simples de acento, caixa e espaçamento;
- quando houver mais de uma foto compatível com o mesmo atleta, deve prevalecer a imagem mais recentemente atualizada;
- novas fotos adicionadas à pasta devem aparecer no próximo carregamento da página;
- fotos sem atleta correspondente na planilha-fonte são ignoradas.

Na interface, a foto do atleta pode ser ampliada na própria página para facilitar identificação visual pelo avaliador.

## Critérios de avaliação

### Jogadores de linha

| Campo interno | Rótulo na interface |
|---|---|
| `nota` | Nota Técnica |
| `velocidade` | Velocidade |
| `movimentacao` | Movimentação |

### Goleiros

| Campo interno | Rótulo na interface |
|---|---|
| `nota` | Técnica de Goleiro |
| `velocidade` | Reflexo / Agilidade |
| `movimentacao` | Jogo com os pés |

O campo interno `movimentacao` é preservado para compatibilidade com a estrutura da planilha, ranking e exportação.

## Abas operacionais da planilha 2026.2

| Aba | Papel |
|---|---|
| `Credenciais` | Armazena credenciais por avaliador com salt e hash do código. |
| `Rascunho` | Guarda o estado parcial da votação por avaliador e rodada. |
| `Controle` | Registra apenas avaliadores que finalizaram a votação. Usada para bloqueio de duplicidade. |
| `Eventos` | Registra eventos operacionais de auditoria, como login, rascunho salvo, rascunho limpo e envio. |
| `Respostas` | Recebe os votos finais enviados. |
| `Ranking` | Recebe ranking recalculado no encerramento da votação. |

## Regra da aba Controle

A aba `Controle` deve continuar sendo decisória e restrita a finalizações.

Estrutura esperada:

```text
timestamp | avaliador | status | rodada
```

Uso permitido:

- bloquear reenvio;
- contar avaliadores que finalizaram;
- registrar `Finalizado` após envio válido.

Não usar `Controle` para registrar login, rascunho ou eventos intermediários. Esses registros pertencem à aba `Eventos`.

## Auditoria por eventos

A aba `Eventos` é observacional. Ela não deve bloquear envio.

Estrutura esperada:

```text
timestamp | avaliador | evento | detalhe | rodada | meta_json
```

Eventos previstos:

```text
codigo_criado
login_ok
rascunho_salvo
rascunho_limpo
rascunho_restaurado
inicio_do_zero
envio_finalizado
envio_incompleto_finalizado
```

## Rascunho

A votação possui salvamento automático de rascunho.

Contrato atual:

- alterações em posição, nota, velocidade ou movimentação disparam agendamento de salvamento;
- o timer de salvamento usa debounce de aproximadamente 1,8 segundo;
- o salvamento é confirmado por leitura posterior do endpoint `draft`;
- o sucesso só é informado após confirmação do conteúdo salvo;
- o botão manual **Salvar rascunho** usa a mesma rotina de verificação.

Quando existir rascunho salvo, o avaliador deve escolher explicitamente:

```text
Continuar rascunho
Começar do zero
Escolher outro nome
```

## Envio final

O envio final registra apenas avaliações completas.

Regras:

- avaliações incompletas não são enviadas;
- se houver avaliações pendentes, o avaliador recebe confirmação antes do envio incompleto;
- se não houver nenhuma avaliação completa, o envio é bloqueado;
- após envio válido, o backend grava respostas, registra `Finalizado` em `Controle`, remove o rascunho e registra evento de envio.

## Processamento pesado

Durante o envio individual, o Apps Script não deve executar rotinas pesadas.

Não executar durante o submit:

- ranking completo;
- consistência de avaliadores;
- outliers;
- Bradley–Terry;
- comparativos;
- exportação XLSX.

Essas rotinas ficam para o encerramento da votação.

## Encerramento da rodada

Ao encerrar a coleta, executar manualmente no Apps Script:

```js
encerrarVotacao2026_2()
```

Essa rotina deve:

1. recalcular ranking da rodada `2026_2`;
2. gerar/exportar o arquivo XLSX final;
3. preservar os dados operacionais usados na auditoria.

## Publicação

Fluxo recomendado após mudanças no frontend:

```bash
git checkout main
git pull origin main

git add index.html
git commit -m "Descreva a alteração"
git push origin main
```

Fluxo recomendado após mudanças no backend:

```bash
git checkout main
git pull origin main

git add APPS_SCRIPT_2026_2.gs
git commit -m "Descreva a alteração"
git push origin main
```

Depois disso, atualizar o código no editor do Google Apps Script e publicar uma nova versão do Web App.

## Validação mínima após publicação

Após cada atualização relevante, validar:

1. carregamento da página;
2. lista de atletas vinda da aba `Notas pelada`;
3. fotos dinâmicas vindas da pasta do Drive;
4. criação/login por código;
5. salvamento e restauração de rascunho;
6. escolha entre continuar rascunho e começar do zero;
7. registro de eventos na aba `Eventos`;
8. ausência de registro em `Controle` antes do envio final;
9. envio completo;
10. envio incompleto controlado;
11. bloqueio de reenvio após finalização.

## Arquivos que não devem ser usados como rota ativa

| Arquivo | Status |
|---|---|
| `pagina_avaliacao.html` | Legado preservado. |
| `pagina_encerramento.html` | Usar apenas quando a votação estiver encerrada. |
| scripts antigos de análise | Referência histórica, não rota de envio da votação 2026.2. |

## Princípio operacional

A rota oficial da rodada 2026.2 é:

```text
index.html
→ APPS_SCRIPT_2026_2.gs
→ planilha operacional AvaliacaoAtletas_2026_2
```

A lista de atletas vem da planilha-fonte. As fotos vêm da pasta oficial do Drive. A aba `Controle` registra apenas finalização. A aba `Eventos` registra auditoria.
