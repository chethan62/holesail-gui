/* discovery.rs — "Nearby": LAN discovery of holesail shares over mDNS.
 *
 * Lives in the host, not the worker: the worker runs under Bare on Android and
 * has no child_process, while the host already spawns processes (worker.rs).
 * Uses the platform's own responder (avahi) instead of a DNS-SD implementation:
 * no root, no new dependency, and it is what every Linux desktop already runs.
 * Windows has no avahi — `discovery_start` returns a readable error there and
 * the manual hs:// path keeps working.
 *
 * Wire format, measured 2026-12-13 against avahi 0.9-rc5:
 *   =;wlan0;IPv4;chethan-pc;_holesail._tcp;local;cachyos.local;192.168.29.123;4711;"key=hs://s000…" "secure=1" "name=chethan-pc"
 * One line per interface (lo, wlan0, tailscale0 all answer), so rows are
 * deduped by key and the addresses are collected onto one entry.
 */

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

pub const SERVICE: &str = "_holesail._tcp";

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Nearby {
    pub key: String,
    pub name: String,
    pub port: u16,
    pub secure: bool,
    pub host: String,
    pub addrs: Vec<String>,
}

/// One `=` line -> one entry. `None` for anything that is not a resolved IPv4
/// record carrying a key: `+` lines have no address, and the IPv6 row is the
/// same service again.
pub fn parse_line(line: &str) -> Option<Nearby> {
    let f: Vec<&str> = line.trim().split(';').collect();
    if f.len() < 10 || f[0] != "=" || f[2] != "IPv4" {
        return None;
    }
    let txt = f[9];
    let field = |k: &str| -> Option<String> {
        let pat = format!("\"{k}=");
        let start = txt.find(&pat)? + pat.len();
        let rest = &txt[start..];
        let end = rest.find('"')?;
        Some(rest[..end].to_string())
    };
    Some(Nearby {
        key: field("key")?,
        name: field("name").unwrap_or_else(|| f[3].to_string()),
        port: f[8].parse().ok()?,
        secure: field("secure").as_deref() == Some("1"),
        host: f[6].to_string(),
        addrs: vec![format!("{}:{}", f[1], f[7])],
    })
}

/// Fold one interface's row into the per-key entry.
pub fn merge(rows: &mut BTreeMap<String, Nearby>, e: Nearby) {
    match rows.get_mut(&e.key) {
        Some(have) => {
            for a in e.addrs {
                if !have.addrs.contains(&a) {
                    have.addrs.push(a);
                }
            }
        }
        None => {
            rows.insert(e.key.clone(), e);
        }
    }
}

#[derive(Default)]
pub struct Discovery {
    browse: Mutex<Option<Child>>,
    publish: Mutex<Option<Child>>,
}

fn kill(slot: &Mutex<Option<Child>>) {
    if let Some(mut c) = slot.lock().unwrap().take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}

/// Start browsing. Idempotent; the rows arrive as `discovery:update` events.
#[tauri::command]
pub fn discovery_start(app: AppHandle, state: State<Discovery>) -> Result<(), String> {
    let mut guard = state.browse.lock().unwrap();
    if guard.is_some() {
        return Ok(());
    }
    let mut child = Command::new("avahi-browse")
        .args(["-rp", SERVICE])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("LAN discovery needs avahi-utils (avahi-browse): {e}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or("avahi-browse produced no stdout")?;
    let handle = app.clone();
    std::thread::spawn(move || {
        let mut rows: BTreeMap<String, Nearby> = BTreeMap::new();
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Some(entry) = parse_line(&line) {
                merge(&mut rows, entry);
                let list: Vec<Nearby> = rows.values().cloned().collect();
                let _ = handle.emit("discovery:update", list);
            }
        }
    });
    *guard = Some(child);
    Ok(())
}

#[tauri::command]
pub fn discovery_stop(state: State<Discovery>) {
    kill(&state.browse);
}

