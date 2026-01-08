/* ============================================
   VSCodia Tauri - Main Application
   Com Agente AI, Terminal Avançado, Git Integration, Live Server
   ============================================ */

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

// ============================================
// State
// ============================================
let currentWorkspace = '';
let openFiles = new Map();
let activeFile = null;
let editor = null;
let chatSessionId = `chat_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
let contextMenuTarget = null;
let dialogCallback = null;
let expandedFolders = new Set();

// Agent mode state
let agentMode = true;
let terminalHistory = [];
let terminalOutput = [];
let commandHistory = [];
let historyIndex = -1;
let autocompleteIndex = -1;

// Terminal tabs
let terminalTabs = [];
let activeTerminalTab = 0;

// Autosave
let autosaveEnabled = true;
let autosaveTimer = null;
const AUTOSAVE_DELAY = 1500; // ms

// Live server state
let liveServerActive = false;
let liveServerPort = 5500;

// Terminal xterm.js
let xterm = null;
let xtermFitAddon = null;
let terminalReady = false;

// Sidebar collapsed state
let sidebarCollapsed = false;

// Git state
let gitBranch = '';
let gitChanges = [];
let gitCommits = [];
let gitBranches = [];
let isGitRepo = false;

// Common commands for autocomplete
const commonCommands = [
  { cmd: 'cd', desc: 'Mudar diretório', icon: 'fa-folder' },
  { cmd: 'ls', desc: 'Listar arquivos (alias)', icon: 'fa-list' },
  { cmd: 'dir', desc: 'Listar arquivos', icon: 'fa-list' },
  { cmd: 'Get-ChildItem', desc: 'Listar arquivos (PS)', icon: 'fa-list' },
  { cmd: 'Get-Content', desc: 'Ler conteúdo de arquivo', icon: 'fa-file-alt' },
  { cmd: 'Set-Content', desc: 'Escrever em arquivo', icon: 'fa-file-export' },
  { cmd: 'Remove-Item', desc: 'Remover arquivo/pasta', icon: 'fa-trash' },
  { cmd: 'New-Item', desc: 'Criar arquivo/pasta', icon: 'fa-plus' },
  { cmd: 'Copy-Item', desc: 'Copiar arquivo/pasta', icon: 'fa-copy' },
  { cmd: 'Move-Item', desc: 'Mover arquivo/pasta', icon: 'fa-arrows-alt' },
  { cmd: 'npm', desc: 'Node Package Manager', icon: 'fa-npm fab' },
  { cmd: 'npm install', desc: 'Instalar dependências', icon: 'fa-npm fab' },
  { cmd: 'npm run dev', desc: 'Executar dev server', icon: 'fa-npm fab' },
  { cmd: 'npm run build', desc: 'Build do projeto', icon: 'fa-npm fab' },
  { cmd: 'npm test', desc: 'Rodar testes', icon: 'fa-npm fab' },
  { cmd: 'node', desc: 'Executar JavaScript', icon: 'fa-node-js fab' },
  { cmd: 'cargo', desc: 'Rust package manager', icon: 'fa-cog' },
  { cmd: 'cargo build', desc: 'Compilar projeto Rust', icon: 'fa-cog' },
  { cmd: 'cargo run', desc: 'Executar projeto Rust', icon: 'fa-cog' },
  { cmd: 'cargo test', desc: 'Testar projeto Rust', icon: 'fa-cog' },
  { cmd: 'git', desc: 'Controle de versão', icon: 'fa-git-alt fab' },
  { cmd: 'git status', desc: 'Status do repositório', icon: 'fa-git-alt fab' },
  { cmd: 'git add', desc: 'Adicionar arquivos', icon: 'fa-git-alt fab' },
  { cmd: 'git add .', desc: 'Adicionar todos arquivos', icon: 'fa-git-alt fab' },
  { cmd: 'git commit -m "', desc: 'Commit das mudanças', icon: 'fa-git-alt fab' },
  { cmd: 'git push', desc: 'Enviar para remoto', icon: 'fa-git-alt fab' },
  { cmd: 'git pull', desc: 'Baixar do remoto', icon: 'fa-git-alt fab' },
  { cmd: 'git checkout', desc: 'Mudar branch', icon: 'fa-git-alt fab' },
  { cmd: 'git branch', desc: 'Listar branches', icon: 'fa-git-alt fab' },
  { cmd: 'git log --oneline -10', desc: 'Ver commits', icon: 'fa-git-alt fab' },
  { cmd: 'python', desc: 'Executar Python', icon: 'fa-python fab' },
  { cmd: 'pip install', desc: 'Instalar pacote Python', icon: 'fa-python fab' },
  { cmd: 'curl', desc: 'HTTP request', icon: 'fa-globe' },
  { cmd: 'Invoke-WebRequest', desc: 'HTTP request (PS)', icon: 'fa-globe' },
  { cmd: 'cat', desc: 'Mostrar conteúdo', icon: 'fa-file-alt' },
  { cmd: 'echo', desc: 'Imprimir texto', icon: 'fa-comment' },
  { cmd: 'pwd', desc: 'Diretório atual', icon: 'fa-folder-open' },
  { cmd: 'clear', desc: 'Limpar terminal', icon: 'fa-eraser' },
  { cmd: 'cls', desc: 'Limpar terminal (Win)', icon: 'fa-eraser' },
];

// ============================================
// Initialization
// ============================================
document.addEventListener('DOMContentLoaded', async () => {
  // Initialize Monaco Editor
  require.config({ paths: { vs: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.45.0/min/vs' }});
  
  require(['vs/editor/editor.main'], async () => {
    monaco.editor.defineTheme('vscodia-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#1e1e1e',
        'editor.foreground': '#d4d4d4',
        'editorLineNumber.foreground': '#858585',
        'editorCursor.foreground': '#aeafad',
        'editor.selectionBackground': '#264f78',
        'editor.lineHighlightBackground': '#2a2d2e'
      }
    });
    
    editor = monaco.editor.create(document.getElementById('monaco-editor'), {
      theme: 'vscodia-dark',
      fontSize: 14,
      fontFamily: "'Consolas', 'Courier New', monospace",
      minimap: { enabled: true },
      automaticLayout: true,
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      lineNumbers: 'on',
      renderWhitespace: 'selection',
      tabSize: 2,
      insertSpaces: true
    });
    
    editor.onDidChangeCursorPosition((e) => {
      document.getElementById('status-line').textContent = 
        `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
    });
    
    editor.onDidChangeModelContent(() => {
      if (activeFile && openFiles.has(activeFile)) {
        const file = openFiles.get(activeFile);
        const currentContent = editor.getValue();
        file.modified = currentContent !== file.originalContent;
        file.content = currentContent;
        updateTabState(activeFile);
        
        // Autosave
        if (autosaveEnabled && file.modified) {
          clearTimeout(autosaveTimer);
          autosaveTimer = setTimeout(() => {
            saveFile(true); // silent save
          }, AUTOSAVE_DELAY);
        }
      }
    });
    
    // Load workspace
    await loadWorkspace();
  });
  
  // Setup event listeners
  setupEventListeners();
  setupKeyboardShortcuts();
  setupTerminalAutocomplete();
  
  // Initial chat message
  addChatMessage('assistant', `👋 Olá! Sou seu assistente de programação.

**Modo Agente Ativo** - Posso executar comandos e editar arquivos!

Exemplos:
- "Liste os arquivos deste diretório"  
- "Crie um arquivo index.html com uma página básica"
- "Adicione uma função de soma no arquivo atual"
- "Inicie o live server"

Pergunte qualquer coisa sobre código!`);
});

