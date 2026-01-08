// ============================================
// VSCodia - Chat/AI Component
// ============================================

import { state } from './state.js';
import { escapeHtml, showToast, renderMarkdown } from './utils.js';
import { executeTerminalCommand, toggleTerminal, appendTerminalOutput } from './terminal.js';
// Explorer functions serão chamadas via window

const { invoke } = window.__TAURI__.core;

export function updateContextIndicator() {
  const indicator = document.getElementById('context-indicator');
  if (!indicator) return;
  
  if (state.activeFile) {
    const file = state.openFiles.get(state.activeFile);
    indicator.textContent = `📄 Contexto: ${file?.name || 'arquivo'}`;
    indicator.classList.add('active');
  } else {
    indicator.classList.remove('active');
  }
}

export function toggleAgentMode() {
  state.agentMode = !state.agentMode;
  const btn = document.getElementById('btn-toggle-agent');
  const modeIndicator = document.getElementById('agent-mode');
  const statusAgent = document.getElementById('status-agent');
  
  btn?.classList.toggle('active', state.agentMode);
  modeIndicator?.classList.toggle('disabled', !state.agentMode);
  
  if (state.agentMode) {
    if (modeIndicator) modeIndicator.innerHTML = '<i class="fas fa-bolt"></i> Modo Agente: AI executa comandos';
    if (statusAgent) statusAgent.innerHTML = '<i class="fas fa-bolt"></i> Agente';
  } else {
    if (modeIndicator) modeIndicator.innerHTML = '<i class="fas fa-comment"></i> Modo Chat';
    if (statusAgent) statusAgent.innerHTML = '<i class="fas fa-comment"></i> Chat';
  }
}

export async function sendChat() {
  const input = document.getElementById('chat-input');
  const message = input?.value?.trim();
  if (!message) return;
  
  input.value = '';
  
  // Construir contexto
  let context = '';
  
  // Contexto do arquivo
  if (state.activeFile && state.openFiles.has(state.activeFile)) {
    const file = state.openFiles.get(state.activeFile);
    const content = state.editor?.getValue() || '';
    context += `Arquivo aberto: ${state.activeFile}\nLinguagem: ${file.language}\n\n\`\`\`${file.language}\n${content}\n\`\`\`\n\n`;
  }
  
  // Contexto do terminal
  if (state.agentMode) {
    const recentOutput = state.terminalOutput.slice(-20).map(o => o.text).join('\n');
    const recentCommands = state.terminalHistory.slice(-10).map(c => c.command).join('\n');
    
    context += `\n--- TERMINAL ---
Diretório: ${state.currentWorkspace}
Comandos recentes: ${recentCommands || 'nenhum'}
Output recente: ${recentOutput || 'vazio'}
--- FIM TERMINAL ---

IMPORTANTE: Você é um agente AI. Use estas tags:
1. <execute>comando</execute> - executar no terminal
2. <edit>código</edit> - editar arquivo aberto
3. <create path="arquivo">conteúdo</create> - criar arquivo

Seja conciso. Responda em português.
`;
  }
  
  addChatMessage('user', message);
  const loadingId = showLoadingMessage();
  
  try {
    const response = await invoke('send_chat', {
      request: {
        message,
        session_id: state.chatSessionId,
        context
      }
    });
    
    let responseText = response.message;
    
    // Processar tags de edição
    const editMatch = responseText.match(/<edit>([\s\S]*?)<\/edit>/);
    if (editMatch && state.activeFile && state.editor) {
      const newContent = editMatch[1].trim();
      state.editor.setValue(newContent);
      responseText = responseText.replace(/<edit>[\s\S]*?<\/edit>/, '✅ Arquivo atualizado!');
      showToast('Código inserido no editor');
    }
    
    // Processar tags de criação
    const createRegex = /<create path="([^"]+)">([\s\S]*?)<\/create>/g;
    let createMatch;
    while ((createMatch = createRegex.exec(responseText)) !== null) {
      const filePath = createMatch[1];
      const content = createMatch[2].trim();
      const fullPath = `${state.currentWorkspace}\\${filePath}`;
      
      try {
        await invoke('create_file', { path: fullPath, content });
        window.dispatchEvent(new CustomEvent('refresh-explorer'));
        window.dispatchEvent(new CustomEvent('open-file', { detail: fullPath }));
        responseText = responseText.replace(createMatch[0], `✅ Arquivo criado: ${filePath}`);
        showToast(`Arquivo criado: ${filePath}`);
      } catch (err) {
        responseText = responseText.replace(createMatch[0], `❌ Erro ao criar ${filePath}: ${err}`);
      }
    }
    
    // Processar comandos
    const executeRegex = /<execute>([\s\S]*?)<\/execute>/g;
    const commands = [];
    let match;
    while ((match = executeRegex.exec(responseText)) !== null) {
      commands.push(match[1].trim());
    }
    
    // Remover tags de execute do texto
    responseText = responseText.replace(executeRegex, '');
    
    // Atualizar mensagem
    updateChatMessage(loadingId, responseText);
    
    // Executar comandos se modo agente ativo
    if (state.agentMode && commands.length > 0) {
      for (const cmd of commands) {
        appendCommandToChat(loadingId, cmd);
        
        if (!document.getElementById('terminal-container')?.classList.contains('active')) {
          toggleTerminal();
        }
        
        await executeTerminalCommand(cmd, true);
        await new Promise(resolve => setTimeout(resolve, 500));
        
        const recentOutput = state.terminalOutput.slice(-5).map(o => o.text).join('\n');
        appendCommandOutputToChat(loadingId, recentOutput);
      }
    }
    
  } catch (err) {
    updateChatMessage(loadingId, `❌ Erro: ${err}`);
  }
}