/// Advertise this machine's share so other instances list it without a key
/// being typed. One child per advertised share; `discovery_unpublish` ends it.
#[tauri::command]
pub fn discovery_publish(
    state: State<Discovery>,
    name: String,
    port: u16,
    key: String,
    secure: bool,
) -> Result<(), String> {
    kill(&state.publish);
    let child = Command::new("avahi-publish-service")
        .args([
            &name,
            SERVICE,
            &port.to_string(),
            &format!("key={key}"),
            &format!("secure={}", if secure { 1 } else { 0 }),
            &format!("name={name}"),
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("LAN discovery needs avahi-utils (avahi-publish-service): {e}"))?;
    *state.publish.lock().unwrap() = Some(child);
    Ok(())
}

#[tauri::command]
pub fn discovery_unpublish(state: State<Discovery>) {
    kill(&state.publish);
}

#[cfg(test)]
mod tests {
    use super::*;

    // Captured from a real `avahi-browse -rp _holesail._tcp` run (2026-12-13).
    const ROW: &str = "=;wlan0;IPv4;chethan-pc;_holesail._tcp;local;cachyos.local;192.168.29.123;4711;\"key=hs://s000abc123\" \"secure=1\" \"name=chethan-pc\"";

    #[test]
    fn parses_a_resolved_row() {
        let e = parse_line(ROW).expect("a resolved IPv4 row parses");
        assert_eq!(e.key, "hs://s000abc123");
        assert_eq!(e.name, "chethan-pc");
        assert_eq!(e.port, 4711);
        assert!(e.secure);
        assert_eq!(e.addrs, vec!["wlan0:192.168.29.123".to_string()]);
    }

    #[test]
    fn ignores_unresolved_and_ipv6_rows() {
        assert!(parse_line("+;wlan0;IPv4;chethan-pc;_holesail._tcp;local").is_none());
        let v6 = ROW.replace(";IPv4;", ";IPv6;");
        assert!(parse_line(&v6).is_none());
        // a record with no key is not ours
        assert!(parse_line(&ROW.replace("\"key=hs://s000abc123\" ", "")).is_none());
    }

    #[test]
    fn one_key_one_row_however_many_interfaces() {
        let mut rows = BTreeMap::new();
        merge(&mut rows, parse_line(ROW).unwrap());
        merge(&mut rows, parse_line(&ROW.replace("wlan0", "lo")).unwrap());
        merge(
            &mut rows,
            parse_line(&ROW.replace("wlan0", "tailscale0")).unwrap(),
        );
        assert_eq!(rows.len(), 1, "three interfaces, one service");
        assert_eq!(rows["hs://s000abc123"].addrs.len(), 3);
    }

    /// The real pipeline, end to end: publish with the exact argv
    /// `discovery_publish` uses, browse with the exact argv `discovery_start`
    /// uses, and parse what avahi actually prints. `#[ignore]` because CI has
    /// no avahi daemon; run it by hand after touching the wire format:
    ///   cargo test --manifest-path src-tauri/Cargo.toml -- --ignored
    #[test]
    #[ignore]
    fn live_avahi_roundtrip() {
        use std::process::Command;
        let key = "hs://s000livetest0000000000000000000000000000000000000000000000";
        let mut pub_child = Command::new("avahi-publish-service")
            .args([
                "holesail-livetest",
                SERVICE,
                "4711",
                &format!("key={key}"),
                "secure=1",
                "name=holesail-livetest",
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("avahi-publish-service must be installed for this test");
        std::thread::sleep(std::time::Duration::from_millis(1500));
        let out = Command::new("avahi-browse")
            .args(["-rtp", SERVICE])
            .output()
            .expect("avahi-browse must be installed for this test");
        let _ = pub_child.kill();
        let _ = pub_child.wait();
        let text = String::from_utf8_lossy(&out.stdout);
        let mut rows = BTreeMap::new();
        for line in text.lines() {
            if let Some(e) = parse_line(line) {
                merge(&mut rows, e);
            }
        }
        let hit = rows.get(key).expect("the published service is discovered");
        assert_eq!(hit.port, 4711);
        assert!(hit.secure);
        assert!(!hit.addrs.is_empty(), "at least one interface address");
    }
}