// ============================================
// File System - Tauri Commands
// ============================================

async function loadWorkspace() {
  try {
    currentWorkspace = await invoke('get_workspace');
    document.getElementById('workspace-path').textContent = currentWorkspace;
    await refreshExplorer();
    
    // Initialize Git
    await initGit();
    
  } catch (err) {
    console.error('Error loading workspace:', err);
  }
}

async function setWorkspace(path) {
  try {
    currentWorkspace = await invoke('set_workspace', { path });
    document.getElementById('workspace-path').textContent = currentWorkspace;
    expandedFolders.clear();
    await refreshExplorer();
    
    // Re-initialize Git for new workspace
    await initGit();
    
    // Para o live server se estava rodando
    if (liveServerActive) {
      await stopLiveServerReal();
    }
    
  } catch (err) {
    alert(`Erro: ${err}`);
  }
}

async function refreshExplorer() {
  const tree = document.getElementById('file-tree');
  tree.innerHTML = '<div class="loading"></div>';
  
  try {
    const files = await invoke('list_files', { path: currentWorkspace });
    tree.innerHTML = '';
    renderFileTree(tree, files, currentWorkspace);
  } catch (err) {
    tree.innerHTML = `<div class="error">Erro: ${err}</div>`;
  }
}

function renderFileTree(container, files, parentPath) {
  files.forEach(file => {
    const item = document.createElement('div');
    item.className = 'tree-item';
    item.dataset.path = file.path;
    item.dataset.type = file.type;
    
    const icon = getFileIcon(file.name, file.type);
    item.innerHTML = `
      <i class="${icon.class}" style="color: ${icon.color}"></i>
      <span class="tree-item-name">${file.name}</span>
    `;
    
    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (file.type === 'directory') {
        await toggleFolder(item, file.path);
      } else {
        await openFile(file.path);
      }
    });
    
    item.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e, file);
    });
    
    container.appendChild(item);
    
    if (file.type === 'directory' && expandedFolders.has(file.path)) {
      const children = document.createElement('div');
      children.className = 'tree-children';
      children.id = `folder-${btoa(file.path)}`;
      container.appendChild(children);
      loadFolderChildren(file.path);
    }
  });
}

async function toggleFolder(item, folderPath) {
  const childrenId = `folder-${btoa(folderPath)}`;
  let children = document.getElementById(childrenId);
  
  if (children) {
    children.classList.toggle('collapsed');
    if (children.classList.contains('collapsed')) {
      expandedFolders.delete(folderPath);
      item.querySelector('i').className = 'fas fa-folder folder-icon';
    } else {
      expandedFolders.add(folderPath);
      item.querySelector('i').className = 'fas fa-folder-open folder-icon';
    }
  } else {
    children = document.createElement('div');
    children.className = 'tree-children';
    children.id = childrenId;
    item.after(children);
    expandedFolders.add(folderPath);
    item.querySelector('i').className = 'fas fa-folder-open folder-icon';
    await loadFolderChildren(folderPath);
  }
}

async function loadFolderChildren(folderPath) {
  const childrenId = `folder-${btoa(folderPath)}`;
  const children = document.getElementById(childrenId);
  if (!children) return;
  
  children.innerHTML = '<div class="loading"></div>';
  
  try {
    const files = await invoke('list_files', { path: folderPath });
    children.innerHTML = '';
    renderFileTree(children, files, folderPath);
  } catch (err) {
    children.innerHTML = '<div class="error">Erro</div>';
  }
}

// ============================================
// File Operations
// ============================================
async function openFile(filePath) {
  if (openFiles.has(filePath)) {
    switchToFile(filePath);
    return;
  }
  
  try {
    const data = await invoke('read_file', { path: filePath });
    
    openFiles.set(filePath, {
      content: data.content,
      originalContent: data.content,
      modified: false,
      language: data.language,
      name: data.name
    });
    
    createTab(filePath, data.name);
    switchToFile(filePath);
    
  } catch (err) {
    alert(`Erro ao abrir arquivo: ${err}`);
  }
}

function switchToFile(filePath) {
  if (!openFiles.has(filePath)) return;
  
  const file = openFiles.get(filePath);
  activeFile = filePath;
  
  const model = monaco.editor.createModel(file.content, file.language);
  editor.setModel(model);
  
  document.getElementById('welcome-screen').classList.add('hidden');
  document.getElementById('monaco-editor').classList.add('active');
  
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  const tab = document.querySelector(`.tab[data-path="${CSS.escape(filePath)}"]`);
  if (tab) tab.classList.add('active');
  
  document.getElementById('status-language').textContent = file.language || 'Plaintext';
  updateContextIndicator();
  
  document.querySelectorAll('.tree-item').forEach(i => i.classList.remove('selected'));
  const treeItem = document.querySelector(`.tree-item[data-path="${CSS.escape(filePath)}"]`);
  if (treeItem) treeItem.classList.add('selected');
}

function createTab(filePath, name) {
  const tabs = document.getElementById('tabs');
  const icon = getFileIcon(name, 'file');
  
  const tab = document.createElement('div');
  tab.className = 'tab';
  tab.dataset.path = filePath;
  tab.innerHTML = `
    <i class="tab-icon ${icon.class}" style="color: ${icon.color}"></i>
    <span class="tab-name">${name}</span>
    <span class="tab-modified"></span>
    <span class="tab-close"><i class="fas fa-times"></i></span>
  `;
  
  tab.addEventListener('click', (e) => {
    if (!e.target.closest('.tab-close')) {
      switchToFile(filePath);
    }
  });
  
  tab.querySelector('.tab-close').addEventListener('click', (e) => {
    e.stopPropagation();
    closeTab(filePath);
  });
  
  tabs.appendChild(tab);
}

function updateTabState(filePath) {
  const tab = document.querySelector(`.tab[data-path="${CSS.escape(filePath)}"]`);
  if (!tab) return;
  
  const file = openFiles.get(filePath);
  tab.classList.toggle('modified', file.modified);
}

async function closeTab(filePath) {
  const file = openFiles.get(filePath);
  
  if (file?.modified) {
    if (!confirm('Arquivo modificado. Deseja fechar sem salvar?')) {
      return;
    }
  }
  
  const tab = document.querySelector(`.tab[data-path="${CSS.escape(filePath)}"]`);
  if (tab) tab.remove();
  
  openFiles.delete(filePath);
  
  if (activeFile === filePath) {
    const remaining = Array.from(openFiles.keys());
    if (remaining.length > 0) {
      switchToFile(remaining[remaining.length - 1]);
    } else {
      activeFile = null;
      document.getElementById('welcome-screen').classList.remove('hidden');
      document.getElementById('monaco-editor').classList.remove('active');
      editor.setModel(null);
      updateContextIndicator();
    }
  }
}

async function saveFile(silent = false) {
  if (!activeFile) return;
  
  const file = openFiles.get(activeFile);
  if (!file) return;
  
  const content = editor.getValue();
  
  try {
    await invoke('write_file', { path: activeFile, content });
    
    file.content = content;
    file.originalContent = content;
    file.modified = false;
    updateTabState(activeFile);
    
    if (!silent) {
      showToast('Arquivo salvo!');
    }
    
    // Atualiza Git status após salvar
    if (isGitRepo) {
      setTimeout(refreshGitStatus, 500);
    }
    
  } catch (err) {
    if (!silent) {
      alert(`Erro ao salvar: ${err}`);
    }
  }
}

