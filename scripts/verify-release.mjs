#!/usr/bin/env node
/* global fetch */
/* verify-release.mjs — check a published release the way an installed client does.
 *
 * The chain: latest.json (version + platform keys) -> asset URL -> minisign
 * signature against the pubkey compiled into the app (tauri.conf.json).
 *
 * A platform key the updater never asks for is a silent "no update" — that is
 * what shipped in v0.15.8 as darwin-universal, so this fails on any key
 * outside {os}-{arch} with arch in x86_64/aarch64/i686/armv7/riscv64.
 *
 * Usage: node scripts/verify-release.mjs v0.15.9
 */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const REPO = 'chethan62/holesail-gui'
const REQUESTABLE =
  /^(darwin|linux|windows)-(x86_64|aarch64|i686|armv7|riscv64)$/

const tag = process.argv[2]
if (!/^v\d/.test(tag || '')) {
  console.error('usage: verify-release.mjs <vX.Y.Z>')
  process.exit(2)
}

let failed = 0
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`)
  else {
    failed++
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}

const minisign = ['minisign', '/usr/sbin/minisign', '/usr/bin/minisign'].find(
  (p) => spawnSync(p, ['-v'], { encoding: 'utf8' }).status === 0
)

const conf = JSON.parse(
  readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url))
)
const base = `https://github.com/${REPO}/releases/download/${tag}`
const res0 = await fetch(`${base}/latest.json`)
if (!res0.ok) {
  console.error(
    `verify-release: no latest.json for ${tag} (HTTP ${res0.status})`
  )
  process.exit(1)
}
const man = await res0.json()
const keys = Object.keys(man.platforms).sort()

check(`manifest version is ${tag}`, man.version === tag.slice(1), man.version)
check(
  'every platform key is one a client can ask for',
  keys.every((k) => REQUESTABLE.test(k)),
  keys.join(', ')
)
check(
  'no universal key (the updater never asks for one)',
  !keys.some((k) => k.includes('universal'))
)

const dir = mkdtempSync(join(tmpdir(), 'hs-verify-'))
writeFileSync(
  join(dir, 'updater.pub'),
  Buffer.from(conf.plugins.updater.pubkey, 'base64')
)

for (const [k, v] of Object.entries(man.platforms)) {
  const res = await fetch(v.url, { method: 'HEAD' })
  check(
    `${k}: ${v.url.split('/').pop()} reachable`,
    res.status === 200,
    `HTTP ${res.status}`
  )
  if (!minisign) {
    console.log(`  skip ${k}: signature (minisign not installed)`)
    continue
  }
  const file = join(dir, `${k}.asset`)
  writeFileSync(file, Buffer.from(await (await fetch(v.url)).arrayBuffer()))
  writeFileSync(join(dir, `${k}.minisig`), Buffer.from(v.signature, 'base64'))
  const r = spawnSync(
    minisign,
    [
      '-Vm',
      file,
      '-p',
      join(dir, 'updater.pub'),
      '-x',
      join(dir, `${k}.minisig`)
    ],
    { encoding: 'utf8' }
  )
  check(
    `${k}: signature verifies`,
    r.status === 0,
    (r.stderr || '').trim().split('\n')[0]
  )
}

console.log(
  failed
    ? `\nverify-release: ${failed} FAILED ❌\n`
    : '\nverify-release: PASS ✅\n'
)
process.exit(failed ? 1 : 0)
