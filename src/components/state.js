// ============================================
// VSCodia - Estado Global da Aplicação
// ============================================

export const state = {
  // Workspace
  currentWorkspace: '',
  openFiles: new Map(),
  activeFile: null,
  expandedFolders: new Set(),
  
  // Editor
  editor: null,
  
  // Chat
  chatSessionId: `chat_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
  agentMode: true,
  
  // Terminal
  terminalHistory: [],
  terminalOutput: [],
  commandHistory: [],
  historyIndex: -1,
  xterm: null,
  xtermFitAddon: null,
  terminalReady: false,
  currentTerminalLine: '',
  
  // UI
  contextMenuTarget: null,
  dialogCallback: null,
  sidebarCollapsed: false,
  
  // Autosave
  autosaveEnabled: true,
  autosaveTimer: null,
  AUTOSAVE_DELAY: 1500,
  
  // Live Server
  liveServerActive: false,
  liveServerPort: 5500,
  
  // Git
  gitBranch: '',
  gitChanges: [],
  gitCommits: [],
  gitBranches: [],
  isGitRepo: false,
};

// Comandos comuns para autocomplete
export const commonCommands = [
  { cmd: 'cd', desc: 'Mudar diretório', icon: 'fa-folder' },
  { cmd: 'ls', desc: 'Listar arquivos', icon: 'fa-list' },
  { cmd: 'dir', desc: 'Listar arquivos', icon: 'fa-list' },
  { cmd: 'npm install', desc: 'Instalar dependências', icon: 'fa-npm fab' },
  { cmd: 'npm run dev', desc: 'Executar dev server', icon: 'fa-npm fab' },
  { cmd: 'npm run build', desc: 'Build do projeto', icon: 'fa-npm fab' },
  { cmd: 'git status', desc: 'Status do repositório', icon: 'fa-git-alt fab' },
  { cmd: 'git add .', desc: 'Adicionar todos arquivos', icon: 'fa-git-alt fab' },
  { cmd: 'git commit -m "', desc: 'Commit das mudanças', icon: 'fa-git-alt fab' },
  { cmd: 'git push', desc: 'Enviar para remoto', icon: 'fa-git-alt fab' },
  { cmd: 'git pull', desc: 'Baixar do remoto', icon: 'fa-git-alt fab' },
  { cmd: 'clear', desc: 'Limpar terminal', icon: 'fa-eraser' },
  { cmd: 'cls', desc: 'Limpar terminal', icon: 'fa-eraser' },
];
