/* update-manifest.test.js — the manifest the updater actually reads.
 *
 * The bug this guards: v0.15.8 shipped a "darwin-universal" key, but
 * tauri-plugin-updater asks for "{os}-{arch}" with arch in x86_64/aarch64/
 * i686/armv7/riscv64 — there is no "universal" key, so macOS silently saw no
 * update. The script is run for real here, against the real artifact names,
 * with a stub signer standing in for the private key, so a key no client can
 * request fails the suite instead of the release.
 *
 * Also pinned: only the three artifacts the updater can apply get an entry
 * (rpm/deb/exe/flatpak/apk cannot be installed by it), and a missing key
 * skips the manifest instead of writing a half-signed one.
 */

const assert = require('assert')
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const SCRIPT = path.join(__dirname, '..', 'scripts', 'update-manifest.mjs')
const SIG =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVSQVVhV2hwVWk3RFljbEkzSzNSazJQV1gwclgzd3J0VGk4alMrNVNTUkdhaFlRZlBHd2NHVXE='
const BASE =
  'https://github.com/chethan62/holesail-gui/releases/download/v0.15.8'

// Real release asset names. The first three are updater targets; the rest are
// installers the updater cannot apply and must never appear in the manifest.
const ARTIFACTS = [
  'holesail-gui_0.15.8_aarch64.dmg',
  'holesail-gui_0.15.8_amd64.AppImage',
  'holesail-gui_0.15.8_x64_en-US.msi',
  'holesail-gui_0.15.8_amd64.deb',
  'holesail-gui-0.15.8-1.x86_64.rpm',
  'holesail-gui_0.15.8_x64-setup.exe',
  'holesail-gui.flatpak',
  'app-universal-debug.apk'
]

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'holesail-manifest-'))
const bin = path.join(tmp, 'bin')
const art = path.join(tmp, 'art')
const keyfile = path.join(tmp, 'key')
fs.mkdirSync(bin)
fs.mkdirSync(art)
fs.writeFileSync(
  path.join(bin, 'npx'),
  `#!/bin/sh\ncat <<'EOF'\nPublic signature:\n${SIG}\n\nMake sure to include the signature in your update manifest.\nEOF\n`,
  { mode: 0o755 }
)
for (const f of ARTIFACTS) fs.writeFileSync(path.join(art, f), 'x')
fs.writeFileSync(keyfile, 'x')

const run = (args) =>
  spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }
  })

let failed = 0
const check = (name, fn) => {
  try {
    fn()
    console.log(`  ok   ${name}`)
  } catch (e) {
    failed++
    console.log(`  FAIL ${name}\n       ${e.message.split('\n')[0]}`)
  }
}

;(() => {
  const r = run([art, 'v0.15.8', '--key', keyfile])

  // A missing manifest must fail the checks, not crash the suite.
  const platforms = () => {
    const p = path.join(art, 'latest.json')
    assert.ok(fs.existsSync(p), 'no latest.json was written')
    return JSON.parse(fs.readFileSync(p, 'utf8')).platforms
  }

  check('the script succeeds', () => assert.strictEqual(r.status, 0, r.stderr))

  check('every key is one a client can ask for', () =>
    assert.deepStrictEqual(Object.keys(platforms()).sort(), [
      'darwin-aarch64',
      'linux-x86_64',
      'windows-x86_64'
    ])
  )

  check('the dmg is labelled by its real arch, not universal', () => {
    const p = platforms()
    assert.ok(!Object.keys(p).some((k) => k.includes('universal')))
    assert.ok(
      p['darwin-aarch64'].url.endsWith('holesail-gui_0.15.8_aarch64.dmg')
    )
  })

  check('installers the updater cannot apply stay out', () => {
    const urls = Object.values(platforms()).map((p) => p.url)
    for (const bad of ['.deb', '.rpm', '.exe', '.flatpak', '.apk'])
      assert.ok(!urls.some((u) => u.endsWith(bad)), `manifest lists a ${bad}`)
  })

  check('each entry carries the signature and a tag-pinned url', () => {
    for (const [k, v] of Object.entries(platforms())) {
      assert.strictEqual(v.signature, SIG, k)
      assert.ok(v.url.startsWith(`${BASE}/`), `${k}: ${v.url}`)
    }
  })

  check('no signing key writes no manifest', () => {
    const bare = path.join(tmp, 'bare')
    fs.mkdirSync(bare)
    fs.copyFileSync(
      path.join(art, 'holesail-gui_0.15.8_amd64.AppImage'),
      path.join(bare, 'holesail-gui_0.15.8_amd64.AppImage')
    )
    const res = run([bare, 'v0.15.8'])
    assert.strictEqual(res.status, 0, res.stderr)
    assert.ok(!fs.existsSync(path.join(bare, 'latest.json')))
  })

  check('a tag that is not v<version> is refused', () =>
    assert.strictEqual(run([art, '0.15.8', '--key', keyfile]).status, 2)
  )

  fs.rmSync(tmp, { recursive: true, force: true })
  console.log(
    failed
      ? `\nupdate-manifest: ${failed} FAILED ❌\n`
      : '\nupdate-manifest: PASS ✅\n'
  )
  process.exit(failed ? 1 : 0)
})()
