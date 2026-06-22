# Checklist de publicação — Avaliação de Atletas 2026.2

Use este checklist após qualquer alteração relevante, após atualizar o Google Apps Script e antes de abrir ou encerrar a votação.

## 1. Conferência do repositório

- [ ] `main` está atualizada localmente.
- [ ] `index.html` é a votação ativa.
- [ ] `pagina_avaliacao.html` permanece somente como histórico.
- [ ] `pagina_encerramento.html` será usada apenas após o encerramento.
- [ ] `status.html` está disponível para diagnóstico público.
- [ ] A versão esperada em todos os arquivos é `2026_2-2026-06-22-diagnostico-v2`.
- [ ] Não existe dependência operacional da aba `Eventos`.

## 2. Estrutura operacional da planilha

Confirmar as abas:

- [ ] `Respostas`;
- [ ] `Controle`;
- [ ] `Rascunho`;
- [ ] `Ranking`;
- [ ] `Credenciais`;
- [ ] `Submissoes`.

Executar `diagnostico2026_2()` e confirmar:

- [ ] `readOnly: true`;
- [ ] `ok: true`;
- [ ] todas as abas presentes;
- [ ] todos os cabeçalhos exatamente compatíveis;
- [ ] atletas carregados;
- [ ] ao menos uma foto mapeada e associada a atleta;
- [ ] imagem compartilhada do painel e os dois fundos globais localizados;
- [ ] nenhum erro no Logger.

## 3. Preparação das imagens no Apps Script

Executar manualmente:

```js
prepararImagemFundo2026_2()
prepararBackgroundPagina2026_2()
prepararBackgroundPaginaMobilePortrait2026_2()
```

Confirmar:

- [ ] imagem `churrasco-2025-07.jpg` preparada para o painel desktop e mobile;
- [ ] fundo global desktop preparado;
- [ ] fundo global mobile preparado;
- [ ] cada rotina retorna `status: "sucesso"` e `backgroundUrl`;
- [ ] as três URLs únicas abrem no navegador.

## 4. Validação do código antes de salvar no Apps Script

Copiar exclusivamente o conteúdo **Raw** de `APPS_SCRIPT_2026_2.gs`. Não copiar a visualização de diff do pull request.

Pesquisar no editor do Apps Script e confirmar ausência total de:

```text
<<<<<<<
=======
>>>>>>>
@@
```

Também confirmar:

- [ ] a primeira declaração operacional é `var CONFIG_2026_2 = {`;
- [ ] não existem linhas adicionadas com `+` ou removidas com `-` provenientes de diff;
- [ ] o editor salva sem erro de sintaxe;
- [ ] `versaoOperacional2026_2()` executa antes da publicação.

## 5. Publicação do Web App

- [ ] Copiar o conteúdo atual de `APPS_SCRIPT_2026_2.gs` para o editor do Apps Script.
- [ ] Salvar o projeto.
- [ ] Criar uma nova versão do Web App.
- [ ] Configurar **Executar como: Eu**.
- [ ] Configurar **Quem pode acessar: Qualquer pessoa**.
- [ ] Confirmar que não está selecionado “Qualquer pessoa com uma Conta do Google”.
- [ ] Confirmar que a URL `/exec` é a mesma usada em `index.html`, `status.html` e `pagina_encerramento.html`.
- [ ] Registrar a versão implantada: `2026_2-2026-06-22-diagnostico-v2`.

## 6. Teste anônimo obrigatório

Abrir uma janela anônima sem login no Google. Todos os testes abaixo devem funcionar sem solicitar autenticação.

### 6.1 Ping

```text
SEU_WEB_APP/exec?ping=1&callback=teste
```

- [ ] retorna `ok: true`;
- [ ] retorna `rodada: "2026_2"`;
- [ ] retorna `versao: "2026_2-2026-06-22-diagnostico-v2"`;
- [ ] não redireciona para login.

### 6.2 Atletas

```text
SEU_WEB_APP/exec?athletes=1&callback=teste
```

- [ ] retorna lista `athletes`;
- [ ] atletas vêm da aba `Notas pelada`;
- [ ] atletas removidos da fonte não aparecem;
- [ ] fotos extras no Drive não criam atletas;
- [ ] ao menos uma `fotoUrl` abre anonimamente.

### 6.3 Backgrounds

Testar individualmente:

```text
SEU_WEB_APP/exec?background=churrasco-2025-07.jpg&callback=teste
SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2.png&callback=teste
SEU_WEB_APP/exec?background=background-avaliacao-atletas-2026-2-mobile-portrait.png&callback=teste
```

