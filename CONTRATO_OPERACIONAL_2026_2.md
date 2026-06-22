# Contrato operacional — Avaliação de Atletas 2026.2

## 1. Rota oficial

A rota ativa da rodada 2026.2 é:

`index.html → APPS_SCRIPT_2026_2.gs → AvaliacaoAtletas_2026_2`

`pagina_avaliacao.html` é legado e não deve ser usada como rota ativa.

## 2. Fonte oficial de atletas

A lista de atletas vem exclusivamente da aba `Notas pelada` da planilha-fonte. Fotos no Drive não criam atletas novos, e atletas removidos da planilha-fonte deixam de aparecer na votação.

Goleiros só são tratados como goleiros quando a posição informada na fonte é `G`.

## 3. Fotos dos atletas

As fotos dos atletas vêm da pasta Google Drive configurada em `DRIVE_FOTOS_FOLDER_ID`. A associação é feita pelo nome do arquivo sem extensão, após normalização simples de acento, caixa e espaçamento.

## 4. Imagens de fundo dinâmicas

As imagens de fundo também vêm da pasta Google Drive configurada em `DRIVE_FOTOS_FOLDER_ID`.

Contrato obrigatório com nomes exatos:

| Camada visual | Arquivo exato | Endpoint Apps Script | Thumbnail |
|---|---|---|---|
| Fundo global da página | `background-avaliacao-atletas-2026-2.png` | `background=background-avaliacao-atletas-2026-2.png` | `w2000` |
| Fundo do painel principal e banner de encerramento | `churrasco-2025-07.jpg` | `background=churrasco-2025-07.jpg` | `w1600` |

Regras:

- os nomes devem ser usados exatamente como estão na tabela, incluindo extensão;
- `index.html` aplica `background-avaliacao-atletas-2026-2.png` ao `body` e `churrasco-2025-07.jpg` ao painel `.hero`;
- `pagina_encerramento.html` aplica `background-avaliacao-atletas-2026-2.png` ao `body` e `churrasco-2025-07.jpg` ao banner `.closed-banner`;
- `status.html` valida os dois endpoints separadamente;
- o endpoint `background` é somente leitura e retorna `backgroundUrl`;
- se alguma imagem falhar, o frontend mantém fallback visual em gradiente.

Rotinas administrativas manuais:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
```

`prepararImagemFundo2026_2()` prepara `churrasco-2025-07.jpg`.
`prepararBackgroundPagina2026_2()` prepara `background-avaliacao-atletas-2026-2.png`.

## 5. Abas operacionais

| Aba | Papel |
|---|---|
| `Credenciais` | Autenticação dos avaliadores. |
| `Rascunho` | Estado parcial da votação. |
| `Controle` | Finalizações da rodada. |
| `Respostas` | Votos finais. |
| `Ranking` | Resultado recalculado no encerramento. |

A aba `Controle` só deve bloquear reenvio quando houver `status = Finalizado` e `rodada = 2026_2`.

## 6. Versionamento

Versão operacional esperada: `2026_2-2026-06-22-diagnostico-v2`.

O endpoint `ping=1` deve retornar essa versão, e os frontends públicos devem manter `EXPECTED_BACKEND_VERSION` com o mesmo valor.

## 7. Diagnóstico operacional

Executar antes de publicar ou liberar a votação:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
diagnostico2026_2()
```

O diagnóstico deve verificar versão operacional, abas operacionais, ausência da aba `Eventos`, atletas carregados, goleiros por posição `G`, fotos dinâmicas, fundo do painel `churrasco-2025-07.jpg`, fundo global `background-avaliacao-atletas-2026-2.png`, contagem de finalizados e acesso à aba `Rascunho`.

## 8. Página de status

`status.html` deve consultar apenas endpoints públicos:

- `ping=1`;
- `background=churrasco-2025-07.jpg`;
- `background=background-avaliacao-atletas-2026-2.png`;
- `athletes=1`.

A página não deve gravar dados, criar credenciais, salvar rascunhos, enviar votos ou alterar permissões.

## 9. Encerramento

Ao encerrar a coleta, executar `encerrarVotacao2026_2()`. Essa rotina recalcula o ranking da rodada `2026_2` e exporta o arquivo `AvaliacaoAtletas_2026_2.xlsx`.
