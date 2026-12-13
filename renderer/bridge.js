/* renderer/bridge.js — Tauri bridge.
   Uses window.__TAURI__ (enabled via "withGlobalTauri": true in tauri.conf.json),
   so no bundler / npm runtime deps are needed. */

'use strict'

// RPC with an optional per-call timeout override. Default 30s (a hung
// worker surfaces fast); session-start calls (server:start, client:connect)
// pass 90s because cold DHT bootstrap genuinely takes that long.
// NOTE: Tauri v2's invoke rejects with the RAW error string (no .message),
// so every rejection is normalized to a real Error here — callers can
// rely on err.message (verified 2026-08-13: UI logged "Failed to share
// folder: undefined" without this). Shared by rpc() and all saved-* calls.
async function invokeWrapped(method, args) {
  try {
    return await window.__TAURI__.core.invoke(method, args)
  } catch (err) {
    throw new Error(
      typeof err === 'string' ? err : (err && err.message) || String(err)
    )
  }
}

export async function rpc(method, params, timeoutMs) {
  return await invokeWrapped('rpc', { method, params, timeoutMs })
}

export async function workerDiagnostics() {
  return await window.__TAURI__.core.invoke('worker_diagnostics')
}

/// Local TCP ports something is listening on (port + owning process name),
/// for the "which port is my app on?" hint on the share form. Returns [] when
/// the OS cannot tell us — a suggestion, never an error.
export async function listeningPorts() {
  return await invokeWrapped('listening_ports')
}

export async function workerRestart() {
  return await window.__TAURI__.core.invoke('worker_restart')
}

export async function workerRetrySpawn() {
  return await window.__TAURI__.core.invoke('retry_spawn_worker')
}

export async function takePendingDeepLinks() {
  return await window.__TAURI__.core.invoke('take_pending_deep_links')
}

export async function versionInfo() {
  return await window.__TAURI__.core.invoke('version_info')
}

export async function lanAddress() {
  return await window.__TAURI__.core.invoke('lan_address')
}

export async function homeDir() {
  return await window.__TAURI__.core.invoke('home_dir')
}

export async function logAppend(line) {
  return await window.__TAURI__.core.invoke('log_append', { line })
}

// Small persisted settings blob (currently the all-tunnels speed limit) —
// held by Rust so the cap survives an app restart
export async function settingsGet() {
  return await invokeWrapped('settings_get')
}
export async function settingsSet(value) {
  return await invokeWrapped('settings_set', { value })
}

// saved tunnels (temp/permanent) — persisted by the Rust backend
async function invokeErr(method, args) {
  return await invokeWrapped(method, args)
}
export async function savedList() {
  return await invokeErr('saved_list')
}
export async function savedSave(tunnel) {
  return await invokeErr('saved_save', { tunnel })
}
export async function savedDelete(id) {
  return await invokeErr('saved_delete', { id })
}
export async function savedDuplicate(id) {
  return await invokeErr('saved_duplicate', { id })
}
export async function savedExport() {
  return await invokeErr('saved_export')
}
export async function savedImport(json) {
  return await invokeErr('saved_import', { json })
}

// recent keys — held by the Rust backend (OS keychain on desktop, 0600 file
// on Android); the renderer keeps only an in-memory copy
export async function recentList() {
  return await window.__TAURI__.core.invoke('recent_list')
}
export async function recentAdd(label) {
  return await window.__TAURI__.core.invoke('recent_add', { label })
}
export async function recentClear() {
  return await window.__TAURI__.core.invoke('recent_clear')
}

export async function onAppEvent(callback) {
  return await window.__TAURI__.event.listen('app:event', (event) =>
    callback(event.payload)
  )
}

export async function onEvent(callback) {
  return await window.__TAURI__.event.listen('worker:event', (event) =>
    callback(event.payload)
  )
}

/* LAN discovery ("Nearby"). The host runs avahi-browse/avahi-publish-service —
   the worker cannot, it has no child_process under Bare. */
export async function discoveryStart() {
  return await invokeWrapped('discovery_start')
}
export async function discoveryStop() {
  return await window.__TAURI__.core.invoke('discovery_stop')
}
export async function discoveryPublish(name, port, key, secure) {
  return await invokeWrapped('discovery_publish', { name, port, key, secure })
}
export async function discoveryUnpublish() {
  return await window.__TAURI__.core.invoke('discovery_unpublish')
}
export async function onDiscovery(callback) {
  return await window.__TAURI__.event.listen('discovery:update', (event) =>
    callback(event.payload)
  )
}