Para cada endpoint:

- [ ] retorna `backgroundUrl`;
- [ ] a URL carrega a imagem real;
- [ ] não solicita login;
- [ ] o endpoint não altera permissões no Drive.

## 7. Página de status operacional

Abrir `status.html` em janela anônima.

- [ ] ping e versão aprovados;
- [ ] painel desktop aprovado após carregamento real da imagem;
- [ ] painel mobile aprovado usando a mesma imagem `churrasco-2025-07.jpg`;
- [ ] fundo global desktop aprovado após carregamento real da imagem;
- [ ] fundo global mobile aprovado após carregamento real da imagem;
- [ ] atletas carregados;
- [ ] foto real de um atleta carregada;
- [ ] resumo final mostra “Diagnóstico público aprovado”.

Teste negativo recomendado:

- [ ] consultar temporariamente um nome de imagem inexistente e confirmar reprovação;
- [ ] confirmar que receber apenas uma URL não é suficiente: a imagem precisa disparar `load`.

## 8. Votação ativa e compatibilidade

Abrir `index.html`.

- [ ] `ping=1` é executado;
- [ ] versão compatível não mostra aviso;
- [ ] versão divergente mostra aviso, mas não impede o carregamento público de atletas e imagens;
- [ ] falha transitória recebe tentativas limitadas;
- [ ] atletas são carregados independentemente do resultado do ping;
- [ ] fundo global repete verticalmente de forma contínua em desktop e mobile;
- [ ] painel usa `churrasco-2025-07.jpg` em desktop e mobile.

## 9. Transporte POST e status da requisição

Com um avaliador de teste:

- [ ] autenticar;
- [ ] confirmar que o POST recebe `requestId`;
- [ ] confirmar consulta posterior por `requestStatus`;
- [ ] confirmar que uma operação concluída deixa de retornar `pending`;
- [ ] confirmar mensagem de erro quando o backend rejeita a operação.

## 10. Autenticação

- [ ] selecionar nome;
- [ ] criar código no primeiro acesso, se necessário;
- [ ] autenticar com código existente;
- [ ] tentar código incorreto e confirmar rejeição;
- [ ] confirmar que login não grava linha em `Controle`.

## 11. Rascunho e retry estabilizado

- [ ] alterar uma avaliação e aguardar salvamento automático;
- [ ] confirmar mensagem de rascunho salvo;
- [ ] recarregar e recuperar o rascunho;
- [ ] interromper a rede e confirmar retry progressivo, sem ciclo de 0 ms;
- [ ] confirmar pausa após falhas consecutivas;
- [ ] restabelecer a rede e usar `Salvar rascunho`;
- [ ] confirmar que sessão inválida interrompe novas tentativas;
- [ ] confirmar que `Começar do zero` remove apenas o rascunho correspondente.

## 12. Envio final

- [ ] preencher avaliações completas;
- [ ] revisar o resumo;
- [ ] confirmar envio;
- [ ] verificar linhas em `Respostas`;
- [ ] verificar uma linha em `Controle` com `Finalizado` e rodada `2026_2`;
- [ ] verificar uma linha em `Submissoes` com o mesmo `submission_id`;
- [ ] confirmar remoção do rascunho;
- [ ] repetir a mesma submissão e confirmar comportamento idempotente sem duplicação.

## 13. Envio incompleto controlado

- [ ] preencher apenas parte dos atletas;
- [ ] confirmar o alerta;
- [ ] enviar somente os preenchidos;
- [ ] confirmar que avaliações incompletas não são gravadas.

## 14. Goleiros

- [ ] posição oficial `G` produz rótulos de goleiro;
- [ ] goleiro não recebe opção de troca de posição;
- [ ] jogador de linha recebe somente `D`, `M` e `A` na interface;
- [ ] ausência de atleta `G` não cria goleiro artificialmente.

## 15. Página de encerramento

- [ ] abrir `pagina_encerramento.html`;
- [ ] confirmar ping com a versão implantada;
- [ ] confirmar fundos desktop e mobile;
- [ ] confirmar que não existe formulário ativo.

## 16. Encerramento operacional

Executar manualmente:

```js
encerrarVotacao2026_2()
```

- [ ] ranking recalculado;
- [ ] XLSX exportado;
- [ ] nenhuma rotina pesada executada durante submissões individuais;
- [ ] dados preservados em todas as abas operacionais.
