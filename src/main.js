// ============================================
// VSCodia - Main Entry Point (Componentizado)
// ============================================

import { state } from './components/state.js';
import { showToast, getFileIcon } from './components/utils.js';
import { 
  initTerminal, 
  toggleTerminal, 
  clearTerminal, 
  newTerminal,
  closeTerminal,
  setupTerminalResize,
  executeTerminalCommand,
  appendTerminalOutput 
} from './components/terminal.js';
import { 
  sendChat, 
  clearChat, 
  toggleAgentMode, 
  updateContextIndicator,
  initChat 
} from './components/chat.js';
import { 
  loadWorkspace, 
  refreshExplorer, 
  openFile, 
  saveFile, 
  closeTab,
  openFolderDialog,
  hideContextMenu,
  contextAction,
  updateTabState
} from './components/explorer.js';

const { invoke } = window.__TAURI__.core;

// ============================================
// Inicialização
// ============================================
document.addEventListener('DOMContentLoaded', async () => {
  // Inicializa Monaco Editor
  require.config({ 
    paths: { vs: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.45.0/min/vs' }
  });
  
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
    
    state.editor = monaco.editor.create(document.getElementById('monaco-editor'), {
      theme: 'vscodia-dark',
      fontSize: 14,
      fontFamily: "'Consolas', 'Courier New', monospace",
      minimap: { enabled: true },
      automaticLayout: true,
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      lineNumbers: 'on',
      tabSize: 2,
      insertSpaces: true
    });
    
    state.editor.onDidChangeCursorPosition((e) => {
      const statusLine = document.getElementById('status-line');
      if (statusLine) {
        statusLine.textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
      }
    });
    
    state.editor.onDidChangeModelContent(() => {
      if (state.activeFile && state.openFiles.has(state.activeFile)) {
        const file = state.openFiles.get(state.activeFile);
        const currentContent = state.editor.getValue();
        file.modified = currentContent !== file.originalContent;
        file.content = currentContent;
        updateTabState(state.activeFile);
        
        // Autosave
        if (state.autosaveEnabled && file.modified) {
          clearTimeout(state.autosaveTimer);
          state.autosaveTimer = setTimeout(() => {
            saveFile(true);
          }, state.AUTOSAVE_DELAY);
        }
      }
    });
    
    // Carrega workspace
    await loadWorkspace();
    
    // Inicializa Git
    await initGit();
  });
  
  // Setup
  setupEventListeners();
  setupKeyboardShortcuts();
  setupTerminalResize();
  
  // Mensagem inicial do chat
  initChat();
});

// ============================================
// Toggle Sidebar
// ============================================
function toggleSidebar() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  const sidebar = document.getElementById('sidebar');
  sidebar?.classList.toggle('collapsed', state.sidebarCollapsed);
  document.body.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
}

// ============================================
// Live Server
// ============================================
async function toggleLiveServer() {
  const serverBtn = document.getElementById('status-server');
  const activityIcon = document.getElementById('activity-live-server');
  
  if (state.liveServerActive) {
    try {
      await invoke('stop_live_server');
      state.liveServerActive = false;
      state.liveServerPort = 0;
      
      serverBtn?.classList.remove('active');
      if (serverBtn) serverBtn.innerHTML = '<i class="fas fa-broadcast-tower"></i>';
      activityIcon?.classList.remove('server-active');
      
      showToast('Live Server parado');
    } catch (err) {
      showToast(`Erro: ${err}`);
    }
  } else {
    try {
      const result = await invoke('start_live_server');
      state.liveServerActive = true;
      state.liveServerPort = result.port;
      
      serverBtn?.classList.add('active');
      if (serverBtn) serverBtn.innerHTML = `<i class="fas fa-broadcast-tower"></i> :${result.port}`;
      activityIcon?.classList.add('server-active');
      
      showToast(`🚀 ${result.message}`);
    } catch (err) {
      showToast(`Erro: ${err}`);
    }
  }
}

// ============================================
// Git Integration
// ============================================
let gitBranch = '';
let gitChanges = [];
let gitBranches = [];
let gitCommits = [];
let isGitRepo = false;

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
      cwd: state.currentWorkspace
    });
    isGitRepo = result.stdout.trim() === 'true';
    
    document.getElementById('git-panel')?.classList.toggle('no-repo', !isGitRepo);
    updateGitStatusBar();
  } catch (err) {
    isGitRepo = false;
  }
}