// Toast notification
function showToast(message, duration = 2000) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), duration);
}

// Toggle sidebar
function toggleSidebar() {
  sidebarCollapsed = !sidebarCollapsed;
  document.getElementById('sidebar').classList.toggle('collapsed', sidebarCollapsed);
  document.body.classList.toggle('sidebar-collapsed', sidebarCollapsed);
}

// Live Server usando backend Rust
async function toggleLiveServer() {
  const serverBtn = document.getElementById('status-server');
  const activityIcon = document.getElementById('activity-live-server');
  
  if (liveServerActive) {
    // Parar servidor
    try {
      const result = await invoke('stop_live_server');
      liveServerActive = false;
      liveServerPort = 0;
      
      serverBtn.classList.remove('active');
      serverBtn.innerHTML = '<i class="fas fa-broadcast-tower"></i>';
      serverBtn.title = 'Iniciar Live Server';
      activityIcon?.classList.remove('server-active');
      
      showToast('Live Server parado');
    } catch (err) {
      showToast(`Erro: ${err}`);
    }
  } else {
    // Iniciar servidor
    try {
      const result = await invoke('start_live_server');
      liveServerActive = true;
      liveServerPort = result.port;
      
      serverBtn.classList.add('active');
      serverBtn.innerHTML = `<i class="fas fa-broadcast-tower"></i> :${result.port}`;
      serverBtn.title = `Live Server ativo - Clique para parar`;
      activityIcon?.classList.add('server-active');
      
      showToast(`🚀 ${result.message}`);
    } catch (err) {
      showToast(`Erro ao iniciar: ${err}`);
    }
  }
}

async function openFolderDialog() {
  try {
    const selected = await invoke('open_folder_dialog');
    
    if (selected) {
      await setWorkspace(selected);
    }
  } catch (err) {
    console.error('Error opening folder dialog:', err);
  }
}

async function createNewFile() {
  showDialog('Novo Arquivo', 'Nome do arquivo:', '', async (name) => {
    if (!name) return;
    
    const basePath = contextMenuTarget?.type === 'directory' 
      ? contextMenuTarget.path 
      : currentWorkspace;
    const filePath = `${basePath}\\${name}`;
    
    try {
      await invoke('create_file', { path: filePath, content: '' });
      await refreshExplorer();
      await openFile(filePath);
    } catch (err) {
      alert(`Erro: ${err}`);
    }
  });
}

async function createNewFolder() {
  showDialog('Nova Pasta', 'Nome da pasta:', '', async (name) => {
    if (!name) return;
    
    const basePath = contextMenuTarget?.type === 'directory' 
      ? contextMenuTarget.path 
      : currentWorkspace;
    const folderPath = `${basePath}\\${name}`;
    
    try {
      await invoke('create_folder', { path: folderPath });
      await refreshExplorer();
    } catch (err) {
      alert(`Erro: ${err}`);
    }
  });
}

// ============================================
// Context Menu
// ============================================
function showContextMenu(e, file) {
  contextMenuTarget = file;
  const menu = document.getElementById('context-menu');
  menu.classList.remove('hidden');
  menu.style.left = `${e.pageX}px`;
  menu.style.top = `${e.pageY}px`;
}

function hideContextMenu() {
  document.getElementById('context-menu').classList.add('hidden');
  contextMenuTarget = null;
}

async function contextAction(action) {
  hideContextMenu();
  if (!contextMenuTarget) return;
  
  switch (action) {
    case 'open':
      if (contextMenuTarget.type === 'file') {
        await openFile(contextMenuTarget.path);
      }
      break;
      
    case 'rename':
      showDialog('Renomear', 'Novo nome:', contextMenuTarget.name, async (newName) => {
        if (!newName || newName === contextMenuTarget.name) return;
        
        const dir = contextMenuTarget.path.substring(0, contextMenuTarget.path.lastIndexOf('\\'));
        const newPath = `${dir}\\${newName}`;
        
        try {
          await invoke('rename_file', { oldPath: contextMenuTarget.path, newPath });
          await refreshExplorer();
        } catch (err) {
          alert(`Erro: ${err}`);
        }
      });
      break;
      
    case 'delete':
      if (confirm(`Excluir "${contextMenuTarget.name}"?`)) {
        try {
          await invoke('delete_file', { path: contextMenuTarget.path });
          
          if (openFiles.has(contextMenuTarget.path)) {
            closeTab(contextMenuTarget.path);
          }
          
          await refreshExplorer();
        } catch (err) {
          alert(`Erro: ${err}`);
        }
      }
      break;
      
    case 'newFile':
      createNewFile();
      break;
      
    case 'newFolder':
      createNewFolder();
      break;
      
    case 'copyPath':
      navigator.clipboard.writeText(contextMenuTarget.path);
      break;
  }
}

// ============================================
// Search
// ============================================
async function performSearch() {
  const query = document.getElementById('search-input').value.trim();
  if (!query) return;
  
  const results = document.getElementById('search-results');
  results.innerHTML = '<div class="loading"></div>';
  
  try {
    const data = await invoke('search_files', { query, searchPath: currentWorkspace });
    
    if (data.length === 0) {
      results.innerHTML = '<div class="no-results">Nenhum resultado encontrado</div>';
      return;
    }
    
    results.innerHTML = '';
    data.forEach(r => {
      const item = document.createElement('div');
      item.className = 'search-result';
      item.innerHTML = `
        <div class="search-result-file">${r.name}</div>
        <div class="search-result-line">Linha ${r.line}</div>
        <div class="search-result-content">${escapeHtml(r.content)}</div>
      `;
      item.addEventListener('click', async () => {
        await openFile(r.path);
        editor.revealLineInCenter(r.line);
        editor.setPosition({ lineNumber: r.line, column: 1 });
        editor.focus();
      });
      results.appendChild(item);
    });
    
  } catch (err) {
    results.innerHTML = `<div class="error">Erro: ${err}</div>`;
  }
}

// ============================================
// Terminal PTY com xterm.js (Estilo Alacritty)
// ============================================

