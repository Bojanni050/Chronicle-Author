use std::fs;
use std::io::Write;
use std::path::Path;
use tauri::Manager;

#[tauri::command]
async fn pick_file_to_open() -> Option<String> {
    let file = rfd::AsyncFileDialog::new()
        .add_filter("Manuscript Files (*.chronicle, *.epub, *.md, *.docx)", &["chronicle", "epub", "md", "markdown", "mdown", "mkd", "docx"])
        .add_filter("Chronicle Project (*.chronicle)", &["chronicle"])
        .add_filter("EPUB Books (*.epub)", &["epub"])
        .add_filter("Word Documents (*.docx)", &["docx"])
        .add_filter("Markdown Files (*.md, *.markdown)", &["md", "markdown", "mdown", "mkd"])
        .add_filter("All Files (*.*)", &["*"])
        .pick_file()
        .await;
    file.map(|f| f.path().to_string_lossy().to_string())
}

#[tauri::command]
async fn pick_file_to_save(
    default_name: Option<String>,
    filter_name: Option<String>,
    extensions: Option<Vec<String>>,
) -> Option<String> {
    let mut dialog = rfd::AsyncFileDialog::new();

    if let (Some(name), Some(exts)) = (filter_name, extensions) {
        let ext_refs: Vec<&str> = exts.iter().map(|s| s.as_str()).collect();
        if !ext_refs.is_empty() {
            dialog = dialog.add_filter(&name, &ext_refs);
        }
    } else {
        dialog = dialog.add_filter("Chronicle Project (*.chronicle)", &["chronicle"]);
    }

    dialog = dialog.add_filter("All Files (*.*)", &["*"]);

    if let Some(ref name) = default_name {
        dialog = dialog.set_file_name(name);
    }

    let file = dialog.save_file().await;
    file.map(|f| f.path().to_string_lossy().to_string())
}

#[tauri::command]
fn default_manuscript_directory(app: tauri::AppHandle) -> Result<String, String> {
    let documents = app
        .path()
        .document_dir()
        .map_err(|e| format!("Failed to resolve the Documents directory: {}", e))?;
    Ok(documents.join("Chronicle").to_string_lossy().to_string())
}

#[tauri::command]
async fn pick_manuscript_directory() -> Option<String> {
    let directory = rfd::AsyncFileDialog::new().pick_folder().await;
    directory.map(|d| d.path().to_string_lossy().to_string())
}

#[tauri::command]
fn read_binary_file(path: String) -> Result<Vec<u8>, String> {
    fs::read(&path).map_err(|e| format!("Failed to read file '{}': {}", path, e))
}

#[tauri::command]
fn write_binary_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {}", e))?;
        }
    }
    fs::write(&path, contents).map_err(|e| format!("Failed to write file '{}': {}", path, e))
}

#[tauri::command]
fn write_new_binary_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create directory: {}", e))?;
        }
    }

    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| format!("Failed to create new file '{}': {}", path, e))?;
    if let Err(error) = file.write_all(&contents) {
        drop(file);
        let _ = fs::remove_file(&path);
        return Err(format!("Failed to write new file '{}': {}", path, error));
    }
    Ok(())
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    Path::new(&path).exists()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    {
        // Fix for WebKitGTK DMA-BUF renderer on Linux (Fedora, Wayland, Mesa/NVIDIA)
        // which causes a blank or gray window due to GBM buffer allocation failure.
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            pick_file_to_open,
            pick_file_to_save,
            default_manuscript_directory,
            pick_manuscript_directory,
            read_binary_file,
            write_binary_file,
            write_new_binary_file,
            file_exists
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn write_new_binary_file_creates_parents_and_never_overwrites() {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "chronicle-write-new-{}-{}",
            std::process::id(),
            unique
        ));
        let path = directory.join("nested").join("manuscript.chronicle");
        let path_string = path.to_string_lossy().to_string();

        write_new_binary_file(path_string.clone(), b"first".to_vec()).expect("initial create");
        let collision = write_new_binary_file(path_string, b"second".to_vec());

        assert!(collision.is_err(), "an existing path must be rejected");
        assert_eq!(fs::read(&path).expect("saved manuscript"), b"first");
        fs::remove_dir_all(directory).expect("remove temporary test directory");
    }
}