function showLoadingMessage() {
  const container = document.getElementById('chat-messages');
  const id = `msg-${Date.now()}`;
  
  const msg = document.createElement('div');
  msg.className = 'chat-message assistant';
  msg.id = id;
  msg.innerHTML = `
    <div class="chat-loading">
      <div class="loading-spinner"></div>
      <span>Pensando...</span>
    </div>
  `;
  
  container?.appendChild(msg);
  if (container) container.scrollTop = container.scrollHeight;
  
  return id;
}

export function addChatMessage(role, content) {
  const container = document.getElementById('chat-messages');
  const id = `msg-${Date.now()}`;
  
  const msg = document.createElement('div');
  msg.className = `chat-message ${role}`;
  msg.id = id;
  msg.innerHTML = renderMarkdown(content);
  
  container?.appendChild(msg);
  if (container) container.scrollTop = container.scrollHeight;
  
  return id;
}

export function updateChatMessage(id, content) {
  const msg = document.getElementById(id);
  if (!msg) return;
  
  const existingCommands = msg.querySelectorAll('.chat-command');
  msg.innerHTML = renderMarkdown(content);
  existingCommands.forEach(cmd => msg.appendChild(cmd));
  
  const container = document.getElementById('chat-messages');
  if (container) container.scrollTop = container.scrollHeight;
}

function appendCommandToChat(msgId, command) {
  const msg = document.getElementById(msgId);
  if (!msg) return;
  
  const cmdDiv = document.createElement('div');
  cmdDiv.className = 'chat-command';
  cmdDiv.innerHTML = `
    <div class="cmd-label">⚡ Executando</div>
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

export async function clearChat() {
  const container = document.getElementById('chat-messages');
  if (container) container.innerHTML = '';
  
  state.terminalHistory = [];
  state.terminalOutput = [];
  
  try {
    await invoke('clear_chat', { sessionId: state.chatSessionId });
  } catch (err) {
    console.error('Error clearing chat:', err);
  }
  
  state.chatSessionId = `chat_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  
  addChatMessage('assistant', `👋 Chat limpo! Modo Agente ${state.agentMode ? 'ativo' : 'desativado'}.`);
}

export function initChat() {
  addChatMessage('assistant', `👋 Olá! Sou seu assistente de programação.

**Modo Agente Ativo** - Posso executar comandos e editar arquivos!

Exemplos:
- "Liste os arquivos deste diretório"
- "Crie um arquivo index.html básico"
- "Inicie o live server"

Pergunte qualquer coisa!`);
}