async function initTerminal() {
  const container = document.getElementById('xterm-container');
  if (!container || xterm) return;
  
  // Criar instância do xterm
  xterm = new Terminal({
    theme: {
      background: '#0d1117',
      foreground: '#c9d1d9',
      cursor: '#58a6ff',
      cursorAccent: '#0d1117',
      selection: 'rgba(56, 139, 253, 0.4)',
      black: '#484f58',
      red: '#ff7b72',
      green: '#3fb950',
      yellow: '#d29922',
      blue: '#58a6ff',
      magenta: '#bc8cff',
      cyan: '#39c5cf',
      white: '#b1bac4',
      brightBlack: '#6e7681',
      brightRed: '#ffa198',
      brightGreen: '#56d364',
      brightYellow: '#e3b341',
      brightBlue: '#79c0ff',
      brightMagenta: '#d2a8ff',
      brightCyan: '#56d4dd',
      brightWhite: '#f0f6fc',
    },
    fontFamily: "'Cascadia Code', 'Consolas', 'Courier New', monospace",
    fontSize: 14,
    lineHeight: 1.2,
    cursorBlink: true,
    cursorStyle: 'bar',
    scrollback: 10000,
    allowProposedApi: true,
  });
  
  // Addon para ajustar tamanho
  xtermFitAddon = new FitAddon.FitAddon();
  xterm.loadAddon(xtermFitAddon);
  
  // Addon para links
  const webLinksAddon = new WebLinksAddon.WebLinksAddon();
  xterm.loadAddon(webLinksAddon);
  
  // Abrir no container
  xterm.open(container);
  xtermFitAddon.fit();
  
  // Escutar output do PTY
  await listen('terminal-output', (event) => {
    if (xterm) {
      xterm.write(event.payload);
      // Guardar para contexto do agente
      terminalOutput.push({ text: event.payload, type: 'stdout', timestamp: Date.now() });
      if (terminalOutput.length > 100) terminalOutput.shift();
    }
  });
  
  // Escutar exit do terminal
  await listen('terminal-exit', () => {
    xterm?.write('\r\n\x1b[33m[Processo encerrado]\x1b[0m\r\n');
    terminalReady = false;
  });
  
  // Enviar input para o PTY
  xterm.onData(async (data) => {
    if (terminalReady) {
      try {
        await invoke('write_terminal', { data });
        // Guardar comandos para histórico (detecta Enter)
        if (data === '\r') {
          terminalHistory.push({ command: currentTerminalLine, timestamp: Date.now() });
          currentTerminalLine = '';
        } else if (data === '\x7f') { // Backspace
          currentTerminalLine = currentTerminalLine.slice(0, -1);
        } else if (data.length === 1 && data.charCodeAt(0) >= 32) {
          currentTerminalLine += data;
        }
      } catch (err) {
        console.error('Terminal write error:', err);
      }
    }
  });
  
  // Iniciar PTY
  await spawnTerminalProcess();
}

let currentTerminalLine = '';

async function spawnTerminalProcess() {
  try {
    await invoke('spawn_terminal');
    terminalReady = true;
    xterm?.focus();
  } catch (err) {
    console.error('Spawn terminal error:', err);
    xterm?.write(`\x1b[31mErro ao iniciar terminal: ${err}\x1b[0m\r\n`);
  }
}

function toggleTerminal() {
  const container = document.getElementById('terminal-container');
  container.classList.toggle('active');
  
  if (container.classList.contains('active')) {
    if (!xterm) {
      initTerminal();
    } else {
      setTimeout(() => {
        xtermFitAddon?.fit();
        xterm?.focus();
      }, 100);
    }
  }
}

function clearTerminal() {
  if (xterm) {
    xterm.clear();
    terminalOutput = [];
  }
}

// Função para o agente executar comandos
async function executeTerminalCommand(command, fromAgent = false) {
  if (!terminalReady || !xterm) {
    // Fallback para o método antigo
    return executeCommandFallback(command, fromAgent);
  }
  
  // Escreve o comando no terminal
  await invoke('write_terminal', { data: command + '\r' });
  
  // Guardar para histórico
  terminalHistory.push({ command, timestamp: Date.now() });
  
  // Aguardar um pouco para o output
  await new Promise(resolve => setTimeout(resolve, 500));
}

// Fallback quando PTY não está disponível
async function executeCommandFallback(command, fromAgent = false) {
  try {
    const result = await invoke('execute_command', { 
      command, 
      cwd: currentWorkspace 
    });
    
    // Mostrar no xterm se disponível
    if (xterm) {
      if (fromAgent) {
        xterm.write(`\x1b[33m⚡ ${command}\x1b[0m\r\n`);
      }
      if (result.stdout) {
        xterm.write(result.stdout.replace(/\n/g, '\r\n'));
      }
      if (result.stderr) {
        xterm.write(`\x1b[31m${result.stderr.replace(/\n/g, '\r\n')}\x1b[0m`);
      }
    }
    
    terminalOutput.push({ text: result.stdout || result.stderr, type: 'stdout', timestamp: Date.now() });
    terminalHistory.push({ command, timestamp: Date.now() });
    
    return result.exit_code;
  } catch (err) {
    if (xterm) {
      xterm.write(`\x1b[31mErro: ${err}\x1b[0m\r\n`);
    }
    return -1;
  }
}

// Output para o terminal (usado pelo agente)
function appendTerminalOutput(text, type) {
  if (xterm) {
    const colors = {
      'command': '\x1b[32m',
      'ai-command': '\x1b[33m',
      'stdout': '\x1b[0m',
      'stderr': '\x1b[31m',
      'info': '\x1b[36m',
    };
    const color = colors[type] || '\x1b[0m';
    xterm.write(`${color}${text}\x1b[0m\r\n`);
  }
  terminalOutput.push({ text, type, timestamp: Date.now() });
  if (terminalOutput.length > 100) terminalOutput.shift();
}

function setupTerminalAutocomplete() {
  // Autocomplete agora é tratado pelo PTY/shell
  // Mantemos apenas o resize observer
  const terminalContainer = document.getElementById('terminal-container');
  const resizeObserver = new ResizeObserver(() => {
    if (xtermFitAddon && xterm) {
      xtermFitAddon.fit();
    }
  });
  resizeObserver.observe(terminalContainer);
}

// ============================================
// Chat with Agent Mode
// ============================================
function updateContextIndicator() {
  const indicator = document.getElementById('context-indicator');
  if (activeFile) {
    const file = openFiles.get(activeFile);
    indicator.textContent = `📄 Contexto: ${file?.name || 'arquivo'}`;
    indicator.classList.add('active');
  } else {
    indicator.classList.remove('active');
  }
}

function toggleAgentMode() {
  agentMode = !agentMode;
  const btn = document.getElementById('btn-toggle-agent');
  const modeIndicator = document.getElementById('agent-mode');
  const statusAgent = document.getElementById('status-agent');
  
  btn.classList.toggle('active', agentMode);
  modeIndicator.classList.toggle('disabled', !agentMode);
  
  if (agentMode) {
    modeIndicator.innerHTML = '<i class="fas fa-bolt"></i> Modo Agente: AI executa comandos no terminal';
    statusAgent.innerHTML = '<i class="fas fa-bolt"></i> Agente Ativo';
  } else {
    modeIndicator.innerHTML = '<i class="fas fa-comment"></i> Modo Chat: Apenas conversação';
    statusAgent.innerHTML = '<i class="fas fa-comment"></i> Chat';
  }
}

