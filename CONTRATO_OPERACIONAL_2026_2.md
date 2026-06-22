# Contrato operacional — Avaliação de Atletas 2026.2

## 1. Rota oficial e versão

A rota ativa da rodada 2026.2 é:

`index.html → APPS_SCRIPT_2026_2.gs → AvaliacaoAtletas_2026_2`

A versão operacional esperada é `2026_2-2026-06-19-versionamento`.

`pagina_avaliacao.html` permanece como legado e não integra a rota ativa. `pagina_encerramento.html` é a página reservada para o encerramento da coleta.

## 2. Fonte oficial de atletas

A lista de atletas vem exclusivamente da aba `Notas pelada` da planilha-fonte.

Regras obrigatórias:

- fotos existentes no Drive não criam atletas;
- atletas removidos da planilha-fonte deixam de aparecer;
- o frontend não mantém lista fixa de atletas;
- goleiros são identificados somente pela posição `G` informada na fonte.

## 3. Fotos dos atletas

As fotos vêm da pasta Google Drive configurada em `DRIVE_FOTOS_FOLDER_ID`.

A associação usa o nome do arquivo sem extensão, com normalização simples de acento, caixa e espaçamento. Quando houver mais de uma foto compatível, prevalece a mais recentemente atualizada.

## 4. Imagens de fundo

As imagens também vêm da pasta configurada em `DRIVE_FOTOS_FOLDER_ID`.

| Camada visual | Arquivo exato | Endpoint | Thumbnail |
|---|---|---|---|
| Painel principal e banner de encerramento | `churrasco-2025-07.jpg` | `background=churrasco-2025-07.jpg` | `w1600` |
| Fundo global desktop | `background-avaliacao-atletas-2026-2.png` | `background=background-avaliacao-atletas-2026-2.png` | `w2000` |
| Fundo global mobile retrato | `background-avaliacao-atletas-2026-2-mobile-portrait.png` | `background=background-avaliacao-atletas-2026-2-mobile-portrait.png` | `w1600` |

Regras:

- os nomes são usados com extensão e correspondência exata;
- `index.html` seleciona o fundo global conforme o viewport;
- `pagina_encerramento.html` referencia os três recursos visuais;
- `status.html` valida os três endpoints e exige carregamento real da imagem;
- o endpoint `background` é somente leitura;
- alterações de permissão no Drive ficam restritas às rotinas administrativas.

Rotinas administrativas manuais:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

## 5. Abas operacionais

| Aba | Papel |
|---|---|
| `Credenciais` | Autenticação dos avaliadores. |
| `Rascunho` | Estado parcial da votação por avaliador e rodada. |
| `Controle` | Registro de finalizações válidas. |
| `Respostas` | Votos finais enviados. |
| `Submissoes` | Registro idempotente das submissões e seus estados. |
| `Ranking` | Resultado recalculado no encerramento. |

A aba `Controle` só bloqueia reenvio quando houver `status = Finalizado` e `rodada = 2026_2`.

Não existe dependência operacional da aba `Eventos`.

## 6. Autenticação

O avaliador cria ou usa um código pessoal. Credenciais usam salt e hash. Login não registra finalização em `Controle`.

## 7. Rascunho e recuperação

O frontend salva alterações de posição, nota, velocidade e movimentação.

Contrato obrigatório:

- debounce aproximado de 1,8 segundo;
- confirmação do salvamento por leitura posterior;
- atrasos progressivos `[5000, 15000, 45000, 120000]`;
- pausa do autosave após esgotar as tentativas;
- sessão inválida interrompe o autosave;
- salvamento manual reinicia o estado de retry;
- começar do zero exige confirmação da remoção remota do rascunho.

## 8. Submissão, confirmação e idempotência

O envio final usa dois identificadores complementares:

- `requestId`: acompanha a execução e permite consultar `requestStatus`;
- `submissionId`: identifica a submissão lógica e impede duplicidade.

Regras obrigatórias:

- o frontend aguarda confirmação do backend antes de mostrar a tela final;
- a mesma `submissionId` deve retornar sucesso idempotente;
- escritas parciais em `Respostas` e `Controle` devem ser revertidas em caso de falha;
- `submission_id` deve ser registrado nos cabeçalhos aplicáveis;
- o rascunho é removido somente após sucesso confirmado;
- avaliações incompletas não são gravadas como respostas completas.

## 9. Processamento pesado

Durante submissões individuais não devem ser executados ranking completo, consistência de avaliadores, outliers, Bradley–Terry, comparativos ou exportação XLSX.

Essas rotinas ficam reservadas ao encerramento.

## 10. Diagnóstico somente leitura

`diagnostico2026_2()` deve redirecionar exclusivamente para `diagnosticoSomenteLeitura2026_2()`.

O arquivo `DIAGNOSTICO_2026_2.gs`:

- não altera planilhas nem permissões;
- retorna `readOnly: true`;
- verifica as abas operacionais, inclusive `Submissoes`;
- verifica os três arquivos de imagem;
- verifica atletas, goleiros e fotos dinâmicas.

## 11. Página de status

`status.html` consulta apenas endpoints públicos de leitura:

- `ping=1`;
- `athletes=1`;
- os três endpoints `background` definidos neste contrato.

A página não autentica, não salva rascunho, não envia votos e não altera permissões.

## 12. Encerramento

Ao encerrar a coleta, executar manualmente:

```js
encerrarVotacao2026_2()
```

A rotina recalcula o ranking da rodada `2026_2`, exporta `AvaliacaoAtletas_2026_2.xlsx` e preserva os dados operacionais necessários para conferência.

## 13. Gate de auditoria

Antes de iniciar nova fase ou publicar mudanças relevantes, executar:

```bash
python auditar_repositorio.py
python auditar_repositorio.py --strict
```

Os dois comandos devem terminar sem falhas. Quando Node.js estiver disponível, o auditor também executa verificação sintática dos scripts JavaScript.