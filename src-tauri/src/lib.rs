// ScribeMD 8 - socle local-first : base SQLite dans le dossier de donnees de l'application.
// La base est la source de verite du bureau ; le Markdown reste le format natif des documents.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Emitter, Manager, State};
#[cfg(desktop)]
use tauri_plugin_deep_link::DeepLinkExt;

mod fs_commands;
mod update_commands;

struct DbState(Mutex<Connection>);

#[derive(Serialize, Deserialize, Clone)]
pub struct DocSummary {
    pub id: String,
    pub title: String,
    pub preview: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub pinned: bool,
    pub deleted_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Doc {
    pub id: String,
    pub title: String,
    pub markdown: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub pinned: bool,
    pub deleted_at: Option<i64>,
}

fn open_db(app: &tauri::AppHandle) -> Result<Connection, String> {
    let dir: PathBuf = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("dossier de donnees indisponible: {}", e))?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("scribemd8.sqlite");
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    init_schema(&conn)?;
    Ok(conn)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS documents (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT 'Sans titre',
            markdown TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            deleted_at INTEGER,
            pinned INTEGER NOT NULL DEFAULT 0
         );
         CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_documents_updated ON documents(updated_at DESC);",
    )
    .map_err(|e| e.to_string())
}

fn preview_of(markdown: &str) -> String {
    let clean: String = markdown
        .lines()
        .map(|l| l.trim().trim_start_matches(['#', '>', '-', '*', ' ']))
        .filter(|l| !l.is_empty() && !l.starts_with("---"))
        .collect::<Vec<_>>()
        .join(" ");
    clean.chars().take(150).collect()
}

fn row_to_doc(row: &rusqlite::Row<'_>) -> rusqlite::Result<Doc> {
    Ok(Doc {
        id: row.get(0)?,
        title: row.get(1)?,
        markdown: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
        deleted_at: row.get(5)?,
        pinned: row.get::<_, i64>(6)? != 0,
    })
}

#[tauri::command]
fn md_docs_list(state: State<DbState>, include_deleted: Option<bool>) -> Result<Vec<DocSummary>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let include = include_deleted.unwrap_or(false);
    let mut stmt = conn
        .prepare(
            "SELECT id, title, markdown, created_at, updated_at, deleted_at, pinned
             FROM documents
             WHERE (?1 = 1 OR deleted_at IS NULL)
             ORDER BY pinned DESC, updated_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![if include { 1 } else { 0 }], |row| {
            let markdown: String = row.get(2)?;
            Ok(DocSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                preview: preview_of(&markdown),
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
                pinned: row.get::<_, i64>(6)? != 0,
                deleted_at: row.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
fn md_doc_load(state: State<DbState>, id: String) -> Result<Option<Doc>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.query_row(
        "SELECT id, title, markdown, created_at, updated_at, deleted_at, pinned
         FROM documents WHERE id = ?1",
        params![id],
        row_to_doc,
    )
    .optional()
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn md_doc_save(
    state: State<DbState>,
    id: String,
    title: String,
    markdown: String,
    created_at: Option<i64>,
    updated_at: Option<i64>,
) -> Result<Doc, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let now = now_ms();
    let updated = updated_at.unwrap_or(now);
    let created = created_at.unwrap_or(now);
    conn.execute(
        "INSERT INTO documents (id, title, markdown, created_at, updated_at, deleted_at, pinned)
         VALUES (?1, ?2, ?3, ?4, ?5, NULL, 0)
         ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            markdown = excluded.markdown,
            updated_at = excluded.updated_at",
        params![id, title, markdown, created, updated],
    )
    .map_err(|e| e.to_string())?;
    drop(conn);
    md_doc_load(state, id)?
        .ok_or_else(|| "document introuvable apres sauvegarde".to_string())
}

fn now_ms() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[tauri::command]
fn md_doc_trash(state: State<DbState>, id: String, deleted_at: Option<i64>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE documents SET deleted_at = ?2 WHERE id = ?1",
        params![id, deleted_at.unwrap_or_else(now_ms)],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn md_doc_restore(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("UPDATE documents SET deleted_at = NULL WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn md_doc_delete(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM documents WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn md_doc_pin(state: State<DbState>, id: String, pinned: bool) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE documents SET pinned = ?2 WHERE id = ?1",
        params![id, if pinned { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn md_setting_get(state: State<DbState>, key: String) -> Result<Option<String>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        params![key],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn md_setting_set(state: State<DbState>, key: String, value: String) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn md_db_clear(state: State<DbState>) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute_batch("DELETE FROM documents; DELETE FROM settings;")
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn md8_deep_link_startup(app: tauri::AppHandle) -> Vec<String> {
    #[cfg(desktop)]
    {
        app.deep_link()
            .get_current()
            .ok()
            .flatten()
            .map(|urls| urls.into_iter().map(|url| url.to_string()).collect())
            .unwrap_or_default()
    }
    #[cfg(not(desktop))]
    {
        let _ = app;
        Vec::new()
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|_app, _args, _cwd| {}));
    builder
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            let conn = open_db(app.handle()).map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(DbState(Mutex::new(conn)));
            #[cfg(desktop)]
            {
                let handle = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    let urls: Vec<String> = event.urls().into_iter().map(|url| url.to_string()).collect();
                    if !urls.is_empty() {
                        let _ = handle.emit("md8-deep-link", urls);
                    }
                });
                let _ = app.deep_link().register_all();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            md_docs_list,
            md_doc_load,
            md_doc_save,
            md_doc_trash,
            md_doc_restore,
            md_doc_delete,
            md_doc_pin,
            md_setting_get,
            md_setting_set,
            md_db_clear,
            fs_commands::md_file_open_dialog,
            fs_commands::md_file_save_dialog,
            fs_commands::md_file_read,
            fs_commands::md_file_write,
            fs_commands::md_folder_pick_dialog,
            md8_deep_link_startup,
            update_commands::md_update_install
        ])
        .run(tauri::generate_context!())
        .expect("erreur au demarrage de ScribeMD 8");
}