async function refreshGitStatus() {
  if (!isGitRepo) return;
  
  try {
    const branchResult = await invoke('execute_command', {
      command: 'git branch --show-current',
      cwd: state.currentWorkspace
    });
    gitBranch = branchResult.stdout.trim() || 'HEAD';
    
    const statusResult = await invoke('execute_command', {
      command: 'git status --porcelain',
      cwd: state.currentWorkspace
    });
    
    gitChanges = statusResult.stdout.trim().split('\n')
      .filter(line => line.trim())
      .map(line => ({
        status: line.substring(0, 2).trim(),
        file: line.substring(3),
        type: getGitStatusType(line.substring(0, 2))
      }));
    
    updateGitStatusBar();
    renderGitChanges();
  } catch (err) {
    console.error('Git status error:', err);
  }
}

function getGitStatusType(status) {
  if (status.includes('M')) return 'modified';
  if (status.includes('A')) return 'added';
  if (status.includes('D')) return 'deleted';
  if (status.includes('?')) return 'untracked';
  return 'unknown';
}

async function loadGitBranches() {
  if (!isGitRepo) return;
  
  try {
    const result = await invoke('execute_command', {
      command: 'git branch -a --format="%(refname:short)"',
      cwd: state.currentWorkspace
    });
    gitBranches = result.stdout.trim().split('\n').filter(b => b.trim());
    renderGitBranches();
  } catch (err) {
    console.error('Git branches error:', err);
  }
}

async function loadGitLog() {
  if (!isGitRepo) return;
  
  try {
    const result = await invoke('execute_command', {
      command: 'git log --oneline --graph -20',
      cwd: state.currentWorkspace
    });
    gitCommits = result.stdout.trim().split('\n').filter(l => l.trim());
    renderGitLog();
  } catch (err) {
    console.error('Git log error:', err);
  }
}

function updateGitStatusBar() {
  const branchEl = document.getElementById('status-branch');
  if (branchEl) {
    branchEl.innerHTML = `<i class="fas fa-code-branch"></i> ${isGitRepo ? gitBranch : 'sem repo'}`;
  }
}

function renderGitChanges() {
  const container = document.getElementById('git-changes');
  if (!container) return;
  
  if (gitChanges.length === 0) {
    container.innerHTML = '<div class="git-empty">Nenhuma alteração</div>';
    return;
  }
  
  const statusIcons = {
    modified: '<span style="color:#e2c08d">M</span>',
    added: '<span style="color:#73c991">A</span>',
    deleted: '<span style="color:#f14c4c">D</span>',
    untracked: '<span style="color:#73c991">U</span>'
  };
  
  container.innerHTML = gitChanges.map(c => `
    <div class="git-change ${c.type}">
      <span class="git-status-icon">${statusIcons[c.type] || '?'}</span>
      <span class="git-file-name">${c.file.split('/').pop()}</span>
    </div>
  `).join('');
  
  const countEl = document.getElementById('git-changes-count');
  if (countEl) countEl.textContent = gitChanges.length;
}

function renderGitBranches() {
  const container = document.getElementById('git-branches');
  if (!container) return;
  
  container.innerHTML = gitBranches.map(b => `
    <div class="git-branch ${b === gitBranch ? 'current' : ''}" onclick="gitCheckout('${b}')">
      <i class="fas ${b === gitBranch ? 'fa-check' : 'fa-code-branch'}"></i>
      <span>${b}</span>
    </div>
  `).join('');
}

function renderGitLog() {
  const container = document.getElementById('git-log');
  if (!container) return;
  
  container.innerHTML = gitCommits.map(line => `
    <div class="git-commit">${line}</div>
  `).join('');
}

