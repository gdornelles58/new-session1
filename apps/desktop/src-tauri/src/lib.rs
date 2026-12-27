// Pedidos Dorneles (Windows). A interface é a pasta app-src/ (HTML/CSS/JS):
// edite lá e rode o build de novo. Aqui só abre a janela e permite abrir
// links externos (WhatsApp, e-mail) no navegador do sistema e se atualizar
// sozinho (plugin updater; ver dist/atualizacao/windows.json).
use tauri::Manager;

#[tauri::command]
fn exportar(app: tauri::AppHandle, ext: String, bytes: Vec<u8>) -> Result<String, String> {
    use std::io::Write;
    if !matches!(ext.as_str(), "xlsx" | "pdf") {
        return Err("Formato inválido".into());
    }
    let pasta = app.path().download_dir().map_err(|e| e.to_string())?;
    let instante = std::time::UNIX_EPOCH.elapsed().map_err(|e| e.to_string())?.as_millis();
    let nome = format!("compras-{instante}.{ext}");
    let caminho = pasta.join(&nome);
    let mut arquivo = std::fs::File::create_new(caminho).map_err(|e| e.to_string())?;
    arquivo.write_all(&bytes).map_err(|e| e.to_string())?;
    Ok(nome)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![exportar])
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Pedidos Dorneles");
}
