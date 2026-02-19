# ⚽ Avaliação Coletiva de Atletas

Sistema simples e funcional para que atletas de um time avaliem uns aos outros em três critérios: **nota geral (0–10)**, **velocidade (0–5)** e **movimentação (0–5)**, além da **posição (D/M/A)**.  

Cada jogador se identifica, avalia todos os colegas (exceto a si mesmo) e envia as respostas para uma **planilha Google** centralizada, acessível apenas pelo organizador.

## 🚀 Funcionalidades

- ✅ Seleção do avaliador em uma lista pré-definida
- ✅ Avaliação individual de cada atleta com sliders intuitivos
- ✅ Impedimento de autoavaliação
- ✅ Prevenção de votos duplicados por avaliador
- ✅ Integração com Google Apps Script para envio dos dados
- ✅ Armazenamento seguro em planilha privada

## 🛠️ Tecnologias utilizadas

- HTML5 + CSS3 (com Tailwind CSS)
- JavaScript (vanilla)
- Google Apps Script (backend)
- Google Planilhas (banco de dados)

## 📁 Estrutura

- `index.html` — interface completa do formulário
- `README.md` — documentação do projeto

## 🔐 Privacidade

Apenas o proprietário da planilha tem acesso aos dados finais. O script impede múltiplos envios do mesmo avaliador.

## 📦 Como usar

1. Faça uma cópia da planilha modelo (instruções no código)
2. Implante o Google Apps Script como web app
3. Atualize a URL no arquivo `index.html`
4. Publique no GitHub Pages e compartilhe o link com os atletas

---

Desenvolvido para facilitar a coleta de feedback técnico em times amadores e escolinhas de futebol.