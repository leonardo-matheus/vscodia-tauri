// VSCodia - Backend Rust com Tauri
// Editor de código leve com Chat AI integrado
// Com Live Server HTTP e Terminal PTY (estilo Alacritty)

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::collections::HashMap;
use std::io::{Read, Write};
use tauri::{State, Manager, Emitter};
use chrono::{DateTime, Utc};
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use std::thread;

// ============================================
// Types
// ============================================

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct FileEntry {
    name: String,
    path: String,
    #[serde(rename = "type")]
    file_type: String,
    size: u64,
    modified: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct FileContent {
    path: String,
    content: String,
    name: String,
    language: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SearchResult {
    path: String,
    name: String,
    line: usize,
    content: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ChatMessage {
    role: String,
    content: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ChatRequest {
    message: String,
    session_id: String,
    context: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ChatResponse {
    success: bool,
    message: String,
    usage: Option<serde_json::Value>,
}

#[derive(Debug, Serialize, Deserialize)]
struct AzureAIRequest {
    model: String,
    max_tokens: u32,
    temperature: f32,
    system: String,
    messages: Vec<ChatMessage>,
}

#[derive(Debug, Serialize, Deserialize)]
struct AzureAIResponse {
    content: Vec<AzureAIContent>,
    usage: Option<serde_json::Value>,
}

#[derive(Debug, Serialize, Deserialize)]
struct AzureAIContent {
    text: String,
}

// Terminal PTY state
pub struct PtyState {
    writer: Option<Box<dyn Write + Send>>,
}

// Live Server state
pub struct LiveServerState {
    active: bool,
    port: u16,
    shutdown_tx: Option<tokio::sync::oneshot::Sender<()>>,
}

// App State
pub struct AppState {
    workspace: Mutex<String>,
    chat_histories: Mutex<HashMap<String, Vec<ChatMessage>>>,
    azure_api_key: String,
    azure_endpoint: String,
    pty: Mutex<PtyState>,
    live_server: Mutex<LiveServerState>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            workspace: Mutex::new(dirs::home_dir().unwrap_or_default().to_string_lossy().to_string()),
            chat_histories: Mutex::new(HashMap::new()),
            azure_api_key: std::env::var("AZURE_AI_API_KEY").unwrap_or_default(),
            azure_endpoint: std::env::var("AZURE_AI_BASE_URL")
                .unwrap_or_else(|_| "https://conta-ma6t6uyn-eastus2.services.ai.azure.com".to_string()),
            pty: Mutex::new(PtyState { writer: None }),
            live_server: Mutex::new(LiveServerState { 
                active: false, 
                port: 5500,
                shutdown_tx: None,
            }),
        }
    }
}

// ============================================
// File System Commands
// ============================================

#[tauri::command]
async fn get_workspace(state: State<'_, AppState>) -> Result<String, String> {
    let workspace = state.workspace.lock().map_err(|e| e.to_string())?;
    Ok(workspace.clone())
}

#[tauri::command]
async fn set_workspace(path: String, state: State<'_, AppState>) -> Result<String, String> {
    let p = Path::new(&path);
    if !p.exists() || !p.is_dir() {
        return Err("Diretório não encontrado".to_string());
    }
    
    let mut workspace = state.workspace.lock().map_err(|e| e.to_string())?;
    *workspace = path.clone();
    Ok(path)
}

#[tauri::command]
async fn list_files(path: String, show_hidden: Option<bool>) -> Result<Vec<FileEntry>, String> {
    let dir_path = Path::new(&path);
    if !dir_path.exists() {
        return Err("Diretório não encontrado".to_string());
    }
    
    let show_hidden = show_hidden.unwrap_or(false);
    let mut entries = Vec::new();
    
    let read_dir = fs::read_dir(dir_path).map_err(|e| e.to_string())?;
    
    for entry in read_dir {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        
        let name = entry.file_name().to_string_lossy().to_string();
        
        // Skip hidden files unless requested
        if !show_hidden && name.starts_with('.') {
            continue;
        }
        
        let path = entry.path();
        let metadata = match fs::metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        
        let file_type = if metadata.is_dir() { "directory" } else { "file" };
        
        let modified = metadata.modified().ok().map(|time| {
            let datetime: DateTime<Utc> = time.into();
            datetime.to_rfc3339()
        });
        
        entries.push(FileEntry {
            name,
            path: path.to_string_lossy().to_string(),
            file_type: file_type.to_string(),
            size: metadata.len(),
            modified,
        });
    }
    
    // Sort: directories first, then files, both alphabetically
    entries.sort_by(|a, b| {
        if a.file_type != b.file_type {
            if a.file_type == "directory" { std::cmp::Ordering::Less }
            else { std::cmp::Ordering::Greater }
        } else {
            a.name.to_lowercase().cmp(&b.name.to_lowercase())
        }
    });
    
    Ok(entries)
}

#[tauri::command]
async fn read_file(path: String) -> Result<FileContent, String> {
    let file_path = Path::new(&path);
    
    if !file_path.exists() {
        return Err("Arquivo não encontrado".to_string());
    }
    
    // Check file size (max 10MB)
    let metadata = fs::metadata(&file_path).map_err(|e| e.to_string())?;
    if metadata.len() > 10 * 1024 * 1024 {
        return Err("Arquivo muito grande (max 10MB)".to_string());
    }
    
    let content = fs::read_to_string(&file_path).map_err(|e| e.to_string())?;
    
    let name = file_path.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    
    let ext = file_path.extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    
    let language = get_language_from_ext(&ext);
    
    Ok(FileContent {
        path,
        content,
        name,
        language,
    })
}

#[tauri::command]
async fn write_file(path: String, content: String) -> Result<bool, String> {
    fs::write(&path, &content).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn create_file(path: String, content: Option<String>) -> Result<bool, String> {
    let file_path = Path::new(&path);
    
    if file_path.exists() {
        return Err("Arquivo já existe".to_string());
    }
    
    // Create parent directories if needed
    if let Some(parent) = file_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    
    fs::write(&path, content.unwrap_or_default()).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn create_folder(path: String) -> Result<bool, String> {
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn delete_file(path: String) -> Result<bool, String> {
    let file_path = Path::new(&path);
    
    if !file_path.exists() {
        return Err("Arquivo não encontrado".to_string());
    }
    
    if file_path.is_dir() {
        fs::remove_dir_all(&path).map_err(|e| e.to_string())?;
    } else {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    
    Ok(true)
}

#[tauri::command]
async fn rename_file(old_path: String, new_path: String) -> Result<bool, String> {
    fs::rename(&old_path, &new_path).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn search_files(query: String, search_path: String) -> Result<Vec<SearchResult>, String> {
    let mut results = Vec::new();
    let query_lower = query.to_lowercase();
    
    fn search_dir(dir: &Path, query: &str, results: &mut Vec<SearchResult>, depth: usize) {
        if depth > 10 || results.len() > 100 {
            return;
        }
        
        let read_dir = match fs::read_dir(dir) {
            Ok(rd) => rd,
            Err(_) => return,
        };
        
        for entry in read_dir.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            
            // Skip hidden and node_modules
            if name.starts_with('.') || name == "node_modules" || name == "target" {
                continue;
            }
            
            let path = entry.path();
            
            if path.is_dir() {
                search_dir(&path, query, results, depth + 1);
            } else if is_text_file(&path) {
                if let Ok(content) = fs::read_to_string(&path) {
                    for (idx, line) in content.lines().enumerate() {
                        if line.to_lowercase().contains(query) {
                            results.push(SearchResult {
                                path: path.to_string_lossy().to_string(),
                                name: name.clone(),
                                line: idx + 1,
                                content: line.trim().chars().take(200).collect(),
                            });
                            
                            if results.len() >= 100 {
                                return;
                            }
                        }
                    }
                }
            }
        }
    }
    
    search_dir(Path::new(&search_path), &query_lower, &mut results, 0);
    Ok(results)
}

#[tauri::command]
async fn get_drives() -> Result<Vec<String>, String> {
    let mut drives = Vec::new();
    
    #[cfg(windows)]
    {
        for letter in b'A'..=b'Z' {
            let drive = format!("{}:\\", letter as char);
            if Path::new(&drive).exists() {
                drives.push(drive);
            }
        }
    }
    
    #[cfg(not(windows))]
    {
        drives.push("/".to_string());
        if let Ok(home) = std::env::var("HOME") {
            drives.push(home);
        }
    }
    
    Ok(drives)
}

// ============================================
// Dialog Commands
// ============================================

#[tauri::command]
async fn open_folder_dialog() -> Result<Option<String>, String> {
    use std::process::Command;
    
    // Use PowerShell to show folder browser dialog
    let output = Command::new("powershell")
        .args([
            "-NoProfile",
            "-Command",
            r#"
            Add-Type -AssemblyName System.Windows.Forms
            $browser = New-Object System.Windows.Forms.FolderBrowserDialog
            $browser.Description = "Selecione uma pasta"
            $browser.ShowNewFolderButton = $true
            if ($browser.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
                $browser.SelectedPath
            }
            "#
        ])
        .output()
        .map_err(|e| e.to_string())?;
    
    let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if path.is_empty() {
        Ok(None)
    } else {
        Ok(Some(path))
    }
}

// ============================================
// Terminal Commands
// ============================================

#[derive(Debug, Serialize, Deserialize)]
pub struct CommandOutput {
    stdout: String,
    stderr: String,
    exit_code: i32,
}

#[tauri::command]
async fn execute_command(command: String, cwd: Option<String>) -> Result<CommandOutput, String> {
    let working_dir = cwd.unwrap_or_else(|| ".".to_string());
    
    #[cfg(windows)]
    let output = Command::new("powershell")
        .args(["-NoProfile", "-Command", &command])
        .current_dir(&working_dir)
        .output()
        .map_err(|e| e.to_string())?;
    
    #[cfg(not(windows))]
    let output = Command::new("bash")
        .args(["-c", &command])
        .current_dir(&working_dir)
        .output()
        .map_err(|e| e.to_string())?;
    
    Ok(CommandOutput {
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        exit_code: output.status.code().unwrap_or(-1),
    })
}

// ============================================
// Chat API Commands
// ============================================

#[tauri::command]
async fn send_chat(request: ChatRequest, state: State<'_, AppState>) -> Result<ChatResponse, String> {
    let api_key = state.azure_api_key.clone();
    let endpoint = state.azure_endpoint.clone();
    
    if api_key.is_empty() {
        return Err("AZURE_AI_API_KEY não configurada".to_string());
    }
    
    // Get or create chat history - clone data and release lock
    let (history_for_request, system_prompt) = {
        let mut histories = state.chat_histories.lock().map_err(|e| e.to_string())?;
        let history = histories.entry(request.session_id.clone()).or_insert_with(Vec::new);
        
        // Add user message to history
        history.push(ChatMessage {
            role: "user".to_string(),
            content: request.message.clone(),
        });
        
        // Limit history
        if history.len() > 30 {
            *history = history.split_off(history.len() - 30);
        }
        
        // Build system prompt
        let system_prompt = format!(
            r#"Você é um assistente de programação expert integrado a um editor de código.
Você ajuda desenvolvedores a:
- Escrever e melhorar código
- Debugar problemas
- Explicar conceitos
- Sugerir melhorias e refatorações
- Executar comandos no terminal quando necessário

Quando o usuário pedir para criar/editar arquivo, responda com blocos de código.
Quando pedir para executar comando, indique claramente o comando.
Seja conciso e direto. Use markdown para formatar respostas.
Responda em português brasileiro.

{}
"#,
            request.context.as_ref().map(|c| format!("\n--- CONTEXTO ---\n{}\n--- FIM DO CONTEXTO ---", c)).unwrap_or_default()
        );
        
        (history.clone(), system_prompt)
    }; // MutexGuard is dropped here
    
    // Build request
    let azure_request = AzureAIRequest {
        model: "claude-opus-4-5".to_string(),
        max_tokens: 8192,
        temperature: 0.3,
        system: system_prompt,
        messages: history_for_request,
    };
    
    // Make API call
    let client = reqwest::Client::new();
    let url = format!("{}/anthropic/v1/messages", endpoint);
    
    let response = client.post(&url)
        .header("Content-Type", "application/json")
        .header("x-api-key", &api_key)
        .header("anthropic-version", "2023-06-01")
        .json(&azure_request)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    
    if !response.status().is_success() {
        let error_text = response.text().await.unwrap_or_default();
        return Err(format!("API Error: {}", error_text));
    }
    
    let azure_response: AzureAIResponse = response.json().await.map_err(|e| e.to_string())?;
    
    let assistant_message = azure_response.content.first()
        .map(|c| c.text.clone())
        .unwrap_or_else(|| "Sem resposta".to_string());
    
    // Add assistant response to history - acquire lock again
    {
        let mut histories = state.chat_histories.lock().map_err(|e| e.to_string())?;
        if let Some(history) = histories.get_mut(&request.session_id) {
            history.push(ChatMessage {
                role: "assistant".to_string(),
                content: assistant_message.clone(),
            });
        }
    }
    
    Ok(ChatResponse {
        success: true,
        message: assistant_message,
        usage: azure_response.usage,
    })
}

#[tauri::command]
async fn clear_chat(session_id: String, state: State<'_, AppState>) -> Result<bool, String> {
    let mut histories = state.chat_histories.lock().map_err(|e| e.to_string())?;
    histories.remove(&session_id);
    Ok(true)
}

// ============================================
// Helpers
// ============================================

fn get_language_from_ext(ext: &str) -> String {
    match ext {
        "js" | "mjs" | "cjs" => "javascript",
        "jsx" => "javascript",
        "ts" | "mts" | "cts" => "typescript",
        "tsx" => "typescript",
        "py" | "pyw" => "python",
        "rs" => "rust",
        "go" => "go",
        "java" => "java",
        "c" => "c",
        "cpp" | "cc" | "cxx" => "cpp",
        "h" | "hpp" => "cpp",
        "cs" => "csharp",
        "rb" => "ruby",
        "php" => "php",
        "html" | "htm" => "html",
        "css" => "css",
        "scss" | "sass" => "scss",
        "less" => "less",
        "json" => "json",
        "xml" => "xml",
        "yaml" | "yml" => "yaml",
        "md" | "markdown" => "markdown",
        "sql" => "sql",
        "sh" | "bash" | "zsh" => "shell",
        "ps1" | "psm1" => "powershell",
        "dockerfile" => "dockerfile",
        "vue" => "vue",
        "svelte" => "svelte",
        "toml" => "toml",
        "ini" | "conf" | "cfg" => "ini",
        "env" => "ini",
        "gitignore" => "ini",
        _ => "plaintext",
    }.to_string()
}

fn is_text_file(path: &Path) -> bool {
    let text_exts = [
        "js", "jsx", "ts", "tsx", "py", "rs", "go", "java", "c", "cpp",
        "h", "hpp", "cs", "rb", "php", "html", "htm", "css", "scss",
        "sass", "less", "json", "xml", "yaml", "yml", "md", "txt",
        "sql", "sh", "bash", "zsh", "ps1", "vue", "svelte", "toml",
        "ini", "conf", "env", "gitignore", "dockerfile", "makefile",
        "gradle", "properties", "cfg", "log",
    ];
    
    path.extension()
        .map(|e| text_exts.contains(&e.to_string_lossy().to_lowercase().as_str()))
        .unwrap_or(false)
}

// ============================================
// Live Server Commands
// ============================================

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LiveServerResponse {
    success: bool,
    port: u16,
    message: String,
}

#[tauri::command]
async fn start_live_server(state: State<'_, AppState>) -> Result<LiveServerResponse, String> {
    let workspace = {
        let ws = state.workspace.lock().map_err(|e| e.to_string())?;
        ws.clone()
    };
    
    // Check if already running
    {
        let server = state.live_server.lock().map_err(|e| e.to_string())?;
        if server.active {
            return Ok(LiveServerResponse {
                success: true,
                port: server.port,
                message: format!("Servidor já está rodando na porta {}", server.port),
            });
        }
    }
    
    // Find available port
    let port = find_available_port(5500, 5510)?;
    
    // Start HTTP server using PowerShell's HttpListener
    let ps_script = format!(r#"
        $http = [System.Net.HttpListener]::new()
        $http.Prefixes.Add('http://localhost:{port}/')
        $http.Start()
        Write-Host 'SERVER_STARTED'
        
        while ($http.IsListening) {{
            $context = $http.GetContext()
            $request = $context.Request
            $response = $context.Response
            
            $path = $request.Url.LocalPath
            if ($path -eq '/') {{ $path = '/index.html' }}
            
            $filePath = Join-Path '{workspace}' $path.TrimStart('/')
            
            if (Test-Path $filePath -PathType Leaf) {{
                $content = [System.IO.File]::ReadAllBytes($filePath)
                $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
                
                $contentType = switch ($ext) {{
                    '.html' {{ 'text/html; charset=utf-8' }}
                    '.css' {{ 'text/css; charset=utf-8' }}
                    '.js' {{ 'application/javascript; charset=utf-8' }}
                    '.json' {{ 'application/json; charset=utf-8' }}
                    '.png' {{ 'image/png' }}
                    '.jpg' {{ 'image/jpeg' }}
                    '.jpeg' {{ 'image/jpeg' }}
                    '.gif' {{ 'image/gif' }}
                    '.svg' {{ 'image/svg+xml' }}
                    '.ico' {{ 'image/x-icon' }}
                    '.woff' {{ 'font/woff' }}
                    '.woff2' {{ 'font/woff2' }}
                    '.ttf' {{ 'font/ttf' }}
                    default {{ 'application/octet-stream' }}
                }}
                
                $response.ContentType = $contentType
                $response.ContentLength64 = $content.Length
                $response.OutputStream.Write($content, 0, $content.Length)
            }} else {{
                $response.StatusCode = 404
                $msg = [System.Text.Encoding]::UTF8.GetBytes('404 - Arquivo nao encontrado: ' + $path)
                $response.ContentType = 'text/plain; charset=utf-8'
                $response.OutputStream.Write($msg, 0, $msg.Length)
            }}
            $response.Close()
        }}
    "#, port = port, workspace = workspace.replace("\\", "\\\\").replace("'", "''"));
    
    // Start in background process
    let output = Command::new("powershell")
        .args([
            "-NoProfile",
            "-WindowStyle", "Hidden",
            "-Command",
            &format!("Start-Process powershell -ArgumentList '-NoProfile -WindowStyle Hidden -Command {}' -PassThru | Select-Object -ExpandProperty Id", 
                ps_script.replace("\"", "\\\"").replace("\n", "; "))
        ])
        .output()
        .map_err(|e| e.to_string())?;
    
    // Update state
    {
        let mut server = state.live_server.lock().map_err(|e| e.to_string())?;
        server.active = true;
        server.port = port;
    }
    
    // Open in browser
    let _ = Command::new("cmd")
        .args(["/C", "start", &format!("http://localhost:{}", port)])
        .spawn();
    
    Ok(LiveServerResponse {
        success: true,
        port,
        message: format!("Servidor iniciado em http://localhost:{}", port),
    })
}

#[tauri::command]
async fn stop_live_server(state: State<'_, AppState>) -> Result<LiveServerResponse, String> {
    let port = {
        let server = state.live_server.lock().map_err(|e| e.to_string())?;
        if !server.active {
            return Ok(LiveServerResponse {
                success: true,
                port: 0,
                message: "Servidor não está rodando".to_string(),
            });
        }
        server.port
    };
    
    // Kill PowerShell processes listening on the port
    let _ = Command::new("powershell")
        .args([
            "-NoProfile",
            "-Command",
            &format!(r#"
                Get-NetTCPConnection -LocalPort {} -ErrorAction SilentlyContinue | 
                ForEach-Object {{ Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }}
            "#, port)
        ])
        .output();
    
    // Update state
    {
        let mut server = state.live_server.lock().map_err(|e| e.to_string())?;
        server.active = false;
    }
    
    Ok(LiveServerResponse {
        success: true,
        port: 0,
        message: "Servidor parado".to_string(),
    })
}

#[tauri::command]
async fn get_live_server_status(state: State<'_, AppState>) -> Result<LiveServerResponse, String> {
    let server = state.live_server.lock().map_err(|e| e.to_string())?;
    Ok(LiveServerResponse {
        success: true,
        port: if server.active { server.port } else { 0 },
        message: if server.active { 
            format!("Rodando na porta {}", server.port) 
        } else { 
            "Parado".to_string() 
        },
    })
}

fn find_available_port(start: u16, end: u16) -> Result<u16, String> {
    use std::net::TcpListener;
    
    for port in start..=end {
        if TcpListener::bind(format!("127.0.0.1:{}", port)).is_ok() {
            return Ok(port);
        }
    }
    Err("Nenhuma porta disponível".to_string())
}

// ============================================
// Terminal PTY Commands (Estilo Alacritty)
// ============================================

#[tauri::command]
async fn spawn_terminal(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let workspace = {
        let ws = state.workspace.lock().map_err(|e| e.to_string())?;
        ws.clone()
    };
    
    let pty_system = native_pty_system();
    
    let pair = pty_system.openpty(PtySize {
        rows: 24,
        cols: 80,
        pixel_width: 0,
        pixel_height: 0,
    }).map_err(|e| e.to_string())?;
    
    // Build command
    #[cfg(windows)]
    let mut cmd = CommandBuilder::new("powershell.exe");
    #[cfg(not(windows))]
    let mut cmd = CommandBuilder::new("/bin/bash");
    
    cmd.cwd(&workspace);
    
    // Spawn the shell
    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    
    // Get reader and writer
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    
    // Store writer in state
    {
        let mut pty_state = state.pty.lock().map_err(|e| e.to_string())?;
        pty_state.writer = Some(writer);
    }
    
    // Spawn thread to read PTY output and emit to frontend
    let app_handle = app.clone();
    thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break, // EOF
                Ok(n) => {
                    let data = String::from_utf8_lossy(&buf[..n]).to_string();
                    let _ = app_handle.emit("terminal-output", data);
                }
                Err(_) => break,
            }
        }
    });
    
    // Spawn thread to wait for process exit
    let app_handle = app.clone();
    thread::spawn(move || {
        let _ = child.wait();
        let _ = app_handle.emit("terminal-exit", ());
    });
    
    Ok(true)
}

#[tauri::command]
async fn write_terminal(data: String, state: State<'_, AppState>) -> Result<bool, String> {
    let mut pty_state = state.pty.lock().map_err(|e| e.to_string())?;
    
    if let Some(ref mut writer) = pty_state.writer {
        writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
        writer.flush().map_err(|e| e.to_string())?;
        Ok(true)
    } else {
        Err("Terminal não iniciado".to_string())
    }
}

#[tauri::command]
async fn resize_terminal(cols: u16, rows: u16, state: State<'_, AppState>) -> Result<bool, String> {
    // Note: resize requires keeping the master handle, which we simplified here
    // For full resize support, would need to store the master handle
    Ok(true)
}

#[tauri::command]
async fn kill_terminal(state: State<'_, AppState>) -> Result<bool, String> {
    let mut pty_state = state.pty.lock().map_err(|e| e.to_string())?;
    pty_state.writer = None;
    Ok(true)
}

// ============================================
// Main
// ============================================

fn main() {
    // Load .env from multiple possible locations
    let env_paths = [
        ".env",
        "../.env",
        "src-tauri/.env",
    ];
    
    for env_path in env_paths {
        if let Ok(contents) = fs::read_to_string(env_path) {
            for line in contents.lines() {
                if let Some((key, value)) = line.split_once('=') {
                    let key = key.trim();
                    let value = value.trim();
                    if !key.is_empty() && !key.starts_with('#') {
                        std::env::set_var(key, value);
                    }
                }
            }
            break;
        }
    }
    
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_workspace,
            set_workspace,
            list_files,
            read_file,
            write_file,
            create_file,
            create_folder,
            delete_file,
            rename_file,
            search_files,
            get_drives,
            open_folder_dialog,
            execute_command,
            send_chat,
            clear_chat,
            // Live Server
            start_live_server,
            stop_live_server,
            get_live_server_status,
            // Terminal PTY
            spawn_terminal,
            write_terminal,
            resize_terminal,
            kill_terminal,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
