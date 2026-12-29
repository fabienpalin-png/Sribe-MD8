// ScribeMD 8 - fichiers systeme (application bureau Tauri).
// Les chemins viennent des dialogues systeme ; lecture limitee aux fichiers texte
// (.md, .markdown, .txt) de 5 Mo maximum ; ecriture atomique.

use std::fs;
use std::path::{Path, PathBuf};

const MAX_BYTES: usize = 5 * 1024 * 1024;
const ALLOWED_EXT: [&str; 3] = ["md", "markdown", "txt"];

fn extension_allowed(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    ALLOWED_EXT.contains(&ext.as_str())
}

fn ensure_allowed(path: &Path) -> Result<(), String> {
    if extension_allowed(path) {
        Ok(())
    } else {
        Err("extension refusee (md, markdown, txt)".to_string())
    }
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub fn md_file_open_dialog() -> Result<Option<String>, String> {
    let picked = rfd::FileDialog::new()
        .add_filter("Markdown", &["md", "markdown", "txt"])
        .set_title("Ouvrir un fichier")
        .pick_file();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub fn md_file_open_dialog() -> Result<Option<String>, String> {
    Err("dialogue non disponible sur mobile".to_string())
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub fn md_file_save_dialog(suggested: String) -> Result<Option<String>, String> {
    let picked = rfd::FileDialog::new()
        .add_filter("Markdown", &["md"])
        .set_file_name(&suggested)
        .set_title("Enregistrer sous")
        .save_file();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub fn md_file_save_dialog(_suggested: String) -> Result<Option<String>, String> {
    Err("dialogue non disponible sur mobile".to_string())
}

#[tauri::command]
pub fn md_file_read(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    ensure_allowed(p)?;
    let meta = fs::metadata(p).map_err(|e| e.to_string())?;
    if meta.len() as usize > MAX_BYTES {
        return Err("fichier trop volumineux (5 Mo maximum)".to_string());
    }
    fs::read_to_string(p).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn md_file_write(path: String, content: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    ensure_allowed(&p)?;
    if content.len() > MAX_BYTES {
        return Err("contenu trop volumineux (5 Mo maximum)".to_string());
    }
    if let Some(parent) = p.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    let tmp = p.with_extension("md.tmp");
    fs::write(&tmp, content.as_bytes()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
#[tauri::command]
pub fn md_folder_pick_dialog() -> Result<Option<String>, String> {
    let picked = rfd::FileDialog::new()
        .set_title("Choisir un dossier de sauvegarde")
        .pick_folder();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
#[tauri::command]
pub fn md_folder_pick_dialog() -> Result<Option<String>, String> {
    Err("dialogue non disponible sur mobile".to_string())
}