async function gitStageAll() {
  try {
    await invoke('execute_command', { command: 'git add -A', cwd: state.currentWorkspace });
    await refreshGitStatus();
    showToast('Todos os arquivos staged');
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitCommit() {
  const input = document.getElementById('git-commit-input');
  const message = input?.value?.trim();
  if (!message) {
    showToast('Digite uma mensagem');
    return;
  }
  
  try {
    await invoke('execute_command', {
      command: `git commit -m "${message.replace(/"/g, '\\"')}"`,
      cwd: state.currentWorkspace
    });
    if (input) input.value = '';
    await refreshGitStatus();
    await loadGitLog();
    showToast('✔ Commit realizado!');
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitPush() {
  showToast('Enviando...');
  try {
    await invoke('execute_command', { command: 'git push', cwd: state.currentWorkspace });
    showToast('✔ Push realizado!');
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitPull() {
  showToast('Baixando...');
  try {
    await invoke('execute_command', { command: 'git pull', cwd: state.currentWorkspace });
    await refreshGitStatus();
    await loadGitLog();
    showToast('✔ Pull realizado!');
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

async function gitCheckout(branch) {
  if (branch === gitBranch) return;
  try {
    await invoke('execute_command', { command: `git checkout "${branch}"`, cwd: state.currentWorkspace });
    await refreshGitStatus();
    await loadGitLog();
    showToast(`✔ Branch: ${branch}`);
  } catch (err) {
    showToast(`Erro: ${err}`);
  }
}

// Expor funções globais
window.gitCheckout = gitCheckout;
window.gitStageAll = gitStageAll;
window.gitCommit = gitCommit;
window.gitPush = gitPush;
window.gitPull = gitPull;

// ============================================
// File Operations (Create)
// ============================================
async function createNewFile() {
  showDialog('Novo Arquivo', 'Nome do arquivo:', '', async (name) => {
    if (!name) return;
    const filePath = `${state.currentWorkspace}\\${name}`;
    try {
      await invoke('create_file', { path: filePath, content: '' });
      await refreshExplorer();
      await openFile(filePath);
      showToast(`Arquivo criado: ${name}`);
    } catch (err) {
      showToast(`Erro: ${err}`);
    }
  });
}

async function createNewFolder() {
  showDialog('Nova Pasta', 'Nome da pasta:', '', async (name) => {
    if (!name) return;
    const folderPath = `${state.currentWorkspace}\\${name}`;
    try {
      await invoke('create_folder', { path: folderPath });
      await refreshExplorer();
      showToast(`Pasta criada: ${name}`);
    } catch (err) {
      showToast(`Erro: ${err}`);
    }
  });
}

// ============================================
// Custom Events
// ============================================
window.addEventListener('file-switched', () => updateContextIndicator());
window.addEventListener('refresh-explorer', () => refreshExplorer());
window.addEventListener('open-file', (e) => openFile(e.detail));

// ============================================
// Dialog
// ============================================
function showDialog(title, message, defaultValue, callback) {
  const titleEl = document.getElementById('dialog-title');
  const inputEl = document.getElementById('dialog-input');
  const overlay = document.getElementById('dialog-overlay');
  
  if (titleEl) titleEl.textContent = message;
  if (inputEl) inputEl.value = defaultValue || '';
  overlay?.classList.remove('hidden');
  inputEl?.focus();
  inputEl?.select();
  
  state.dialogCallback = callback;
}

function dialogConfirm() {
  const value = document.getElementById('dialog-input')?.value;
  document.getElementById('dialog-overlay')?.classList.add('hidden');
  if (state.dialogCallback) state.dialogCallback(value);
  state.dialogCallback = null;
}

function dialogCancel() {
  document.getElementById('dialog-overlay')?.classList.add('hidden');
  state.dialogCallback = null;
}

// ============================================
// Event Listeners
// ============================================
function setupEventListeners() {
  // Activity bar panels
  document.querySelectorAll('.activity-item[data-panel]').forEach(item => {
    item.addEventListener('click', () => {
      const panelId = item.dataset.panel;
      
      document.querySelectorAll('.activity-item[data-panel]').forEach(i => i.classList.remove('active'));
      document.querySelectorAll('#sidebar .panel').forEach(p => p.classList.remove('active'));
      
      item.classList.add('active');
      document.getElementById(`${panelId}-panel`)?.classList.add('active');
    });
  });
  
  // Activity bar actions
  document.querySelectorAll('.activity-item[data-action]').forEach(item => {
    item.addEventListener('click', () => {
      const action = item.dataset.action;
      if (action === 'live-server') toggleLiveServer();
      if (action === 'toggle-sidebar') toggleSidebar();
    });
  });
  
  // Status bar
  document.getElementById('status-server')?.addEventListener('click', toggleLiveServer);
  
  // Buttons
  document.getElementById('btn-refresh')?.addEventListener('click', refreshExplorer);
  document.getElementById('btn-open-folder')?.addEventListener('click', openFolderDialog);
  document.getElementById('btn-welcome-open')?.addEventListener('click', openFolderDialog);
  document.getElementById('workspace-path')?.addEventListener('click', openFolderDialog);
  document.getElementById('btn-new-file')?.addEventListener('click', createNewFile);
  document.getElementById('btn-new-folder')?.addEventListener('click', createNewFolder);
  
  // Chat
  document.getElementById('btn-clear-chat')?.addEventListener('click', clearChat);
  document.getElementById('btn-send-chat')?.addEventListener('click', sendChat);
  document.getElementById('btn-toggle-agent')?.addEventListener('click', toggleAgentMode);
  
  document.getElementById('chat-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChat();
    }
  });
  
  // Terminal
  document.getElementById('btn-clear-terminal')?.addEventListener('click', clearTerminal);
  document.getElementById('btn-close-terminal')?.addEventListener('click', closeTerminal);
  document.getElementById('btn-new-terminal')?.addEventListener('click', newTerminal);
  
  // Git
  document.getElementById('btn-git-refresh')?.addEventListener('click', refreshGitStatus);
  document.getElementById('btn-git-stage-all')?.addEventListener('click', gitStageAll);
  document.getElementById('btn-git-commit')?.addEventListener('click', gitCommit);
  document.getElementById('btn-git-push')?.addEventListener('click', gitPush);
  document.getElementById('btn-git-pull')?.addEventListener('click', gitPull);
  
  document.getElementById('git-commit-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) gitCommit();
  });
  
  // Context menu
  document.querySelectorAll('#context-menu .menu-item').forEach(item => {
    item.addEventListener('click', () => contextAction(item.dataset.action));
  });
  document.addEventListener('click', hideContextMenu);
  
  // Dialog
  document.getElementById('dialog-confirm')?.addEventListener('click', dialogConfirm);
  document.getElementById('dialog-cancel')?.addEventListener('click', dialogCancel);
  document.getElementById('dialog-input')?.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') dialogConfirm();
    if (e.key === 'Escape') dialogCancel();
  });
  
  // Resize handlers
  setupResizeHandlers();
}

function setupResizeHandlers() {
  let isResizing = null; // 'sidebar', 'chat', 'terminal'
  
  // Sidebar resize
  const sidebarResize = document.getElementById('sidebar-resize');
  sidebarResize?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isResizing = 'sidebar';
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  });
  
  // Chat resize
  const chatResize = document.getElementById('chat-resize');
  chatResize?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isResizing = 'chat';
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  });
  
  // Terminal resize
  const terminalResize = document.getElementById('terminal-resize');
  terminalResize?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isResizing = 'terminal';
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
  });
  
  // Mouse move handler
  document.addEventListener('mousemove', (e) => {
    if (!isResizing) return;
    
    if (isResizing === 'sidebar') {
      const width = e.clientX - 48; // 48 = activity bar width
      if (width >= 150 && width <= 500) {
        document.body.style.setProperty('--sidebar-width', `${width}px`);
      }
    }
    
    if (isResizing === 'chat') {
      const width = window.innerWidth - e.clientX;
      if (width >= 250 && width <= 600) {
        document.body.style.setProperty('--chat-width', `${width}px`);
      }
    }
    
    if (isResizing === 'terminal') {
      const main = document.getElementById('main');
      if (main) {
        const height = main.getBoundingClientRect().bottom - e.clientY;
        if (height >= 100 && height <= 500) {
          document.body.style.setProperty('--terminal-height', `${height}px`);
        }
      }
    }
  });
  
  // Mouse up handler
  document.addEventListener('mouseup', () => {
    if (isResizing) {
      isResizing = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
  });
}