async function sendChat() {
  const input = document.getElementById('chat-input');
  const message = input.value.trim();
  if (!message) return;
  
  input.value = '';
  
  // Build context
  let context = '';
  
  // File context
  if (activeFile && openFiles.has(activeFile)) {
    const file = openFiles.get(activeFile);
    const content = editor.getValue();
    context += `Arquivo aberto: ${activeFile}\nLinguagem: ${file.language}\n\n\`\`\`${file.language}\n${content}\n\`\`\`\n\n`;
  }
  
  // Terminal context
  if (agentMode) {
    const recentOutput = terminalOutput.slice(-20).map(o => `[${o.type}] ${o.text}`).join('\n');
    const recentCommands = terminalHistory.slice(-10).map(c => c.command).join('\n');
    
    context += `\n--- TERMINAL ---
Diretório de trabalho: ${currentWorkspace}

Comandos recentes executados:
${recentCommands || 'nenhum'}

Output recente do terminal:
${recentOutput || 'vazio'}
--- FIM TERMINAL ---

IMPORTANTE: Você é um agente AI com capacidades de:
1. Executar comandos no terminal usando: <execute>comando</execute>
2. Editar o arquivo aberto usando: <edit>código completo do arquivo</edit>
3. Criar novos arquivos usando: <create path="caminho/arquivo.ext">conteúdo</create>

Exemplos:
- "liste os arquivos" → <execute>Get-ChildItem</execute>
- "instale as dependências" → <execute>npm install</execute>
- "adicione uma função" → <edit>código atualizado do arquivo</edit>
- "crie index.html" → <create path="index.html"><!DOCTYPE html>...</create>

Sempre use as tags apropriadas. Seja conciso nas explicações.
`;
  }
  
  addChatMessage('user', message);
  const loadingId = addChatMessage('assistant', '<div class="thinking"><i class="fas fa-brain"></i> Pensando...</div>');
  
  try {
    const response = await invoke('send_chat', {
      request: {
        message,
        session_id: chatSessionId,
        context
      }
    });
    
    // Process response
    let responseText = response.message;
    
    // Check for edit tags
    const editMatch = responseText.match(/<edit>([\s\S]*?)<\/edit>/);
    if (editMatch && activeFile) {
      const newContent = editMatch[1].trim();
      editor.setValue(newContent);
      responseText = responseText.replace(/<edit>[\s\S]*?<\/edit>/, '✅ Arquivo atualizado!');
      showToast('Código inserido no editor');
    }
    
    // Check for create tags
    const createRegex = /<create path="([^"]+)">([\s\S]*?)<\/create>/g;
    let createMatch;
    while ((createMatch = createRegex.exec(responseText)) !== null) {
      const filePath = createMatch[1];
      const content = createMatch[2].trim();
      const fullPath = `${currentWorkspace}\\${filePath}`;
      
      try {
        await invoke('create_file', { path: fullPath, content });
        await refreshExplorer();
        await openFile(fullPath);
        responseText = responseText.replace(createMatch[0], `✅ Arquivo criado: ${filePath}`);
        showToast(`Arquivo criado: ${filePath}`);
      } catch (err) {
        responseText = responseText.replace(createMatch[0], `❌ Erro ao criar ${filePath}: ${err}`);
      }
    }
    
    // Check for execute commands
    const executeRegex = /<execute>([\s\S]*?)<\/execute>/g;
    const commands = [];
    let match;
    
    while ((match = executeRegex.exec(responseText)) !== null) {
      commands.push(match[1].trim());
    }
    
    // Remove execute tags from display
    responseText = responseText.replace(executeRegex, '');
    
    // Update message
    updateChatMessage(loadingId, responseText);
    
    // Execute commands if agent mode is on
    if (agentMode && commands.length > 0) {
      for (const cmd of commands) {
        // Show command in chat
        appendCommandToChat(loadingId, cmd);
        
        // Open terminal if not open
        if (!document.getElementById('terminal-container').classList.contains('active')) {
          toggleTerminal();
        }
        
        // Execute command
        await executeTerminalCommand(cmd, true);
        
        // Wait a bit for output
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Get recent output
        const recentOutput = terminalOutput.slice(-5).map(o => o.text).join('\n');
        appendCommandOutputToChat(loadingId, recentOutput);
      }
    }
    
  } catch (err) {
    updateChatMessage(loadingId, `❌ Erro: ${err}`);
  }
}

function appendCommandToChat(msgId, command) {
  const msg = document.getElementById(msgId);
  if (!msg) return;
  
  const cmdDiv = document.createElement('div');
  cmdDiv.className = 'chat-command';
  cmdDiv.innerHTML = `
    <div class="cmd-label">⚡ Executando comando</div>
    <div class="cmd-text">${escapeHtml(command)}</div>
    <div class="cmd-output"></div>
  `;
  msg.appendChild(cmdDiv);
}

function appendCommandOutputToChat(msgId, output) {
  const msg = document.getElementById(msgId);
  if (!msg) return;
  
  const cmdOutputs = msg.querySelectorAll('.chat-command .cmd-output');
  const lastOutput = cmdOutputs[cmdOutputs.length - 1];
  if (lastOutput) {
    lastOutput.textContent = output || '(sem output)';
  }
}

function addChatMessage(role, content) {
  const container = document.getElementById('chat-messages');
  const id = `msg-${Date.now()}`;
  
  const msg = document.createElement('div');
  msg.className = `chat-message ${role}`;
  msg.id = id;
  
  if (role === 'assistant' && !content.includes('loading')) {
    msg.innerHTML = renderMarkdown(content);
  } else {
    msg.innerHTML = content;
  }
  
  container.appendChild(msg);
  container.scrollTop = container.scrollHeight;
  
  return id;
}

function updateChatMessage(id, content) {
  const msg = document.getElementById(id);
  if (msg) {
    // Keep existing command divs
    const existingCommands = msg.querySelectorAll('.chat-command');
    msg.innerHTML = renderMarkdown(content);
    existingCommands.forEach(cmd => msg.appendChild(cmd));
    document.getElementById('chat-messages').scrollTop = document.getElementById('chat-messages').scrollHeight;
  }
}

function renderMarkdown(text) {
  // Simples parser de markdown sem dependência externa
  if (!text) return '';
  
  let html = escapeHtml(text);
  
  // Code blocks ```
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    return `<pre><code class="language-${lang}">${code.trim()}</code></pre>`;
  });
  
  // Inline code `
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  
  // Bold **text**
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  
  // Italic *text*
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  
  // Headers
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
  
  // Lists
  html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');
  
  // Line breaks
  html = html.replace(/\n/g, '<br>');
  
  return html;
}

