// ============================================
// VSCodia - Terminal Component (xterm.js + fallback)
// ============================================

import { state } from './state.js';
import { showToast } from './utils.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

let listenersSetup = false;

export async function initTerminal() {
  const container = document.getElementById('xterm-container');
  if (!container) return;
  
  // Limpa terminal anterior se existir
  if (state.xterm) {
    state.xterm.dispose();
    state.xterm = null;
  }
  
  // Verifica se xterm está disponível
  if (typeof Terminal === 'undefined') {
    console.error('xterm.js não carregado, usando fallback');
    initFallbackTerminal(container);
    return;
  }
  
  // Criar instância do xterm
  state.xterm = new Terminal({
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
    convertEol: true,
  });
  
  // Addon para ajustar tamanho
  if (typeof FitAddon !== 'undefined') {
    state.xtermFitAddon = new FitAddon.FitAddon();
    state.xterm.loadAddon(state.xtermFitAddon);
  }
  
  // Addon para links
  if (typeof WebLinksAddon !== 'undefined') {
    const webLinksAddon = new WebLinksAddon.WebLinksAddon();
    state.xterm.loadAddon(webLinksAddon);
  }
  
  // Abrir no container
  state.xterm.open(container);
  
  if (state.xtermFitAddon) {
    setTimeout(() => state.xtermFitAddon.fit(), 100);
  }
  
  // Setup listeners apenas uma vez
  if (!listenersSetup) {
    await setupTerminalListeners();
    listenersSetup = true;
  }
  
  // Enviar input para o PTY
  state.xterm.onData(async (data) => {
    if (state.terminalReady) {
      try {
        await invoke('write_terminal', { data });
        trackTerminalInput(data);
      } catch (err) {
        console.error('Terminal write error:', err);
      }
    }
  });
  
  // Iniciar processo PTY
  await spawnTerminalProcess();
}

function initFallbackTerminal(container) {
  container.innerHTML = `
    <div id="terminal-fallback" style="height:100%;display:flex;flex-direction:column;background:#0d1117;padding:8px;">
      <div id="terminal-output-fallback" style="flex:1;overflow-y:auto;font-family:monospace;font-size:14px;color:#c9d1d9;"></div>
      <div style="display:flex;align-items:center;gap:8px;padding-top:8px;border-top:1px solid #30363d;">
        <span style="color:#3fb950;">PS&gt;</span>
        <input type="text" id="terminal-input-fallback" 
               style="flex:1;background:transparent;border:none;color:#c9d1d9;font-family:monospace;font-size:14px;outline:none;"
               placeholder="Digite um comando...">
      </div>
    </div>
  `;
  
  const input = document.getElementById('terminal-input-fallback');
  const output = document.getElementById('terminal-output-fallback');
  
  input?.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      const cmd = input.value.trim();
      if (!cmd) return;
      
      appendFallbackOutput(`PS> ${cmd}`, '#3fb950');
      input.value = '';
      
      try {
        const result = await invoke('execute_command', { 
          command: cmd, 
          cwd: state.currentWorkspace 
        });
        
        if (result.stdout) appendFallbackOutput(result.stdout, '#c9d1d9');
        if (result.stderr) appendFallbackOutput(result.stderr, '#ff7b72');
        
        state.terminalHistory.push({ command: cmd, timestamp: Date.now() });
        state.terminalOutput.push({ text: result.stdout || result.stderr, type: 'stdout', timestamp: Date.now() });
      } catch (err) {
        appendFallbackOutput(`Erro: ${err}`, '#ff7b72');
      }
    }
  });
  
  state.terminalReady = true;
}

function appendFallbackOutput(text, color = '#c9d1d9') {
  const output = document.getElementById('terminal-output-fallback');
  if (!output) return;
  
  const line = document.createElement('div');
  line.style.color = color;
  line.style.whiteSpace = 'pre-wrap';
  line.style.wordBreak = 'break-all';
  line.textContent = text;
  output.appendChild(line);
  output.scrollTop = output.scrollHeight;
}

async function setupTerminalListeners() {
  // Escutar output do PTY
  await listen('terminal-output', (event) => {
    if (state.xterm) {
      state.xterm.write(event.payload);
      state.terminalOutput.push({ 
        text: event.payload, 
        type: 'stdout', 
        timestamp: Date.now() 
      });
      if (state.terminalOutput.length > 100) state.terminalOutput.shift();
    }
  });
  
  // Escutar exit do terminal
  await listen('terminal-exit', () => {
    if (state.xterm) {
      state.xterm.write('\r\n\x1b[33m[Processo encerrado - Pressione Enter para reiniciar]\x1b[0m\r\n');
    }
    state.terminalReady = false;
  });
}

function trackTerminalInput(data) {
  if (data === '\r' || data === '\n') {
    if (state.currentTerminalLine.trim()) {
      state.terminalHistory.push({ 
        command: state.currentTerminalLine, 
        timestamp: Date.now() 
      });
    }
    state.currentTerminalLine = '';
  } else if (data === '\x7f' || data === '\b') {
    state.currentTerminalLine = state.currentTerminalLine.slice(0, -1);
  } else if (data.length === 1 && data.charCodeAt(0) >= 32) {
    state.currentTerminalLine += data;
  }
}