// ============================================
// Keyboard Shortcuts
// ============================================
function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    // Ctrl+S - Salvar
    if (e.ctrlKey && !e.shiftKey && e.key === 's') {
      e.preventDefault();
      saveFile();
    }
    
    // Ctrl+` - Toggle Terminal
    if (e.ctrlKey && e.key === '`') {
      e.preventDefault();
      toggleTerminal();
    }
    
    // Ctrl+Shift+' - Toggle Terminal (alternativo) - usando code para pegar a tecla certa
    if (e.ctrlKey && e.shiftKey && (e.code === 'Quote' || e.key === "'" || e.key === '"')) {
      e.preventDefault();
      toggleTerminal();
    }
    
    // Ctrl+Shift+G - Git panel
    if (e.ctrlKey && e.shiftKey && (e.key === 'G' || e.key === 'g')) {
      e.preventDefault();
      document.querySelector('.activity-item[data-panel="git"]')?.click();
    }
    
    // Ctrl+Shift+E - Explorer
    if (e.ctrlKey && e.shiftKey && (e.key === 'E' || e.key === 'e')) {
      e.preventDefault();
      document.querySelector('.activity-item[data-panel="explorer"]')?.click();
    }
    
    // Ctrl+Shift+F - Search
    if (e.ctrlKey && e.shiftKey && (e.key === 'F' || e.key === 'f')) {
      e.preventDefault();
      document.querySelector('.activity-item[data-panel="search"]')?.click();
      document.getElementById('search-input')?.focus();
    }
    
    // Ctrl+B - Toggle Sidebar
    if (e.ctrlKey && !e.shiftKey && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      toggleSidebar();
    }
    
    // Ctrl+W - Fechar tab
    if (e.ctrlKey && !e.shiftKey && e.key === 'w') {
      e.preventDefault();
      if (state.activeFile) closeTab(state.activeFile);
    }
    
    // Escape
    if (e.key === 'Escape') {
      dialogCancel();
      hideContextMenu();
    }
  });
}
