// Telechargement de l'installateur de mise a jour, lancement puis redemarrage automatique.
use std::time::Duration;

// Lance un helper PowerShell detache qui attend la fin de l'installateur silencieux
// puis relance l'application installee (meme chemin que l'executable courant).
#[cfg(target_os = "windows")]
fn spawn_restart_helper(installer_pid: u32, exe_path: &std::path::Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let exe = exe_path.to_string_lossy().replace('\'', "''");
    let script = format!(
        "$ErrorActionPreference = 'SilentlyContinue'; $p = Get-Process -Id {pid} -ErrorAction SilentlyContinue; if ($p) {{ $p.WaitForExit() }}; Start-Sleep -Milliseconds 800; Start-Process -FilePath '{exe}'",
        pid = installer_pid,
        exe = exe
    );
    Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Redemarrage automatique impossible : {}", e))
}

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
        // User-Agent applicatif : le WAF OVH bloque le User-Agent par defaut de curl (403).
        let user_agent = format!("ScribeMD8/{}", env!("CARGO_PKG_VERSION"));
        let output = std::process::Command::new("curl.exe")
            .args(["-L", "--fail", "--silent", "--show-error", "-o"])
            .arg(&path)
            .arg("-A")
            .arg(&user_agent)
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
        let exe_path = std::env::current_exe()
            .map_err(|e| format!("Chemin de l'application introuvable : {}", e))?;
        let installer = std::process::Command::new(&path)
            .arg("/S")
            .spawn()
            .map_err(|e| format!("Lancement de l'installateur impossible : {}", e))?;
        spawn_restart_helper(installer.id(), &exe_path)?;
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