export async function spawnTerminalProcess() {
  try {
    await invoke('spawn_terminal');
    state.terminalReady = true;
    state.xterm?.focus();
    console.log('Terminal PTY iniciado com sucesso');
  } catch (err) {
    console.error('Erro ao iniciar PTY:', err);
    state.xterm?.write(`\x1b[31mErro ao iniciar terminal: ${err}\x1b[0m\r\n`);
    state.xterm?.write(`\x1b[33mUsando modo fallback...\x1b[0m\r\n`);
    
    // Se PTY falhar, usa modo simples
    state.terminalReady = true;
    state.xterm?.onData(async (data) => {
      if (data === '\r') {
        const cmd = state.currentTerminalLine.trim();
        if (cmd) {
          await executeCommandSimple(cmd);
        }
        state.currentTerminalLine = '';
        state.xterm?.write('\r\nPS> ');
      }
    });
    state.xterm?.write('PS> ');
  }
}

async function executeCommandSimple(command) {
  if (command === 'clear' || command === 'cls') {
    state.xterm?.clear();
    return;
  }
  
  try {
    const result = await invoke('execute_command', { 
      command, 
      cwd: state.currentWorkspace 
    });
    
    if (result.stdout) {
      state.xterm?.write('\r\n' + result.stdout.replace(/\n/g, '\r\n'));
    }
    if (result.stderr) {
      state.xterm?.write('\r\n\x1b[31m' + result.stderr.replace(/\n/g, '\r\n') + '\x1b[0m');
    }
    
    state.terminalOutput.push({ 
      text: result.stdout || result.stderr, 
      type: 'stdout', 
      timestamp: Date.now() 
    });
  } catch (err) {
    state.xterm?.write(`\r\n\x1b[31mErro: ${err}\x1b[0m`);
  }
}

export function toggleTerminal() {
  const container = document.getElementById('terminal-container');
  if (!container) return;
  
  container.classList.toggle('active');
  
  if (container.classList.contains('active')) {
    if (!state.xterm) {
      initTerminal();
    } else {
      setTimeout(() => {
        state.xtermFitAddon?.fit();
        state.xterm?.focus();
      }, 100);
    }
  }
}

export function clearTerminal() {
  if (state.xterm) {
    state.xterm.clear();
  }
  const fallbackOutput = document.getElementById('terminal-output-fallback');
  if (fallbackOutput) {
    fallbackOutput.innerHTML = '';
  }
  state.terminalOutput = [];
}

export async function executeTerminalCommand(command, fromAgent = false) {
  if (!state.terminalReady) {
    return executeCommandFallback(command, fromAgent);
  }
  
  if (state.xterm) {
    // Escreve o comando no terminal
    if (fromAgent) {
      state.xterm.write(`\x1b[33m⚡ ${command}\x1b[0m\r\n`);
    }
    
    try {
      await invoke('write_terminal', { data: command + '\r' });
    } catch (err) {
      // Se PTY não funcionar, usa fallback
      return executeCommandFallback(command, fromAgent);
    }
  }
  
  state.terminalHistory.push({ command, timestamp: Date.now() });
  await new Promise(resolve => setTimeout(resolve, 500));
}

async function executeCommandFallback(command, fromAgent = false) {
  try {
    const result = await invoke('execute_command', { 
      command, 
      cwd: state.currentWorkspace 
    });
    
    if (state.xterm) {
      if (fromAgent) {
        state.xterm.write(`\x1b[33m⚡ ${command}\x1b[0m\r\n`);
      }
      if (result.stdout) {
        state.xterm.write(result.stdout.replace(/\n/g, '\r\n'));
      }
      if (result.stderr) {
        state.xterm.write(`\x1b[31m${result.stderr.replace(/\n/g, '\r\n')}\x1b[0m`);
      }
    }
    
    state.terminalOutput.push({ 
      text: result.stdout || result.stderr, 
      type: 'stdout', 
      timestamp: Date.now() 
    });
    state.terminalHistory.push({ command, timestamp: Date.now() });
    
    return result.exit_code;
  } catch (err) {
    if (state.xterm) {
      state.xterm.write(`\x1b[31mErro: ${err}\x1b[0m\r\n`);
    }
    return -1;
  }
}

export function appendTerminalOutput(text, type = 'stdout') {
  if (state.xterm) {
    const colors = {
      'command': '\x1b[32m',
      'ai-command': '\x1b[33m',
      'stdout': '\x1b[0m',
      'stderr': '\x1b[31m',
      'info': '\x1b[36m',
    };
    const color = colors[type] || '\x1b[0m';
    state.xterm.write(`${color}${text}\x1b[0m\r\n`);
  }
  
  state.terminalOutput.push({ text, type, timestamp: Date.now() });
  if (state.terminalOutput.length > 100) state.terminalOutput.shift();
}

export function setupTerminalResize() {
  const terminalContainer = document.getElementById('terminal-container');
  if (!terminalContainer) return;
  
  const resizeObserver = new ResizeObserver(() => {
    if (state.xtermFitAddon && state.xterm) {
      state.xtermFitAddon.fit();
    }
  });
  resizeObserver.observe(terminalContainer);
}

// Função para criar nova aba de terminal (kill e restart)
export async function newTerminal() {
  if (state.xterm) {
    state.xterm.clear();
  }
  state.terminalReady = false;
  await spawnTerminalProcess();
}

// Função para fechar terminal
export function closeTerminal() {
  const container = document.getElementById('terminal-container');
  if (container) {
    container.classList.remove('active');
  }
}
