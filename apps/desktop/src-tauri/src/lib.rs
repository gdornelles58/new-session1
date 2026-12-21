// Pedidos Dorneles (Windows). A interface é a pasta app-src/ (HTML/CSS/JS):
// edite lá e rode o build de novo. Aqui só abre a janela e permite abrir
// links externos (WhatsApp, e-mail) no navegador do sistema.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Pedidos Dorneles");
}
