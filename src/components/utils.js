// ============================================
// VSCodia - Funções Utilitárias
// ============================================

export function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

export function showToast(message, duration = 2000) {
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

export function getFileIcon(name, type) {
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
    vue: { class: 'fab fa-vuejs', color: '#4fc08d' },
    gitignore: { class: 'fab fa-git-alt', color: '#f14e32' },
    env: { class: 'fas fa-key', color: '#ecd53f' },
    yml: { class: 'fas fa-file-code', color: '#cb171e' },
    yaml: { class: 'fas fa-file-code', color: '#cb171e' },
    toml: { class: 'fas fa-file-code', color: '#9c4121' },
  };
  
  return icons[ext] || { class: 'fas fa-file', color: '#858585' };
}

export function renderMarkdown(text) {
  if (!text) return '';
  
  let html = escapeHtml(text);
  
  // Code blocks
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    return `<pre><code class="language-${lang}">${code.trim()}</code></pre>`;
  });
  
  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  
  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  
  // Italic
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  
  // Headers
  html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
  
  // Lists
  html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
  
  // Line breaks
  html = html.replace(/\n/g, '<br>');
  
  return html;
}
