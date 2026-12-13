fn main() {
    tauri_build::build();

    // Re-embed the renderer when it changes. `frontendDist` (../renderer) is
    // baked into the binary at compile time and tauri-build does not watch that
    // directory, so a plain `cargo build` after editing renderer/ shipped the
    // OLD UI — a smoke test then reports "my new section is missing". Cargo
    // only re-runs this script for the paths it is told about, and a directory
    // path alone misses content edits, so walk it.
    fn watch(dir: &std::path::Path) {
        println!("cargo:rerun-if-changed={}", dir.display());
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    watch(&path);
                } else {
                    println!("cargo:rerun-if-changed={}", path.display());
                }
            }
        }
    }
    watch(std::path::Path::new("../renderer"));
    // ...and re-read the hash below when a commit lands.
    println!("cargo:rerun-if-changed=../.git/HEAD");

    // Embed the short git hash so the UI can always show which build is
    // running (identical app versions across CI builds are otherwise
    // indistinguishable on-device).
    let hash = std::process::Command::new("git")
        .args(["rev-parse", "--short", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_else(|| "unknown".into());
    println!("cargo:rustc-env=GIT_HASH={hash}");
}
