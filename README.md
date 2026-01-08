# 🚀 VSCodia

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-2.0-blue?style=for-the-badge&logo=tauri" alt="Tauri">
  <img src="https://img.shields.io/badge/Rust-Backend-orange?style=for-the-badge&logo=rust" alt="Rust">
  <img src="https://img.shields.io/badge/Monaco-Editor-purple?style=for-the-badge" alt="Monaco">
  <img src="https://img.shields.io/badge/AI-Agent-green?style=for-the-badge&logo=openai" alt="AI Agent">
</p>

<p align="center">
  <b>Editor de código leve com Agente AI integrado</b><br>
  Um editor moderno construído com Tauri, Rust e Monaco Editor, com terminal estilo Alacritty e integração Git completa.
</p>

---

## ✨ Features

### 📝 Editor
- **Monaco Editor** - O mesmo editor do VS Code
- **Syntax highlighting** para 20+ linguagens
- **Minimap**, word wrap, auto-indentação
- **Autosave** automático (configurável)
- **Multi-tabs** com indicador de modificação

### 🤖 Agente AI
- **Modo Agente** - AI executa comandos automaticamente
- **Edição de código** - AI pode modificar arquivos abertos
- **Criação de arquivos** - AI cria novos arquivos via comando
- **Contexto inteligente** - Envia código e terminal como contexto
- Integração com **Azure AI / Claude**

### 💻 Terminal (Estilo Alacritty)
- **xterm.js** com PTY real
- Tema escuro inspirado no GitHub
- **Autocomplete** de comandos
- Histórico de comandos
- Cores ANSI completas

### 🔀 Git Integration
- **Status** em tempo real
- **Stage/Unstage** arquivos
- **Commit** com mensagem
- **Push/Pull** para remoto
- **Branches** - criar, trocar, listar
- **Graph** de commits visual
- Seletor de branch no status bar

### 🌐 Live Server
- Servidor HTTP integrado (Rust)
- **Hot reload** automático
- Indicador visual no status bar
- Porta automática (5500-5510)

---

## 🖼️ Screenshots

```
┌─────────────────────────────────────────────────────────────────┐
│ [Explorer] [Search] [Git] [Server]     │  Monaco Editor        │ Chat AI │
│ ─────────────────────────              │                       │         │
│ 📁 src                                 │  // Your code here    │ 🤖 Olá! │
│   📄 main.js                           │                       │         │
│   📄 app.js                            │                       │         │
│ 📁 src-tauri                           │                       │         │
│   📄 main.rs                           ├───────────────────────┤         │
│                                        │ Terminal (PowerShell) │         │
│                                        │ PS> git status        │         │
├────────────────────────────────────────┴───────────────────────┴─────────┤
│ 🔀 main │ ⚡ Agente │ 📡 :5500 │                    UTF-8 │ Ln 1, Col 1 │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## ⌨️ Atalhos de Teclado

| Atalho | Ação |
|--------|------|
| `Ctrl + S` | Salvar arquivo |
| `Ctrl + B` | Toggle Sidebar |
| `Ctrl + Shift + '` | Toggle Terminal |
| `Ctrl + `` ` `` | Toggle Terminal (alternativo) |
| `Ctrl + Shift + E` | Explorer |
| `Ctrl + Shift + F` | Buscar |
| `Ctrl + Shift + G` | Git |
| `Ctrl + W` | Fechar tab |
| `Ctrl + Enter` | Commit (no campo de mensagem) |

---

## 🛠️ Instalação

### Pré-requisitos

- [Node.js](https://nodejs.org/) 18+
- [Rust](https://rustup.rs/) 1.70+
- [Tauri CLI](https://tauri.app/)

### Setup

```bash
# Clone o repositório
git clone https://github.com/leonardo-matheus/vscodia-tauri.git
cd vscodia-tauri

# Instale dependências
npm install

# Configure as variáveis de ambiente
cp src-tauri/.env.example src-tauri/.env
# Edite o .env com suas credenciais

# Execute em modo desenvolvimento
npm run tauri dev

# Build para produção
npm run tauri build
```

### Variáveis de Ambiente

Crie o arquivo `src-tauri/.env`:

```env
AZURE_AI_API_KEY=sua_chave_aqui
AZURE_AI_BASE_URL=https://sua-url.services.ai.azure.com
```

---

## 📁 Estrutura do Projeto

```
vscodia-tauri/
├── src/
│   ├── components/
│   │   ├── state.js      # Estado global
│   │   ├── utils.js      # Funções utilitárias
│   │   ├── terminal.js   # Terminal xterm.js
│   │   ├── chat.js       # Chat AI
│   │   └── explorer.js   # File explorer
│   └── main.js           # Entry point
├── src-tauri/
│   ├── src/
│   │   └── main.rs       # Backend Rust
│   ├── Cargo.toml
│   └── tauri.conf.json
├── index.html
├── style.css
└── package.json
```

---

## 🔧 Tecnologias

| Camada | Tecnologia |
|--------|------------|
| **Framework** | [Tauri 2.0](https://tauri.app/) |
| **Backend** | [Rust](https://www.rust-lang.org/) |
| **Frontend** | Vanilla JS + CSS |
| **Editor** | [Monaco Editor](https://microsoft.github.io/monaco-editor/) |
| **Terminal** | [xterm.js](https://xtermjs.org/) + PTY |
| **AI** | Azure AI / Claude API |
| **HTTP** | reqwest (Rust) |

---

## 🤖 Como usar o Agente AI

O Agente AI pode executar comandos e editar arquivos. Exemplos:

```
👤 "Liste os arquivos deste diretório"
🤖 Executando: Get-ChildItem
   [mostra arquivos]

👤 "Crie um arquivo index.html com uma página básica"
🤖 ✅ Arquivo criado: index.html

👤 "Adicione uma função de soma no arquivo atual"
🤖 ✅ Arquivo atualizado!

👤 "Instale as dependências e inicie o servidor"
🤖 Executando: npm install
   Executando: npm run dev
```

---

## 📝 Roadmap

- [x] Editor Monaco
- [x] Terminal PTY (xterm.js)
- [x] Agente AI com execução de comandos
- [x] Integração Git completa
- [x] Live Server
- [ ] Extensões/Plugins
- [ ] Múltiplos terminais
- [ ] Temas customizáveis
- [ ] Integração com GitHub Copilot
- [ ] Debug integrado

---

## 🤝 Contribuindo

Contribuições são bem-vindas! Por favor:

1. Fork o projeto
2. Crie uma branch (`git checkout -b feature/nova-feature`)
3. Commit suas mudanças (`git commit -m 'Add nova feature'`)
4. Push para a branch (`git push origin feature/nova-feature`)
5. Abra um Pull Request

---

## 📄 Licença

Este projeto está sob a licença MIT. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.

---

## 👨‍💻 Autor

**Leonardo Silva**

- GitHub: [@leonardo-matheus](https://github.com/leonardo-matheus)

---

<p align="center">
  Feito com ❤️ e muito ☕
</p>
