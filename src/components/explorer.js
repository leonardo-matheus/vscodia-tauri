// ============================================
// VSCodia - File Explorer Component
// ============================================

import { state } from './state.js';
import { showToast, getFileIcon } from './utils.js';
// updateContextIndicator será chamado via evento ou diretamente

const { invoke } = window.__TAURI__.core;

export async function loadWorkspace() {
  try {
    state.currentWorkspace = await invoke('get_workspace');
    const pathEl = document.getElementById('workspace-path');
    if (pathEl) pathEl.textContent = state.currentWorkspace;
    await refreshExplorer();
  } catch (err) {
    console.error('Error loading workspace:', err);
  }
}

export async function setWorkspace(path) {
  try {
    state.currentWorkspace = await invoke('set_workspace', { path });
    const pathEl = document.getElementById('workspace-path');
    if (pathEl) pathEl.textContent = state.currentWorkspace;
    state.expandedFolders.clear();
    await refreshExplorer();
  } catch (err) {
    alert(`Erro: ${err}`);
  }
}

export async function refreshExplorer() {
  const tree = document.getElementById('file-tree');
  if (!tree) return;
  
  tree.innerHTML = '<div class="loading"></div>';
  
  try {
    const files = await invoke('list_files', { path: state.currentWorkspace });
    tree.innerHTML = '';
    renderFileTree(tree, files);
  } catch (err) {
    tree.innerHTML = `<div class="error">Erro: ${err}</div>`;
  }
}

function renderFileTree(container, files) {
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
    
    if (file.type === 'directory' && state.expandedFolders.has(file.path)) {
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
      state.expandedFolders.delete(folderPath);
      item.querySelector('i').className = 'fas fa-folder folder-icon';
    } else {
      state.expandedFolders.add(folderPath);
      item.querySelector('i').className = 'fas fa-folder-open folder-icon';
    }
  } else {
    children = document.createElement('div');
    children.className = 'tree-children';
    children.id = childrenId;
    item.after(children);
    state.expandedFolders.add(folderPath);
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
    renderFileTree(children, files);
  } catch (err) {
    children.innerHTML = '<div class="error">Erro</div>';
  }
}

export async function openFile(filePath) {
  if (state.openFiles.has(filePath)) {
    switchToFile(filePath);
    return;
  }
  
  try {
    const data = await invoke('read_file', { path: filePath });
    
    state.openFiles.set(filePath, {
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

export function switchToFile(filePath) {
  if (!state.openFiles.has(filePath)) return;
  
  const file = state.openFiles.get(filePath);
  state.activeFile = filePath;
  
  if (state.editor) {
    const model = monaco.editor.createModel(file.content, file.language);
    state.editor.setModel(model);
  }
  
  document.getElementById('welcome-screen')?.classList.add('hidden');
  document.getElementById('monaco-editor')?.classList.add('active');
  
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  const tab = document.querySelector(`.tab[data-path="${CSS.escape(filePath)}"]`);
  if (tab) tab.classList.add('active');
  
  const langEl = document.getElementById('status-language');
  if (langEl) langEl.textContent = file.language || 'Plaintext';
  
  // Dispatch evento para atualizar contexto
  window.dispatchEvent(new CustomEvent('file-switched'));
  
  document.querySelectorAll('.tree-item').forEach(i => i.classList.remove('selected'));
  const treeItem = document.querySelector(`.tree-item[data-path="${CSS.escape(filePath)}"]`);
  if (treeItem) treeItem.classList.add('selected');
}

function createTab(filePath, name) {
  const tabs = document.getElementById('tabs');
  if (!tabs) return;
  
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
  
  tab.querySelector('.tab-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeTab(filePath);
  });
  
  tabs.appendChild(tab);
}

export function updateTabState(filePath) {
  const tab = document.querySelector(`.tab[data-path="${CSS.escape(filePath)}"]`);
  if (!tab) return;
  
  const file = state.openFiles.get(filePath);
  tab.classList.toggle('modified', file?.modified || false);
}

export async function closeTab(filePath) {
  const file = state.openFiles.get(filePath);
  
  if (file?.modified) {
    if (!confirm('Arquivo modificado. Deseja fechar sem salvar?')) {
      return;
    }
  }
  
  const tab = document.querySelector(`.tab[data-path="${CSS.escape(filePath)}"]`);
  if (tab) tab.remove();
  
  state.openFiles.delete(filePath);
  
  if (state.activeFile === filePath) {
    const remaining = Array.from(state.openFiles.keys());
    if (remaining.length > 0) {
      switchToFile(remaining[remaining.length - 1]);
    } else {
      state.activeFile = null;
      document.getElementById('welcome-screen')?.classList.remove('hidden');
      document.getElementById('monaco-editor')?.classList.remove('active');
      if (state.editor) state.editor.setModel(null);
      window.dispatchEvent(new CustomEvent('file-switched'));
    }
  }
}

export async function saveFile(silent = false) {
  if (!state.activeFile) return;
  
  const file = state.openFiles.get(state.activeFile);
  if (!file || !state.editor) return;
  
  const content = state.editor.getValue();
  
  try {
    await invoke('write_file', { path: state.activeFile, content });
    
    file.content = content;
    file.originalContent = content;
    file.modified = false;
    updateTabState(state.activeFile);
    
    if (!silent) {
      showToast('Arquivo salvo!');
    }
    
  } catch (err) {
    if (!silent) {
      alert(`Erro ao salvar: ${err}`);
    }
  }
}

export async function openFolderDialog() {
  try {
    const selected = await invoke('open_folder_dialog');
    if (selected) {
      await setWorkspace(selected);
    }
  } catch (err) {
    console.error('Error opening folder dialog:', err);
  }
}

// Context Menu
let contextMenuTarget = null;

function showContextMenu(e, file) {
  contextMenuTarget = file;
  const menu = document.getElementById('context-menu');
  if (menu) {
    menu.classList.remove('hidden');
    menu.style.left = `${e.pageX}px`;
    menu.style.top = `${e.pageY}px`;
  }
}

export function hideContextMenu() {
  document.getElementById('context-menu')?.classList.add('hidden');
  contextMenuTarget = null;
}

export async function contextAction(action) {
  hideContextMenu();
  if (!contextMenuTarget) return;
  
  switch (action) {
    case 'open':
      if (contextMenuTarget.type === 'file') {
        await openFile(contextMenuTarget.path);
      }
      break;
      
    case 'delete':
      if (confirm(`Excluir "${contextMenuTarget.name}"?`)) {
        try {
          await invoke('delete_file', { path: contextMenuTarget.path });
          if (state.openFiles.has(contextMenuTarget.path)) {
            closeTab(contextMenuTarget.path);
          }
          await refreshExplorer();
        } catch (err) {
          alert(`Erro: ${err}`);
        }
      }
      break;
      
    case 'copyPath':
      navigator.clipboard.writeText(contextMenuTarget.path);
      showToast('Caminho copiado!');
      break;
  }
}

export { contextMenuTarget };