async function clearChat() {
  document.getElementById('chat-messages').innerHTML = '';
  terminalHistory = [];
  terminalOutput = [];
  
  try {
    await invoke('clear_chat', { sessionId: chatSessionId });
  } catch (err) {
    console.error('Error clearing chat:', err);
  }
  
  chatSessionId = `chat_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  // Add welcome message
  addChatMessage('assistant', `👋 Chat limpo! Modo Agente ${agentMode ? 'ativo' : 'desativado'}.`);
}

// ============================================
// Dialog
// ============================================
function showDialog(title, message, defaultValue, callback) {
  document.getElementById('dialog-title').textContent = message;
  document.getElementById('dialog-input').value = defaultValue || '';
  document.getElementById('dialog-overlay').classList.remove('hidden');
  document.getElementById('dialog-input').focus();
  document.getElementById('dialog-input').select();
  dialogCallback = callback;
}

function dialogConfirm() {
  const value = document.getElementById('dialog-input').value;
  document.getElementById('dialog-overlay').classList.add('hidden');
  if (dialogCallback) dialogCallback(value);
  dialogCallback = null;
}

function dialogCancel() {
  document.getElementById('dialog-overlay').classList.add('hidden');
  dialogCallback = null;
}

// ============================================
// Event Listeners
// ============================================
function setupEventListeners() {
  // Activity bar panels
  document.querySelectorAll('.activity-item[data-panel]').forEach(item => {
    item.addEventListener('click', () => {
      const panelId = item.dataset.panel;
      
      // If sidebar is collapsed, expand it
      if (sidebarCollapsed) {
        toggleSidebar();
      }
      
      document.querySelectorAll('.activity-item[data-panel]').forEach(i => i.classList.remove('active'));
      document.querySelectorAll('#sidebar .panel').forEach(p => p.classList.remove('active'));
      
      item.classList.add('active');
      document.getElementById(`${panelId}-panel`).classList.add('active');
    });
  });
  
    // Activity bar actions
  document.querySelectorAll('.activity-item[data-action]').forEach(item => {
    item.addEventListener('click', () => {
      const action = item.dataset.action;
      if (action === 'toggle-sidebar') toggleSidebar();
      if (action === 'live-server') toggleLiveServer();
    });
  });
  
  // Status bar Live Server (footer)
  const statusServer = document.getElementById('status-server');
  if (statusServer) {
    statusServer.addEventListener('click', toggleLiveServer);
    statusServer.style.cursor = 'pointer';
    statusServer.title = 'Clique para iniciar/parar Live Server';
  }
  
  // Status bar Git branch
  const statusBranch = document.getElementById('status-branch');
  if (statusBranch) {
    statusBranch.addEventListener('click', showBranchSelector);
  }
  
  // Git panel buttons
  document.getElementById('btn-git-refresh')?.addEventListener('click', refreshGitStatus);
  document.getElementById('btn-git-stage-all')?.addEventListener('click', gitStageAll);
  document.getElementById('btn-git-commit')?.addEventListener('click', gitCommit);
  document.getElementById('btn-git-push')?.addEventListener('click', gitPush);
  document.getElementById('btn-git-pull')?.addEventListener('click', gitPull);
  document.getElementById('btn-git-new-branch')?.addEventListener('click', gitCreateBranch);
  
  // Git commit input - Enter para commit
  document.getElementById('git-commit-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      gitCommit();
    }
  });
  
  // Workspace path click to open folder
  document.getElementById('workspace-path').addEventListener('click', openFolderDialog);
  
  // Buttons
  document.getElementById('btn-new-file').addEventListener('click', createNewFile);
  document.getElementById('btn-new-folder').addEventListener('click', createNewFolder);
  document.getElementById('btn-refresh').addEventListener('click', refreshExplorer);
  document.getElementById('btn-open-folder').addEventListener('click', openFolderDialog);
  document.getElementById('btn-welcome-open').addEventListener('click', openFolderDialog);
  document.getElementById('btn-search').addEventListener('click', performSearch);
  document.getElementById('btn-clear-chat').addEventListener('click', clearChat);
  document.getElementById('btn-send-chat').addEventListener('click', sendChat);
  document.getElementById('btn-toggle-agent').addEventListener('click', toggleAgentMode);
  document.getElementById('btn-clear-terminal')?.addEventListener('click', clearTerminal);
  document.getElementById('btn-close-terminal')?.addEventListener('click', toggleTerminal);
  document.getElementById('btn-new-terminal')?.addEventListener('click', () => {
    if (!terminalReady) spawnTerminalProcess();
  });
  
  // Autosave toggle
  document.getElementById('status-autosave')?.addEventListener('click', () => {
    autosaveEnabled = !autosaveEnabled;
    document.getElementById('status-autosave').classList.toggle('active', autosaveEnabled);
    showToast(autosaveEnabled ? 'Autosave ativado' : 'Autosave desativado');
  });
  
  // Context menu
  document.querySelectorAll('#context-menu .menu-item').forEach(item => {
    item.addEventListener('click', () => contextAction(item.dataset.action));
  });
  document.addEventListener('click', hideContextMenu);
  
  // Search
  document.getElementById('search-input').addEventListener('keyup', (e) => {
    if (e.key === 'Enter') performSearch();
  });
  
  // Chat
  document.getElementById('chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChat();
    }
  });
  
  // Terminal - xterm cuida do input agora
  
  // Dialog
  document.getElementById('dialog-confirm').addEventListener('click', dialogConfirm);
  document.getElementById('dialog-cancel').addEventListener('click', dialogCancel);
  document.getElementById('dialog-input').addEventListener('keyup', (e) => {
    if (e.key === 'Enter') dialogConfirm();
    if (e.key === 'Escape') dialogCancel();
  });
  
  // Sidebar resize
  const sidebarResize = document.getElementById('sidebar-resize');
  let isResizing = false;
  
  sidebarResize.addEventListener('mousedown', () => {
    isResizing = true;
    document.body.style.cursor = 'ew-resize';
  });
  
  document.addEventListener('mousemove', (e) => {
    if (!isResizing) return;
    const width = e.clientX - 48;
    if (width >= 150 && width <= 500) {
      document.body.style.setProperty('--sidebar-width', `${width}px`);
    }
  });
  
  document.addEventListener('mouseup', () => {
    isResizing = false;
    document.body.style.cursor = '';
  });
  
  // Chat resize
  const chatResize = document.getElementById('chat-resize');
  let isChatResizing = false;
  
  chatResize.addEventListener('mousedown', () => {
    isChatResizing = true;
    document.body.style.cursor = 'ew-resize';
  });
  
  document.addEventListener('mousemove', (e) => {
    if (!isChatResizing) return;
    const width = window.innerWidth - e.clientX;
    if (width >= 250 && width <= 600) {
      document.body.style.setProperty('--chat-width', `${width}px`);
    }
  });
  
  document.addEventListener('mouseup', () => {
    isChatResizing = false;
    document.body.style.cursor = '';
  });
  
  // Terminal resize
  const terminalResize = document.getElementById('terminal-resize');
  let isTerminalResizing = false;
  
  terminalResize.addEventListener('mousedown', () => {
    isTerminalResizing = true;
    document.body.style.cursor = 'ns-resize';
  });
  
  document.addEventListener('mousemove', (e) => {
    if (!isTerminalResizing) return;
    const main = document.getElementById('main');
    const height = main.getBoundingClientRect().bottom - e.clientY;
    if (height >= 100 && height <= 500) {
      document.body.style.setProperty('--terminal-height', `${height}px`);
    }
  });
  
  document.addEventListener('mouseup', () => {
    isTerminalResizing = false;
    document.body.style.cursor = '';
  });
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 's') {
      e.preventDefault();
      saveFile();
    }
    
    if (e.ctrlKey && e.key === '`') {
      e.preventDefault();
      toggleTerminal();
    }
    
    if (e.ctrlKey && e.shiftKey && e.key === 'E') {
      e.preventDefault();
      document.querySelector('.activity-item[data-panel="explorer"]').click();
    }
    
        if (e.ctrlKey && e.shiftKey && e.key === 'F') {
      e.preventDefault();
      document.querySelector('.activity-item[data-panel="search"]').click();
      document.getElementById('search-input').focus();
    }
    
    if (e.ctrlKey && e.shiftKey && e.key === 'G') {
      e.preventDefault();
      document.querySelector('.activity-item[data-panel="git"]').click();
    }
    
    if (e.ctrlKey && e.shiftKey && e.key === 'A') {
      e.preventDefault();
      document.getElementById('chat-input').focus();
    }
    
    if (e.ctrlKey && e.key === 'w') {
      e.preventDefault();
      if (activeFile) closeTab(activeFile);
    }
    
    if (e.key === 'Escape') {
      if (!document.getElementById('dialog-overlay').classList.contains('hidden')) {
        dialogCancel();
      }
      hideContextMenu();
      hideAutocomplete();
    }
  });
}

