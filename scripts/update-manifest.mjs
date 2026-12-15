#!/usr/bin/env node
/* update-manifest.mjs — build latest.json (tauri-plugin-updater manifest) +
 * .sig files for a release's artifacts, for upload alongside the release.
 *
 * Usage: node scripts/update-manifest.mjs <artifacts-dir> <tag> [--key <keyfile>]
 *
 * The tag must be v<version> (e.g. v0.2.1) — it builds the download URLs
 * from the GitHub release asset convention:
 *   https://github.com/chethan62/holesail-gui/releases/download/<tag>/<asset>
 *
 * Without --key, the manifest is not written (signing key missing) and the
 * script exits 0 so CI can skip gracefully.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [dir, tag] = process.argv.slice(2)
const keyIdx = process.argv.indexOf('--key')
const key = keyIdx > -1 ? process.argv[keyIdx + 1] : null

if (!dir || !tag) {
  console.error(
    'usage: update-manifest.mjs <artifacts-dir> <vX.Y.Z> [--key <keyfile>]'
  )
  process.exit(2)
}
if (!/^v\d/.test(tag)) {
  console.error(`tag must look like v0.2.1, got "${tag}"`)
  process.exit(2)
}
if (!existsSync(dir)) {
  console.error(`artifacts dir not found: ${dir}`)
  process.exit(2)
}
if (!key || !existsSync(key)) {
  console.log('no signing key — skipping update manifest')
  process.exit(0)
}

const version = tag.replace(/^v/, '')
const baseUrl = `https://github.com/chethan62/holesail-gui/releases/download/${tag}`
const files = readdirSync(dir).filter(
  (f) => !f.endsWith('.sig') && f !== 'latest.json'
)

// The updater looks up "{os}-{arch}" with arch in x86_64/aarch64/i686/armv7/
// riscv64 (tauri-plugin-updater get_urls) — there is no "universal" key, so a
// dmg must be labelled by its real arch. A universal dmg serves both arches.
const platformFor = (name) => {
  if (name.endsWith('.dmg')) {
    if (name.includes('aarch64')) return ['darwin-aarch64']
    if (name.includes('x86_64')) return ['darwin-x86_64']
    return ['darwin-aarch64', 'darwin-x86_64']
  }
  if (name.endsWith('.AppImage'))
    return [name.includes('aarch64') ? 'linux-aarch64' : 'linux-x86_64']
  if (name.endsWith('.msi')) return ['windows-x86_64']
  return []
}

const platformsObj = {}
let signed = 0
for (const f of files) {
  const ps = platformFor(f)
  if (!ps.length) continue
  const abs = join(dir, f)
  console.log(`signing ${f} -> ${ps.join(', ')}`)
  // The CLI's signer reads TAURI_SIGNING_PRIVATE_KEY from the env as an
  // inline --private-key — which CONFLICTS with -f/--private-key-path
  // (mutually exclusive args). CI exports that secret for the tauri-build
  // artifact signing; strip it here so the keyfile is used. The password
  // env must stay: the keyfile is password-protected.
  const signEnv = { ...process.env }
  delete signEnv.TAURI_SIGNING_PRIVATE_KEY
  const out = execFileSync('npx', ['tauri', 'signer', 'sign', '-f', key, abs], {
    encoding: 'utf8',
    env: signEnv
  })
  // tauri signer prints a human-readable block (paths, prose) around the
  // actual minisign signature. The updater verifies the `signature` field
  // with minisign, so it must contain ONLY the base64 block printed after
  // "Public signature:".
  const m = out.match(/Public signature:\n([\s\S]+?)\n\nMake sure to include/)
  if (!m) {
    console.error(`could not parse signature output for ${f}`)
    process.exit(1)
  }
  const sig = m[1].trim()
  writeFileSync(join(dir, `${f}.sig`), `${sig}\n`)
  for (const p of ps)
    platformsObj[p] = { signature: sig, url: `${baseUrl}/${f}` }
  signed++
}

// A key the client can never ask for is a silent "no update" — fail the release.
const REQUESTABLE =
  /^(darwin|linux|windows)-(x86_64|aarch64|i686|armv7|riscv64)$/
for (const k of Object.keys(platformsObj)) {
  if (!REQUESTABLE.test(k)) {
    console.error(`unrequestable platform key: ${k}`)
    process.exit(1)
  }
}

if (signed === 0) {
  console.log('no signable artifacts found')
  process.exit(1)
}

const manifest = {
  version,
  notes: `https://github.com/chethan62/holesail-gui/releases/tag/${tag}`,
  pub_date: new Date().toISOString(),
  platforms: platformsObj
}
writeFileSync(
  join(dir, 'latest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
)
console.log(`wrote latest.json (${signed} platform(s))`)
