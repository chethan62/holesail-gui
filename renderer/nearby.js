/* nearby.js — "Nearby": shares advertised on this WiFi, found over mDNS by the
   host (src-tauri/src/discovery.rs). Depends on ui + bridge only.

   The host emits `discovery:update` with the whole deduped list on every new
   record, so this module never accumulates state of its own — a re-render is
   always the truth. */

import { $, el } from './ui.js'
import { discoveryStart, onDiscovery } from './bridge.js'

let rows = []

export async function initNearby() {
  const box = $('#nearby')
  if (!box) return
  try {
    await onDiscovery((list) => {
      rows = Array.isArray(list) ? list : []
      renderNearby()
    })
    await discoveryStart()
    renderNearby() // the empty state, until the first record arrives
  } catch (err) {
    // No avahi (Windows, a stripped Linux) is not an error the user must act
    // on — the manual hs:// path still works.
    box.replaceChildren(
      el('p', 'hint', '', 'LAN discovery unavailable: ' + err.message)
    )
  }
}

export function renderNearby() {
  const box = $('#nearby')
  if (!box) return
  box.replaceChildren()
  if (rows.length === 0) {
    box.append(el('p', 'hint', '', 'No shares found on this network yet.'))
    return
  }
  for (const r of rows) {
    const row = el('div', 'nearby-row')
    row.append(el('span', 'nearby-name', '', r.name))
    row.append(el('code', 'nearby-key', '', r.key.slice(0, 14) + '…'))
    const go = el('button', 'copy', '', 'Connect')
    go.type = 'button'
    go.title = 'Fill the connection string and connect'
    go.addEventListener('click', () => {
      $('#connect-key').value = r.key
      $('#connect-form').requestSubmit()
    })
    row.append(go)
    box.append(row)
  }
}