// ============================================
// Helpers
// ============================================
function getFileIcon(name, type) {
  if (type === 'directory') {
    return { class: 'fas fa-folder folder-icon', color: '#dcb67a' };
  }
  
  const ext = name.split('.').pop().toLowerCase();
  const icons = {
    js: { class: 'fab fa-js-square', color: '#f1e05a' },
    jsx: { class: 'fab fa-react', color: '#61dafb' },
    ts: { class: 'fas fa-code', color: '#3178c6' },
    tsx: { class: 'fab fa-react', color: '#61dafb' },
    json: { class: 'fas fa-brackets-curly', color: '#f1e05a' },
    html: { class: 'fab fa-html5', color: '#e34c26' },
    css: { class: 'fab fa-css3-alt', color: '#563d7c' },
    scss: { class: 'fab fa-sass', color: '#c6538c' },
    md: { class: 'fab fa-markdown', color: '#083fa1' },
    py: { class: 'fab fa-python', color: '#3572A5' },
    rs: { class: 'fas fa-cog', color: '#dea584' },
    go: { class: 'fas fa-code', color: '#00add8' },
    java: { class: 'fab fa-java', color: '#b07219' },
    php: { class: 'fab fa-php', color: '#4F5D95' },
    vue: { class: 'fab fa-vuejs', color: '#4fc08d' },
    gitignore: { class: 'fab fa-git-alt', color: '#f14e32' },
    env: { class: 'fas fa-key', color: '#ecd53f' },
    yml: { class: 'fas fa-file-code', color: '#cb171e' },
    yaml: { class: 'fas fa-file-code', color: '#cb171e' },
    toml: { class: 'fas fa-file-code', color: '#9c4121' },
    sql: { class: 'fas fa-database', color: '#e38c00' },
    sh: { class: 'fas fa-terminal', color: '#89e051' },
  };
  
  return icons[ext] || { class: 'fas fa-file', color: '#858585' };
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Live Server agora usa toggleLiveServer() definido acima

// ============================================
// GIT INTEGRATION - Funções Completas
// ============================================

async function initGit() {
  await checkGitRepo();
  if (isGitRepo) {
    await refreshGitStatus();
    await loadGitBranches();
    await loadGitLog();
  }
}

async function checkGitRepo() {
  try {
    const result = await invoke('execute_command', {
      command: 'git rev-parse --is-inside-work-tree 2>$null',
      cwd: currentWorkspace
    });
    isGitRepo = result.stdout.trim() === 'true';
    
    const gitPanel = document.getElementById('git-panel');
    if (gitPanel) {
      gitPanel.classList.toggle('no-repo', !isGitRepo);
    }
    
    updateGitStatusBar();
  } catch (err) {
    isGitRepo = false;
  }
}

async function refreshGitStatus() {
  if (!isGitRepo) return;
  
  try {
    // Get current branch
    const branchResult = await invoke('execute_command', {
      command: 'git branch --show-current',
      cwd: currentWorkspace
    });
    gitBranch = branchResult.stdout.trim() || 'HEAD';
    
    // Get status
    const statusResult = await invoke('execute_command', {
      command: 'git status --porcelain',
      cwd: currentWorkspace
    });
    
    gitChanges = statusResult.stdout.trim().split('\n')
      .filter(line => line.trim())
      .map(line => {
        const status = line.substring(0, 2);
        const file = line.substring(3);
        return {
          status: status.trim(),
          file: file,
          staged: status[0] !== ' ' && status[0] !== '?',
          type: getGitStatusType(status)
        };
      });
    
    updateGitStatusBar();
    renderGitChanges();
    
  } catch (err) {
    console.error('Git status error:', err);
  }
}

function getGitStatusType(status) {
  const s = status.trim();
  if (s.includes('M')) return 'modified';
  if (s.includes('A')) return 'added';
  if (s.includes('D')) return 'deleted';
  if (s.includes('R')) return 'renamed';
  if (s.includes('?')) return 'untracked';
  if (s.includes('U')) return 'unmerged';
  return 'unknown';
}

async function loadGitBranches() {
  if (!isGitRepo) return;
  
  try {
    const result = await invoke('execute_command', {
      command: 'git branch -a --format="%(refname:short)"',
      cwd: currentWorkspace
    });
    
    gitBranches = result.stdout.trim().split('\n')
      .filter(b => b.trim())
      .map(b => b.trim());
    
    renderGitBranches();
    
  } catch (err) {
    console.error('Git branches error:', err);
  }
}

async function loadGitLog() {
  if (!isGitRepo) return;
  
  try {
    const result = await invoke('execute_command', {
      command: 'git log --oneline --graph --decorate -20',
      cwd: currentWorkspace
    });
    
    gitCommits = result.stdout.trim().split('\n')
      .filter(line => line.trim())
      .map(line => {
        const match = line.match(/^([*|\\/ ]+)?\s*([a-f0-9]+)\s+(.*)$/);
        if (match) {
          return {
            graph: match[1] || '',
            hash: match[2],
            message: match[3]
          };
        }
        return { graph: '', hash: '', message: line };
      });
    
    renderGitLog();
    
  } catch (err) {
    console.error('Git log error:', err);
  }
}

function updateGitStatusBar() {
  const branchEl = document.getElementById('status-branch');
  if (branchEl) {
    if (isGitRepo) {
      branchEl.innerHTML = `<i class="fas fa-code-branch"></i> ${gitBranch}`;
      branchEl.title = `Branch: ${gitBranch} - Clique para trocar`;
      branchEl.style.cursor = 'pointer';
    } else {
      branchEl.innerHTML = `<i class="fas fa-code-branch"></i> sem repo`;
      branchEl.title = 'Não é um repositório Git';
    }
  }
}

function renderGitChanges() {
  const container = document.getElementById('git-changes');
  if (!container) return;
  
  if (gitChanges.length === 0) {
    container.innerHTML = '<div class="git-empty">Nenhuma alteração</div>';
    return;
  }
  
  container.innerHTML = gitChanges.map(change => `
    <div class="git-change ${change.type}" data-file="${escapeHtml(change.file)}">
      <span class="git-status-icon">${getGitStatusIcon(change.type)}</span>
      <span class="git-file-name">${escapeHtml(change.file.split('/').pop())}</span>
      <span class="git-file-path">${escapeHtml(change.file)}</span>
      <div class="git-change-actions">
        <button class="git-btn" onclick="gitStageFile('${escapeHtml(change.file)}')" title="Stage">
          <i class="fas fa-plus"></i>
        </button>
        <button class="git-btn" onclick="gitDiscardFile('${escapeHtml(change.file)}')" title="Descartar">
          <i class="fas fa-undo"></i>
        </button>
      </div>
    </div>
  `).join('');
  
  // Update changes count
  const countEl = document.getElementById('git-changes-count');
  if (countEl) {
    countEl.textContent = gitChanges.length;
  }
}

function getGitStatusIcon(type) {
  const icons = {
    modified: '<span style="color:#e2c08d">M</span>',
    added: '<span style="color:#73c991">A</span>',
    deleted: '<span style="color:#f14c4c">D</span>',
    renamed: '<span style="color:#73c991">R</span>',
    untracked: '<span style="color:#73c991">U</span>',
    unmerged: '<span style="color:#f14c4c">!</span>'
  };
  return icons[type] || '<span>?</span>';
}

function renderGitBranches() {
  const container = document.getElementById('git-branches');
  if (!container) return;
  
  container.innerHTML = gitBranches.map(branch => `
    <div class="git-branch ${branch === gitBranch ? 'current' : ''}" onclick="gitCheckout('${escapeHtml(branch)}')">
      <i class="fas ${branch === gitBranch ? 'fa-check' : 'fa-code-branch'}"></i>
      <span>${escapeHtml(branch)}</span>
    </div>
  `).join('');
}

function renderGitLog() {
  const container = document.getElementById('git-log');
  if (!container) return;
  
  container.innerHTML = gitCommits.map(commit => `
    <div class="git-commit" onclick="gitShowCommit('${escapeHtml(commit.hash)}')">
      <span class="git-graph">${escapeHtml(commit.graph)}</span>
      <span class="git-hash">${escapeHtml(commit.hash)}</span>
      <span class="git-message">${escapeHtml(commit.message)}</span>
    </div>
  `).join('');
}

async function gitStageFile(file) {
  try {
    await invoke('execute_command', {
      command: `git add "${file}"`,
      cwd: currentWorkspace
    });
    await refreshGitStatus();
    showToast(`Staged: ${file}`);
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitStageAll() {
  try {
    await invoke('execute_command', {
      command: 'git add -A',
      cwd: currentWorkspace
    });
    await refreshGitStatus();
    showToast('Todos os arquivos staged');
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitDiscardFile(file) {
  if (!confirm(`Descartar alterações em ${file}?`)) return;
  
  try {
    await invoke('execute_command', {
      command: `git checkout -- "${file}"`,
      cwd: currentWorkspace
    });
    await refreshGitStatus();
    showToast(`Descartado: ${file}`);
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitCommit() {
  const input = document.getElementById('git-commit-input');
  const message = input?.value?.trim();
  
  if (!message) {
    showToast('Digite uma mensagem de commit');
    return;
  }
  
  try {
    await invoke('execute_command', {
      command: `git commit -m "${message.replace(/"/g, '\\"')}"`,
      cwd: currentWorkspace
    });
    
    input.value = '';
    await refreshGitStatus();
    await loadGitLog();
    showToast('✔ Commit realizado!');
    
  } catch (err) {
    showToast(`Erro no commit: ${err}`);
  }
}

async function gitPush() {
  showToast('Enviando para remoto...');
  appendTerminalOutput('git push', 'command');
  
  try {
    const result = await invoke('execute_command', {
      command: 'git push',
      cwd: currentWorkspace
    });
    
    if (result.stderr) {
      appendTerminalOutput(result.stderr, result.exit_code === 0 ? 'stdout' : 'stderr');
    }
    if (result.stdout) {
      appendTerminalOutput(result.stdout, 'stdout');
    }
    
    showToast(result.exit_code === 0 ? '✔ Push realizado!' : 'Erro no push');
    
  } catch (err) {
    appendTerminalOutput(`Erro: ${err}`, 'stderr');
    showToast(`Erro: ${err}`);
  }
}

async function gitPull() {
  showToast('Baixando do remoto...');
  appendTerminalOutput('git pull', 'command');
  
  try {
    const result = await invoke('execute_command', {
      command: 'git pull',
      cwd: currentWorkspace
    });
    
    if (result.stdout) appendTerminalOutput(result.stdout, 'stdout');
    if (result.stderr) appendTerminalOutput(result.stderr, 'stderr');
    
    await refreshGitStatus();
    await loadGitLog();
    await refreshExplorer();
    
    showToast('✔ Pull realizado!');
    
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitCheckout(branch) {
  if (branch === gitBranch) return;
  
  // Verifica se há alterações não commitadas
  if (gitChanges.length > 0) {
    if (!confirm('Existem alterações não commitadas. Deseja trocar de branch mesmo assim?')) {
      return;
    }
  }
  
  showToast(`Trocando para ${branch}...`);
  
  try {
    const result = await invoke('execute_command', {
      command: `git checkout "${branch}"`,
      cwd: currentWorkspace
    });
    
    if (result.exit_code === 0) {
      await refreshGitStatus();
      await loadGitLog();
      await refreshExplorer();
      showToast(`✔ Agora em: ${branch}`);
    } else {
      showToast(`Erro: ${result.stderr}`);
    }
    
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitCreateBranch() {
  showDialog('Nova Branch', 'Nome da branch:', '', async (name) => {
    if (!name) return;
    
    try {
      await invoke('execute_command', {
        command: `git checkout -b "${name}"`,
        cwd: currentWorkspace
      });
      
      await loadGitBranches();
      await refreshGitStatus();
      showToast(`✔ Branch criada: ${name}`);
      
    } catch (err) {
      showToast(`Erro: ${err}`);
    }
  });
}

async function gitShowCommit(hash) {
  if (!hash) return;
  
  try {
    const result = await invoke('execute_command', {
      command: `git show ${hash} --stat`,
      cwd: currentWorkspace
    });
    
    // Abre terminal e mostra o resultado
    if (!document.getElementById('terminal-container').classList.contains('active')) {
      toggleTerminal();
    }
    
    appendTerminalOutput(`git show ${hash}`, 'command');
    result.stdout.split('\n').forEach(line => {
      appendTerminalOutput(line, 'stdout');
    });
    
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

// Expor funções globalmente para onclick
window.gitStageFile = gitStageFile;
window.gitDiscardFile = gitDiscardFile;
window.gitCheckout = gitCheckout;
window.gitShowCommit = gitShowCommit;
window.gitStageAll = gitStageAll;
window.gitCommit = gitCommit;
window.gitPush = gitPush;
window.gitPull = gitPull;
window.gitCreateBranch = gitCreateBranch;

// Branch selector popup
function showBranchSelector() {
  if (!isGitRepo) {
    showToast('Não é um repositório Git');
    return;
  }
  
  // Remove popup existente
  const existing = document.getElementById('branch-selector');
  if (existing) {
    existing.remove();
    return;
  }
  
  const popup = document.createElement('div');
  popup.id = 'branch-selector';
  popup.className = 'branch-selector-popup';
  popup.innerHTML = `
    <div class="branch-selector-header">
      <span>Selecionar Branch</span>
      <button onclick="document.getElementById('branch-selector').remove()">
        <i class="fas fa-times"></i>
      </button>
    </div>
    <div class="branch-selector-search">
      <input type="text" placeholder="Buscar branch..." id="branch-search-input">
    </div>
    <div class="branch-selector-list">
      ${gitBranches.map(b => `
        <div class="branch-option ${b === gitBranch ? 'current' : ''}" onclick="gitCheckout('${escapeHtml(b)}'); document.getElementById('branch-selector').remove();">
          <i class="fas ${b === gitBranch ? 'fa-check' : 'fa-code-branch'}"></i>
          <span>${escapeHtml(b)}</span>
        </div>
      `).join('')}
    </div>
    <div class="branch-selector-footer">
      <button onclick="gitCreateBranch(); document.getElementById('branch-selector').remove();">
        <i class="fas fa-plus"></i> Nova Branch
      </button>
    </div>
  `;
  
  document.body.appendChild(popup);
  
  // Posicionar perto do status-branch
  const branchEl = document.getElementById('status-branch');
  if (branchEl) {
    const rect = branchEl.getBoundingClientRect();
    popup.style.left = `${rect.left}px`;
    popup.style.bottom = `${window.innerHeight - rect.top + 5}px`;
  }
  
  // Filtro de busca
  document.getElementById('branch-search-input')?.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase();
    document.querySelectorAll('.branch-option').forEach(opt => {
      const name = opt.textContent.toLowerCase();
      opt.style.display = name.includes(query) ? '' : 'none';
    });
  });
  
  // Fechar ao clicar fora
  setTimeout(() => {
    document.addEventListener('click', function closeBranchSelector(e) {
      if (!popup.contains(e.target) && e.target.id !== 'status-branch') {
        popup.remove();
        document.removeEventListener('click', closeBranchSelector);
      }
    });
  }, 100);
}

// Terminal agora usa xterm.js com PTY real
