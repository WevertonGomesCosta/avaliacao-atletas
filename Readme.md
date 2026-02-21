# ⚽ Avaliação Coletiva de Atletas

Sistema interativo e responsivo para que atletas de um time realizem avaliações técnicas mútuas. O foco é coletar dados sobre nota geral (0–10), velocidade (0–5) e movimentação (0–5), além de categorizar os jogadores por posição (Defesa, Meio ou Ataque).

Os dados são enviados em tempo real para uma Google Planilha através de uma integração com Apps Script, garantindo que o organizador tenha um banco de dados centralizado e organizado.

## 🚀 Funcionalidades Principais

- Identificação com Foto: Seleção de avaliador com feedback visual (foto do atleta ou iniciais dinâmicas no modal de confirmação).

- Gamificação e Progresso: Barra de progresso fixa no topo que indica quantos atletas faltam avaliar, incentivando a conclusão da lista.

- Filtros e Busca: Sistema de busca por nome e filtros rápidos por posição (D/M/A) para facilitar a navegação em listas grandes.

- Feedback Visual: Cards mudam de cor e exibem um ícone de "check" assim que uma nota é atribuída, facilitando a identificação visual de quem falta avaliar.

- Prevenção de Erros:

  - Bloqueio de autoavaliação (o avaliador não aparece na sua própria lista).

  - Validação de duplicidade (impede que o mesmo atleta vote mais de uma vez).

  - Alerta de "Notas Zeradas" antes do envio final para evitar envios acidentais.

- Design Mobile-First: Interface otimizada para smartphones com sliders táteis, layout fluido e botão "Voltar ao Topo".

## 🛠️ Tecnologias Utilizadas

- Frontend: HTML5, CSS3 (Tailwind CSS para estilização moderna e responsiva).

- Backend: Google Apps Script (processamento de requisições POST e verificações GET).

- Banco de Dados: Google Sheets (Google Planilhas).

- Assets: Fotos locais e API DiceBear para placeholders de iniciais.

## 📁 Estrutura do Projeto

- `index.html`: Arquivo único contendo toda a lógica de interface (UI), estados de navegação e chamadas de API.

- `README.md`: Documentação e guia de uso.

## ⚙️ Configuração e Instalação

1. Google Sheets: Crie uma planilha com as colunas: timestamp, avaliador, atleta_avaliado, posicao, nota, velocidade, movimentacao.

2. Apps Script: Cole o código de backend no editor de scripts da planilha e publique como "Web App" com acesso para "Qualquer pessoa".

3. Link de Integração: Substitua a constante APPS_SCRIPT_URL no index.html pela URL gerada na publicação do script.

4. Hospedagem: O arquivo index.html pode ser aberto localmente ou hospedado gratuitamente via GitHub Pages, Vercel ou Netlify.

## 🔐 Segurança e Privacidade

O sistema utiliza uma verificação via script para validar se o nome do atleta já consta na lista de envios, prevenindo votos repetidos. Apenas o administrador da planilha tem visibilidade sobre os dados individuais, protegendo a privacidade das opiniões dos atletas.

Desenvolvido para transformar a coleta de estatísticas em um processo ágil e visual para times amadores e escolinhas de futebol.

## 🧩 Versão Revisada do Apps Script

Foi adicionado o arquivo `APPS_SCRIPT_REVISADO.gs` com uma versão pronta para uso do backend, incluindo:
- lock de concorrência (`LockService`),
- normalização de nomes para anti-duplicata,
- escrita em lote no submit final,
- validações de payload,
- padronização de timestamp em ISO (`toISOString`).

Você pode copiar esse arquivo diretamente para o editor do Google Apps Script da planilha.

## 🧯 Checklist de Publicação e Rollback

Para reduzir risco de regressão em novas versões, use o checklist:
- `CHECKLIST_PUBLICACAO_ROLLBACK.md`
