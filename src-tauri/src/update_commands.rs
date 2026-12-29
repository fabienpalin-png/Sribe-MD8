// Telechargement de l'installateur de mise a jour et lancement.
use std::time::Duration;

#[tauri::command]
pub fn md_update_install(app: tauri::AppHandle, url: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let url = url.trim();
        if !url.starts_with("https://") {
            return Err("URL de mise a jour non securisee (HTTPS requis).".to_string());
        }
        let dir = std::env::temp_dir().join("scribemd8-updates");
        std::fs::create_dir_all(&dir).map_err(|e| format!("Dossier temporaire impossible : {}", e))?;
        let path = dir.join("ScribeMD-setup.exe");
        let output = std::process::Command::new("curl.exe")
            .args(["-L", "--fail", "--silent", "--show-error", "-o"])
            .arg(&path)
            .arg(url)
            .output()
            .map_err(|e| format!("Telechargement impossible : {}", e))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(format!("Telechargement impossible : {}", err));
        }
        let bytes = std::fs::read(&path).map_err(|e| format!("Lecture du fichier impossible : {}", e))?;
        if bytes.len() < 1024 || bytes[0] != b'M' || bytes[1] != b'Z' {
            return Err("Le fichier telecharge n'est pas un installateur Windows valide.".to_string());
        }
        std::process::Command::new(&path)
            .arg("/S")
            .spawn()
            .map_err(|e| format!("Lancement de l'installateur impossible : {}", e))?;
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(500));
            handle.exit(0);
        });
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, url);
        Err("Mise a jour automatique disponible uniquement sur Windows.".to_string())
    }
}
