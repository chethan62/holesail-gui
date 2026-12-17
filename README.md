# Holesail GUI

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![CI](https://github.com/chethan62/holesail-gui/actions/workflows/build.yml/badge.svg)](https://github.com/chethan62/holesail-gui/actions/workflows/build.yml)

A desktop GUI for [Holesail](https://github.com/holesail/holesail) — the peer-to-peer
TCP/UDP tunnel. Share any local port with the world, or connect to someone else's
tunnel, from a friendly window instead of the CLI.

Built with **Tauri v2** (Rust + system webview) and a **plain-Node service worker**. Packaged builds bundle the [Bare](https://github.com/holepunchto/bare) runtime, so end users don't need Node.js installed.

[![Latest release](https://img.shields.io/github/v/release/chethan62/holesail-gui?color=teal&label=release&sort=semver)](https://github.com/chethan62/holesail-gui/releases/latest)

**Contents:** [What is this?](#what-is-this-tool) · [Why a GUI?](#why-a-gui) · [Benefits](#benefits-tldr) · [Platforms](#platforms) · [Architecture](#architecture) · [Requirements](#requirements) · [Run](#run-development) · [Test](#test) · [Build](#build-a-release-bundle) · [Using the app](#using-the-app) · [Android](#android) · [Changelog](#changelog) · [Known issues](#known-issues--limitations) · [FAQ](#faq--details) · [Security](#security-notes) · [License](#license)

## What is this tool?

**Holesail GUI is a window over [holesail](https://github.com/holesail/holesail): a
peer-to-peer tunnel that exposes any local service (a web app, an API, a
game server, a NAS, anything on a TCP/UDP port) to other devices — over the
internet — without port forwarding, a static IP, or a middleman server.**

The phone in your pocket can reach your home PC's services from anywhere,
and your PC can reach services on your phone, through an encrypted
connection that goes directly peer-to-peer over the public HyperDHT
network.

## Why does this exist? (the problem it solves)

<details>
<summary>The three usual headaches</summary>

Exposing a local service to the internet usually means one of these
headaches:

- **Port forwarding** — requires router admin access, a public/static IP,
  and it punches a hole in your home network's firewall
- **CGNAT** — many ISPs (especially mobile and home fiber in some regions)
  don't give you a public IPv4 at all, so port forwarding is impossible
- **Tunneling services (ngrok/cloudflare tunnels)** — work, but route all
  your traffic through a third-party server, add latency, and put a
  single company between you and your data

holesail sidesteps all three: both ends connect _outward_ to the DHT
(no inbound ports, works behind any NAT), find each other by key, and
then talk directly peer-to-peer with end-to-end encryption. **No relay
server, no open firewall ports, no static IP.**

</details>

## Why a GUI?

<details>
<summary>What the GUI adds over the CLI</summary>

The CLI works, but tunnels are a _continuous_ thing, not a one-shot
command. The GUI adds what the terminal can't:

- **Permanent tunnels** — a fixed key that never changes and
  auto-restarts with the app, so your phone always knows where to find
  your PC
- **Saved connections** — one tap to reconnect to a key you use often
- **Background operation** — the app lives in the system tray; tunnels
  keep running when the window is closed (desktop) and survive device
  reboots (Android boot receiver, desktop login autostart)
- **A phone app** — the same codebase runs on Android, so a phone can be
  a tunnel _server_ too (e.g. share Termux/HTTP servers outward)

</details>

## Typical uses

<details>
<summary>Real-world scenarios</summary>

- Reach your home PC's apps (SearXNG, Jellyfin, dev servers) from your
  phone on mobile data
- Share a local dev server with a colleague — no ngrok, no deploy
- Access a service on your phone (e.g. an on-device web server) from
  your PC
- A private, key-based alternative to exposing services — nobody can
  connect without the connection string

</details>

## Benefits (TL;DR)

<details>
<summary>Why use this over the alternatives</summary>

- **No server in the middle** — traffic isn't routed through a third-party relay you have to trust (ngrok/cloudflare-style); it rides the public HyperDHT
- **No router access, no static IP, no port forwarding** — works behind CGNAT and any NAT
- **End-to-end encrypted** in secure mode (`hs://s000…`); the key _is_ the address — nobody can connect without it
- **Zero-config for end users** — packaged builds bundle the Bare runtime, no Node.js install
- **Permanent tunnels with fixed keys** — set once, auto-restart on app launch, login, and device boot
- **One codebase, four platforms** — Linux/Windows/macOS desktop + Android phone (phone can be a tunnel _server_ too)
- **Private-by-default UI** — keys in the OS keychain, sandboxed renderer, no telemetry

</details>

## Platforms

| Platform    | Status                                      | Deliverables                                                        |
| ----------- | ------------------------------------------- | ------------------------------------------------------------------- |
| **Linux**   | ✅ fully working                            | `.deb`, `.rpm`, `.AppImage`, pacman, `.flatpak`                     |
| **Windows** | ✅ builds + boots its packaged worker in CI | `.msi`, `.exe` (NSIS) — bare runtime bundled, no Node needed        |
| **Android** | ✅ backend works (bare runtime) — arm64 APK | debug APK — worker + runtime checked in CI, see [Android](#android) |
| **macOS**   | ✅ builds + boots its packaged worker in CI | `.dmg`/`.app` — bare runtime bundled, no Node needed                |

Every platform ships a flatpak bundle from CI alongside the desktop installers; see [Build a release bundle](#build-a-release-bundle).

All four targets are built automatically by the GitHub Actions workflow in
`.github/workflows/build.yml` (artifacts on every push / `workflow_dispatch`),
and the Linux, Windows and macOS jobs also **boot the worker they packaged**
under the runtime they bundled — that check is what found the macOS bundles
dying at startup, so it stays strict. None of them _launch the app_ on real
hardware: the GUI has only been exercised on Linux here. macOS builds are
ad-hoc signed but **not notarized**, so the first launch is a Gatekeeper prompt
you allow under System Settings → Privacy & Security (the old
right-click → Open bypass was removed in Sequoia). Note the signature is not
optional on Apple Silicon: an unsigned `.app` is reported as _damaged_ with no
way to allow it. The flatpak job builds the GNOME-platform bundle in CI too (artifacts on
every push; verified release flow ships it with releases).

The renderer runs in the platform's webview, and the Linux build carries its own
engine rather than using the system's — so which CSS/JS features actually work is
a measured question, answered in **[docs/ui-support.md](docs/ui-support.md)**
(shipped WebKitGTK 2.50.4, feature by feature).

## Architecture

The layer map and the **invariants that must not break** — each one with the test
that enforces it — live in **[docs/architecture.md](docs/architecture.md)**: the
runtime seam, the wire shape, the two hand-maintained method lists, the respawn
ladder. The short version follows.

<details>
<summary>How the pieces fit</summary>

```
┌──────────────────────────┐        ┌──────────────────────────────┐
│  Webview (renderer/)     │  IPC   │  Rust backend (src-tauri/)   │
│  HTML/CSS/JS UI          │ ─────▶ │  tauri commands + events     │
└──────────────────────────┘        └──────────────┬───────────────┘
                                                   │ stdio JSON-RPC
                                    ┌──────────────▼───────────────┐
                                    │ service-worker.js (plain JS, │
                                    │ Node or Bare — NOT Electron) │
                                    │  └── holesail npm package    │
                                    └──────────────────────────────┘
```

Why a separate worker process? `holesail` depends on native addons
(`sodium-native`, `udx-native`) that are prebuilt per-runtime-ABI. Running them
inside a webview/Electron process breaks on ABI mismatch. The worker runs
under its own process (Node in dev, the bundled **Bare** runtime in packaged
builds — see below), so the addons load as-is; the Rust backend only proxies
JSON-RPC over stdio.

**The tunnel engine is this repo's own** (`worker/engine/hs.js`): the holesail
protocol — HyperDHT transport, `hs://` keys, the shared-identity firewall, the
mutable DHT record — implemented directly over `hyperdht` (MIT), `z32` (MIT) and
`@holesail/hyper-cmd-lib-net` (Apache-2.0) for the TCP/UDP piping. The AGPL-3.0
`holesail` package it replaced is gone from the dependency tree, so the shipped
payload now carries no copyleft code at all ([License](#license)). Interop was
proven before the swap, not after: a spike ran the new engine against the real
holesail in both directions, TCP and UDP, byte-exact — 7/7 cases — and the DHT
suite and `npm run test:bare` have driven every app path through it since.

A second engine was measured here and **not** shipped: [iroh](https://iroh.computer),
QUIC with hole-punching and relay fallback, MIT/Apache-2.0. It could never ship
from this repo — `@number0/iroh` ships NAPI-RS prebuilds needing Node >= 20.3,
while the packaged worker runs under Bare, which loads only its own addon ABI —
so it became its own project: **github.com/chethan62/iroh-tunnel**, taking the
UDP datagram work, the reachability probe and its tests with it.

The measurements that decided that are worth keeping (one machine, same bench,
both ends in separate processes):

|                              | upload    | download  | 20 sockets at once  |
| ---------------------------- | --------- | --------- | ------------------- |
| holesail                     | 28.9 MB/s | 30.8 MB/s | 20/20 in 3.6 s      |
| iroh (`@number0/iroh` 1.1.0) | 4.1 MB/s  | 4.1 MB/s  | 20/20 in **0.09 s** |

iroh wins connection setup by ~40x and carries datagrams natively, but every
payload byte crosses its JS boundary as a plain `Array` (not a typed array),
capping a JS host at ~4 MB/s whatever the chunk size — the analysis is in the
other project's README. For a GUI whose main job is moving files, ~7x slower
bulk transfer was the deciding factor, and the licence question it was built to
answer is a decision about this repo, not a second engine.

</details>

## Requirements

<details>
<summary>Dev + end-user needs</summary>

- **Node.js 18+** (`node` on PATH) — for development (`npm run dev`) on every
  platform. Packaged installers for **all four targets** (Linux, Windows,
  macOS, Android) embed the **Bare** runtime instead, so end users don't need
  Node.js installed at all — see [Build a release bundle](#build-a-release-bundle).
- Rust toolchain (`cargo`) for Tauri
- Linux: `webkit2gtk-4.1` + `gtk3` dev packages (Tauri prerequisites;
  see [Tauri docs](https://v2.tauri.app/start/prerequisites/))

</details>

## Run (development)

```bash
npm install          # installs holesail (worker dep) + @tauri-apps/cli
npm run dev          # tauri dev — builds the Rust backend and opens the window
```

## Test

```bash
npm test             # E2E: spawns the real service worker, starts a server on
                     # the DHT, connects a client, stops both, asserts protocol
npm run gate         # the whole pre-push gate in CI's order, fail-fast:
                     # format + lint + node/bare suites + rustfmt + clippy
                     # + cargo test (add scripts/ci-ui-smoke.py by hand when
                     # renderer files changed — it needs a built binary)
```

The test talks to the exact same `service-worker.js` the GUI uses, so a green
`npm test` verifies the full backend chain (validation → holesail → hyperdht →
real tunnel). The suite is engine-agnostic now — the only axis left is the
runtime, which genuinely changes behaviour (the UDP datagram ceiling and the RSS
reading: see §16 and §20), and §22 (the iroh engine's key parser) went with that
engine, so the section numbering has a gap. `npm run test:bare` is the leg that
runs the worker under the runtime a PACKAGED build uses — the only local check
that sees a Node-only global. CI runs both legs.

`scripts/apk-icon-check.py` guards the launcher art. It compares every layer the
launcher can draw (`ic_launcher_foreground`, which is what a modern launcher
paints through `mipmap-anydpi-v26`; the flat `ic_launcher`; and
`ic_launcher_round`) at every density inside the built APK against
`src-tauri/icons/android`. Byte comparison is impossible — aapt2 re-encodes the
PNGs — so it compares the art and lets a threshold decide (a correct APK scores
0.00, an oversized overlay scores ~24 against a threshold of 12). The android CI
job runs it on every build, after `--self-test`, which synthesises one correct
APK and one with an oversized foreground and requires exit 0 and exit 1 from
them: this checker's own failure mode is silently reporting `ok`, which is how an
oversized foreground reached v0.12.2.

```bash
python3 scripts/apk-icon-check.py --self-test                   # can the check fail? must pass
python3 scripts/apk-icon-check.py <apk> src-tauri/icons/android  # does this APK carry our art?
```

`scripts/licence-check.py` audits what a shipped payload actually contains: it
walks the bundled `node_modules`, prints every licence it finds, and fails if any
package declares a copyleft licence at all — a licence text beside it is no
longer an excuse, because since the engine migration the payload is
MIT/Apache-only by construction. An unrecognised or absent licence fails the run
too, rather than passing silently, because that is how this README's permissive
claim could have been false without anyone noticing. It reads an extracted
payload, an AppImage, a `.deb` or an `.apk` directly, needs nothing but the
standard library, and its `--self-test` requires exit 0 for a permissive tree and
exit 1 for each of three broken ones. CI runs it on every build: on the deb and
AppImage in the linux job, and on the APK's own prepared tree in the android job,
which the other two never covered.

```bash
python3 scripts/licence-check.py --self-test    # can the check fail? must pass
python3 scripts/licence-check.py --vendored     # the hand-vendored renderer JS matches its pins
python3 scripts/licence-check.py <deb|AppImage|apk|dist-resources-dir>
```

`--vendored` covers the one gap the payload walk cannot: `renderer/vendor/` holds
JavaScript that is not an npm package, so nothing inside an inventory sees it.
The sha256 in `renderer/vendor/README.md` is the pin, and CI fails on a mismatch.

## Build a release bundle

<details>
<summary>Linux (.deb/.rpm/AppImage/pacman/Flatpak)</summary>

```bash
npm run build        # prepares resources, then tauri build (deb + rpm + AppImage on Linux)
```

`build` first runs `scripts/prepare-resources.mjs`, which assembles a lean
`dist-resources/` folder (the Node service worker + a **production-only**
`node_modules` with `holesail` and its native addons, pruned to the current
platform's prebuilds, ~38 MB) and then bundles it into the installers:

- **Linux:** `.deb` and `.rpm` put the binary in `/usr/bin` and the resources in
  `/usr/lib/holesail-gui/` — `find_worker` resolves them via `resource_dir()`.
  The AppImage target needs FUSE; on FUSE-less machines (containers/CI) and on
  distros whose newer toolchain trips linuxdeploy's bundled `strip`
  (`.relr.dyn` errors), build it with:

  ```bash
  NO_STRIP=1 APPIMAGE_EXTRACT_AND_RUN=1 npx tauri build --bundles appimage
  ```

  Or skip it entirely with `npx tauri build --bundles deb,rpm`.

**Arch Linux (pacman)** — verified build in `packaging/arch/`:

```bash
./packaging/arch/build.sh        # -> packaging/arch/holesail-gui-<ver>-1-x86_64.pkg.tar.zst
sudo pacman -U packaging/arch/holesail-gui-*.pkg.tar.zst
```

Installs the binary + worker + `node_modules` into `/usr/lib/holesail-gui/` with
a launcher at `/usr/bin/holesail-gui` (binary and resources in the same dir, so
Tauri's `resource_dir()` resolves without bundler patching).

**Flatpak** — manifest in `packaging/flatpak/` (built on the GNOME platform,
which ships WebKitGTK 4.1 — the freedesktop `webkit2gtk-4.1` extension does
not exist on flathub). The manifest builds `libayatana-appindicator` from
source (intltool → libdbusmenu → ayatana-ido → libayatana-indicator →
appindicator 0.5.94, the flathub shared-modules recipe) because the GNOME
runtime does not ship the tray library and the app panics without it:

```bash
flatpak install flathub org.gnome.Platform//47 org.gnome.Sdk//47
./packaging/flatpak/build.sh     # builds + installs io.holesail.gui (user)
flatpak run io.holesail.gui
```

> The flatpak job builds this bundle in CI (GNOME Platform//47) and ships it
> with releases; the build.sh flow above is for local/manual builds. Runtime
> behavior on real desktops is still being validated.

</details>

<details>
<summary>macOS / Windows</summary>

- **macOS / Windows:** `npm run build` produces `.dmg`/`.app` and `.msi`/`.exe`
  respectively with the same resource layout — `tauri.macos.conf.json` and
  `tauri.windows.conf.json` bundle the platform's `bare`/`bare.exe` binary as
  a resource alongside the pruned `node_modules`.

**Packaged-app requirements:** every platform's installer bundles the
**Bare runtime** (same engine used for Android) instead of relying on system
Node — `worker_command()` in `src-tauri/src/lib.rs` prefers the bundled
`bare`/`bare.exe` next to `service-worker.js` and only falls back to spawning
`node` from PATH when that bundle is missing (e.g. an unpackaged dev
checkout, or a build produced without `--bare`). End users on Linux, Windows,
macOS, and Android do not need Node.js installed. macOS bundling is
CI-verified but not yet confirmed on real Apple hardware.

</details>

## Using the app

<details>
<summary>Share, connect, saved tunnels, deep links, tray</summary>

**Share a port** — pick a local port (e.g. 3000), optionally a custom 32+ hex char key,
toggle private/public. A session card appears with the `hs://s000…` connection
string — hit **Copy invite link** and send it to whoever needs access. Server cards also show
a **Copy LAN URL** row (`http://<lan-ip>:<port>`) — a phone on the _same network_
can reach the service directly, no DHT involved.

**Share a folder** — its own tab: drop a folder from your file manager (or type
its path) and get an invite link for it, with no port to pick. The form is the
first thing on the tab, so it is reachable without scrolling past the port form.
The link carries its own login: the receiver's **Copy URL** hands their browser a
URL that authenticates on arrival, so nobody has to guess a username or retype a
password at a prompt. The card shows the pair in use (the username is the file
server's fixed `admin`) and copies the password for hand-entry. Its card also
shows a **Copy LAN URL** row, so a phone on the same network can open the folder
without the DHT at all (the share binds all interfaces; the password still
applies). Because the credentials travel in the link, **an invite link grants
folder access** — send it the way you would send a password.

**Connect** — paste the link you were sent (`hs://s000…` private, `hs://0000…`
public; which one it is gets detected for you). The tunnel is exposed on your
localhost port.

Sessions can be paused/resumed/stopped; the event log at the bottom shows what the worker is doing.

**Speed limits** — every form (Share a port, Share a folder, Connect) takes an optional
**Speed limit (KB/s)** for that one tunnel, and the Sessions header has a **Total
speed limit** that shapes _all_ tunnels together (one shared budget, so five
busy tunnels can't add up to five times the rate you allowed). Both are live:
change or clear them while tunnels run. The total is remembered across restarts
— permanent tunnels restart on their own, so a link you deliberately capped
doesn't come back uncapped. A cap can't slow a sender that ignores
backpressure; the worker bounds a tunnel's backlog at 16 MB and stops that one
tunnel with a clear error instead of buffering the burst into RAM.

**Temporary vs Permanent** — the Tunnel type selector on the Share a port tab chooses
between a one-off key (new random key each start) and a **permanent** tunnel:
fixed key, named, saved, and auto-restarted whenever the app (re)starts.
Connect has a matching **Save this connection** checkbox for keys you use often.

**Saved tab** — every permanent tunnel and saved connection is listed here with
Start/Stop, an Auto-start toggle, Rename, Duplicate, Export (to clipboard) and
Delete (two-tap confirm). **Import** merges exported JSON back in. On desktop,
Auto-start tunnels also enable login autostart, so they survive PC reboots; on
Android, a boot receiver restores them after device reboots.

**Deep links (`hs://`)** — clicking a connection string link (or running `xdg-open "hs://…"`) opens the app with the Connect form pre-filled, even if it was hidden in the tray. The app registers itself as the handler for the `hs://` scheme on Linux/Windows at first run; on Android, the scheme is baked into the APK manifest. A second app launch while one is running routes to the existing instance instead of duplicating.

**System tray** — closing the window hides the app (tunnels keep running) and a tray icon appears with _Show / Stop all tunnels / Quit_. Quit from the tray is the only way to fully exit while tunnels are active.

</details>

## Android

<details>
<summary>APK build</summary>

An Android project is scaffolded with `tauri android init` (already done — see
`src-tauri/gen/android/`, regenerated on demand; the mobile capability lives in
`src-tauri/capabilities/mobile.json`).

**Invites open the app.** The built APK carries a `VIEW`/`BROWSABLE` intent
filter for `hs://`, merged in by the Tauri deep-link plugin, so tapping an invite
hands it to the app exactly as the desktop's deep-link handler does. Do not
verify that with `strings` on the binary manifest — its string pool holds `hs`
either way; parse the element tree.

**Build an APK** (on a machine with Android Studio / the SDK+NDK):

```bash
rustup target add aarch64-linux-android # or all four ABIs
ANDROID_HOME=$HOME/Android/Sdk npm run build:android   # prepare bundle + glue + build
# or step by step:
node scripts/prepare-resources.mjs --bare --target android-arm64 --out dist-resources-android
node scripts/android-glue.mjs
ANDROID_HOME=$HOME/Android/Sdk npx tauri android build --apk --debug
```

**How the backend works on Android.** The worker is the exact same
`service-worker.js`, but instead of the system `node` binary it runs under
**Bare**, holepunch's JS runtime (the same one upstream holesail uses for its
own Android build):

1. `prepare-resources.mjs --bare --target android-arm64` assembles
   `dist-resources-android/`: the worker + a production `node_modules` pruned
   to the `android-arm64` `.bare` prebuilds of `sodium-native`/`udx-native`,
   plus the prebuilt `bare` runtime binary (fetched from the
   `bare-runtime-android-arm64` npm package — no cross-compiling needed).
2. `scripts/android-glue.mjs` wires everything into the generated project:
   - copies the bundle into the APK assets (`app/src/main/assets/bare/`) and
     injects `BareAssets.kt`, a small Kotlin extractor that copies the assets
     into `filesDir/bare` on first launch (Android assets are not real
     filesystem paths);
   - ships `bare` as a jniLibs library (`libholesail_bare.so`) — SELinux
     forbids apps (targetSdk ≥ 26) from exec'ing files in their own data dir,
     but _does_ allow exec of the extracted APK lib dir (`apk_data_file`);
   - bundles `libc++_shared.so` (the `udx-native` addon links the C++ STL,
     which is not present on Android 10+) and forces
     `extractNativeLibs="true"` so those files land on disk at install.
3. In Rust, `worker_command()` under `cfg(target_os = "android")` locates the
   native lib dir via `/proc/self/maps`, spawns
   `<libdir>/libholesail_bare.so service-worker.js` with `LD_LIBRARY_PATH`
   pointing at the bundle — same JSON-RPC over stdio, same protocol, same UI.
   If the bundle is missing the app still renders with a "worker offline"
   banner instead of crashing.
4. A tiny foreground service (`HoleService`, injected by the glue) keeps the
   app process — and therefore the worker — alive when the app is
   backgrounded; without it Android freezes backgrounded apps and silently
   kills active tunnels. The service is started while the UI is visible,
   stopped when the task is swiped away, and shows a low-importance
   "Tunnel worker active" notification (notification permission is requested
   on Android 13+).

`npm test` runs the protocol test under node; `npm run test:bare` runs the
same test suite against a linux-x64 bare bundle, verifying the whole chain
(worker → holesail → addons → real DHT tunnel) on the bare runtime.

**Verified end-to-end on an emulator** (x86_64, API 35) **and on real arm64
hardware** (OnePlus 13R): the app spawns the bare worker, the UI shows
"worker online", server sessions started from the app's own UI are reachable
from a desktop client over the public DHT, and data sent through the tunnel
arrives on the device — in both directions.

> The SDK installed in this repo's sandbox lives at
> `/home/chethan/.reasonix/global-workspace/android-sdk` (not in `$HOME`,
> which is read-only). `ANDROID_USER_HOME` must also point at a writable dir
> or `sdkmanager`/gradle will fail.

</details>

## Changelog

<details id="v0.15.11" open>
<summary><b>v0.15.11</b> — a sharp icon at every size the desktop asks for</summary>

- **Every installer now ships the full icon family** (16/20/22/24/32/48/64/96/
  128 plus 256): the panel asks the icon theme for 22 px, and with only
  32/128/256 available KDE downscaled 32 to fit — so the window's title-bar
  icon read as a blurry blob next to the crisp logo in the header. That gap
  was in the deb, AppImage, Flatpak and Arch payloads and in the install
  script; all of them now install the same set, and the CI icon check compares
  every size against `src-tauri/icons`.
- No behaviour change: the app is the same build as 0.15.10 with the icon set
  it should have had.

</details>

<details id="v0.15.10">
<summary><b>v0.15.10</b> — releases verify themselves before they count</summary>

- **The release job now checks its own output.** After publishing, it installs
  `minisign` and runs `scripts/verify-release.mjs` against the tag: manifest
  version, a platform key the updater actually asks for, every asset URL
  answering 200, and each signature verifying against the pubkey compiled into
  the app. A release a client cannot follow fails the job instead of shipping
  quietly — which is what `v0.15.8`'s `darwin-universal` did.
- `npm run verify-release -- v0.15.10` does the same check by hand.

</details>

<details id="v0.15.9">
<summary><b>v0.15.9</b> — macOS updates work again</summary>

- **The update manifest labelled the macOS build `darwin-universal`**, a key
  the updater never asks for — it requests `{os}-{arch}`, and there is no
  `universal` arch. macOS therefore saw no update at all, silently. The dmg is
  now published as `darwin-aarch64`, and the release script refuses to write
  any key a client cannot request.
- **v0.15.8's published manifest was repaired in place**, so an existing
  0.15.8 install can reach this release.
- A test now runs the manifest script over the real asset names, so this
  cannot regress quietly.

</details>

<details id="v0.15.8">
<summary><b>v0.15.8</b> — LAN-only shares, Nearby discovery, and two crashes a folder share could cause</summary>

- **v0.15.7 was tagged but never released.** Its release job never ran, so
  nothing reached users under that tag; the updater reads the published
  release, and there was none. This release carries it — the Windows build,
  `Reconnect`, and dead tunnels reporting instead of sitting on screen as
  `running` — plus everything below.
- **A folder share can now stay on the LAN.** `LAN only` on the Share-a-folder
  tab starts the same read-only file server on `0.0.0.0` and never constructs
  an engine: no DHT node, no key, no `hs://` link. The card shows the LAN
  address, drops the QR and the invite row, and offers Stop alone — pause is
  refused with a reason rather than reporting a state the server does not
  honour. Same random per-share password as before.
- **Nearby: shares on this WiFi, found without a key.** The Connect tab lists
  what mDNS advertises on the local network, and a share publishes itself on
  start and unpublishes on stop. Discovery runs in the host (`avahi-browse` /
  `avahi-publish-service`), not the worker — the worker has no `child_process`
  and Bare has none. No avahi (Windows, a stripped Linux) shows "LAN discovery
  unavailable" and the manual `hs://` path is untouched.
- **Two ways a folder share could take the whole app down.** A malformed
  escape (`GET /%`) threw inside the request listener, which is an
  unattributable `uncaughtException`: the worker exited and every tunnel with
  it. A zero-byte file computed `end = -1`, so the stream threw after the
  headers were out and the client saw a socket hang-up. Both answer properly
  now (400 and an empty 200), and the share sends `nosniff`.
- **Editing the UI no longer ships a stale binary.** `frontendDist` is baked in
  at compile time and `build.rs` did not watch it, so a plain `cargo build`
  after a renderer change served the old UI — measured: the binary was 16 s
  older than `index.html`. `build.rs` now walks `renderer/` and emits
  `rerun-if-changed` per file.
- **The bare runtime cannot be bumped to satisfy a dependency.** `bare-type`
  1.5+ demands bare >=1.37, and bare 1.37 replaced the addon ABI: 1.33.4
  exports 76,844 dynamic symbols including `bare_addon_load_dynamic`, 1.40.0
  exports 802 and that symbol is gone. The dependency is pinned instead.
- **macOS and Windows packaging fixes.** A prune step called `rmSync` on what
  is a directory on darwin-arm64 (`ERR_FS_EISDIR`), and the licence checker
  decoded `cargo metadata` with the locale codec, which is cp1252 on Windows.

</details>

<details id="v0.15.7" open>
<summary><b>v0.15.7</b> — the Windows build ships (v0.15.6's bundle failed to assemble)</summary>

- **v0.15.6 was tagged but never released.** Its Windows bundle failed to
  assemble: the licence notices added to the payload are listed as a build
  resource, and the step generating them assumed `python3`, which the Windows
  runner does not have — so the file was missing exactly where the resource map
  demanded it. Nothing reached users under that tag, because the updater reads
  the published release and there was none. **This release carries it**: the
  Windows app starts, `Reconnect` works for the first time, and a dead tunnel
  reports instead of sitting on screen as `running`. Full detail in the v0.15.6
  entry below.
- **The test suite no longer races its own DHT keys.** A fixed key announced by
  every run meant concurrent CI jobs competed for one DHT record; the loser
  dialled a dead value, and a healthy tunnel read as broken. Every key the suite
  announces is now drawn per run, so both the "unannounced key" claim and
  per-server distinctness hold by construction rather than by picking unused
  letters.

</details>

<details id="v0.15.6">
<summary><b>v0.15.6</b> — the app starts on Windows, and Reconnect works</summary>

- **The Windows app never ran, and now it does.** Every Windows build ever
  published shipped a worker that died at startup: the app handed it a
  `\\?\C:\Program Files\…` path, which the worker's runtime read as a module
  _name_ rather than a path, so it aborted before any tunnel code loaded — five
  restart attempts, no connection, every release. Nothing could have found it by
  reading the code: no Windows machine had ever launched the installed app, and CI
  now does, on every build.
- **Reconnect works, for the first time.** The button shown when a tunnel drops
  had never once done anything — the error that drew it was followed a
  millisecond later by the event that threw away the parameters it needed, so
  clicking it was silent. A mistyped key now has a working retry.
- **A dead tunnel stops pretending.** A client whose dial failed stayed on screen
  as `running` with live counters, because nothing watched the connection for
  failure. It now reports the error and leaves the screen — which is also what
  made the wrong-key refusal visible.
- **Folder sharing is harder to break.** A second folder share no longer risks
  taking the worker down with it, and the shared folder's containment was
  tightened so a symlink inside it cannot reach outside it.
- **The install on every platform is launched before a release can ship.** Steps
  that used to fail with an unexplained exit code now say what they were looking
  for — which is exactly how the Windows failure above was finally named.
- **Licences are audited on every build** — 564 linked Rust crates and 75 bundled
  packages, with attribution for both travelling inside the app. Measured clean of
  copyleft; a copyleft crate now fails the build.

</details>

<details id="v0.15.5">
<summary><b>v0.15.5</b> — the second-engine path is retired, and the seam goes with it</summary>

- **No behaviour change: the engine is unchanged and single.** The app has shipped
  exactly one engine (ours, `worker/engine/hs.js`) since v0.10.0, so the 27-line
  facade that existed to _swap_ engines — `worker/engine/index.js`, one
  implementation, its `name` field referenced nowhere — is gone, and its two
  importers require `hs.js` directly. The Android build's assertion that the worker
  modules reached the APK moved with it.
- **"Would an all-Rust worker be smaller?" is answered rather than re-quoted.** The
  payload-size budget in CI kept that question _askable_; the README now records the
  measured answer: the worker costs the download ~18.4 MB, and that is not its
  ~110 KB of JavaScript but the `bare` runtime — one 65 MB binary — running it, so a
  Rust worker saves 13–16 MB (12–15 %) and only if the _whole_ worker goes to Rust,
  Android included. Retired on that evidence; the engine-level spike lives in the
  `holesail-gui` skill.

</details>

<details id="v0.15.4">
<summary><b>v0.15.4</b> — thumb-sized taps and a square tab row on a phone</summary>

- v0.15.2 stopped the page scrolling sideways; this is the other half of "not
  polish". Measured in the shipped engine at 320 / 390 / 560px, **nothing you tap
  reached 44px**: the icon buttons (theme toggle, worker restart) were **32px**,
  "Start sharing" 39px, the tab row 39px, the tunnel-type select 40px — every one
  of them a thumb target on the device this was reported from. They are 44px on a
  phone now. Log actions opt out at the 24px WCAG 2.5.8 floor, because a 44px
  button inside a log line would wreck the panel.
- **The tab row wrapped 3 + 1**, stranding "Saved" on a row of its own — the
  raggedness in the Android screenshot. Two even columns on a phone, every label
  still on one line, active underline still under the active tab.
- The guard grew the rule instead of a promise:
  `scripts/mobile-layout-check.py` now fails when any tap target is under **44px
  below the 560px breakpoint**, and prints the smallest one on every run so the
  number is visible rather than implied. `--self-test` still fails on the pre-fix
  CSS, so it can still fail.

</details>

<details id="v0.15.3">
<summary><b>v0.15.3</b> — the update offer stops appearing twice</summary>

- **Every check logged its own offer, and the offer line carries a live "Download
  &amp; install" button** — so the boot check plus one tap on the topbar's "Check
  for updates" left **two identical install buttons** in the log, for the same
  release. Measured on the running v0.15.2 app: the accessibility tree showed one
  button after boot, two after the manual check.
- Both buttons were legitimate single clicks, so the existing download guard could
  not catch it — that guard stops _concurrent_ downloads, and still does (max one
  connection, re-verified). The fix is one line per version inside
  `checkForUpdate()`, the one function every caller routes through: the offer is
  logged once and re-armed only when a check finds nothing, so a later release
  still gets its own line, and a manual check still gets its toast either way.
- Guarded by a renderer check that makes both calls and requires exactly **one**
  new log line; it fails against the old code, which is the negative control.

</details>

<details id="v0.15.2">
<summary><b>v0.15.2</b> — the phone layout stops falling off the screen</summary>

- **On Android the page scrolled sideways and the status cluster fell off it.**
  Reproduced in the shipped engine at a 390px viewport (a OnePlus 13R): the
  document measured **454px of scrollWidth in a 390px window**, so the worker
  status — and the restart button inside it — sat **67px past the right edge, off
  screen and unreachable**, and the tab row overflowed at 320px. The header and
  the tab row are single flex rows that could not wrap, so every item in them was
  squeezed instead: "peer-to-peer tunnels" broke across three lines and "Share a
  folder" across three, next to a version tag that refuses to shrink.
- **The rows wrap now instead of spilling.** Topbar and brand wrap, the status
  cluster keeps its right alignment on whichever row it lands on, tab labels no
  longer break mid-phrase, and form controls may shrink below their intrinsic
  width. That last one mattered more than it sounds: a closed `<select>` is as
  wide as its longest option, and this form's tunnel type is 49 characters
  ("Permanent — fixed key, auto-restarts with the app") — by itself it pushed the
  document to 357px at a 320px viewport. It ellipsizes now, the open dropdown
  still shows the full text, and `overflow-x: clip` on the page means no future
  widget can scroll the window sideways — checked that `clip`, unlike `hidden`,
  leaves the sticky header working.
- **Measured after, in the same engine:** no sideways scroll, nothing past the
  right edge, single-line tab labels at **320, 390, 560 and 1200px** — plus 200px
  as the brutal case for the accessibility font sizes a phone can report. The
  status cluster ends at 368px inside a 390px window.
- The invariant is a check: `scripts/mobile-layout-check.py` renders the real
  `index.html` offscreen in WebKit2 at those four widths and fails on a sideways
  scroll, an element past the right edge, or tab labels of differing heights. Its
  `--self-test` re-injects the pre-fix CSS and requires a failure (448px inside
  320px), because a guard that cannot fail is not a guard.

</details>

<details id="v0.15.1">
<summary><b>v0.15.1</b> — dependencies moved, and the guards that say when they matter</summary>

- **No behaviour change on purpose.** Tauri and all three plugins (`tauri`,
  `tauri-plugin-deep-link`, `-single-instance`, `-updater`) moved a minor/patch
  step, 7 GitHub Actions moved, and the dev toolchain followed (prettier 3.9.8,
  eslint 10.11). Dependabot opened all of it as three grouped PRs and none was
  merged on faith: the new PR trigger ran Protocol E2E, both Rust legs and the UI
  smoke job **on each PR** first, and `master` was re-verified at 9/9 including
  bundles afterwards.
- **CI grew the two guards a project like this actually needs.** `pull_request:`
  now runs the fast half on every PR — E2E 2m57, Rust 22.04 4m05, Rust 24.04
  4m21, UI smoke 3m11, ≈4.5 minutes — while the five bundle jobs stay gated to
  `master`, so a PR cannot fill the artifact store. A weekly **canary** re-runs
  the real protocol E2E against the newest release _inside the supported line_
  and opens an issue when it goes red. It found the thing it exists for on its
  first run: `@holesail/hyper-cmd-lib-net` 2.x takes the remote-tunnel factory as
  `pipeTcpServer`'s leading argument and threads no stats object, so bumping it
  would break capped tunnels and local ports **silently** — `worker/engine/hs.js:64`
  refuses that arity on purpose. Adopting 2.x is a decision, not an upgrade, so
  the canary tracks `hyperdht@^6` / `hyper-cmd-lib-net@^1` and goes red only on
  drift _within_ the line.
- **Two docs, each answering a question the repo could not.** `docs/ui-support.md`
  measures what the webview supports instead of inferring it from a browser
  support table: the Linux build does not use the system engine at all — it
  carries WebKitGTK **2.50.4** inside the AppImage payload (asked its own version
  through ctypes; confirmed live by the running app's process maps) — and 24 of
  31 modern CSS/JS features work there. `scrollbar-color`, `field-sizing` and
  `button.commandForElement` work on a newer system engine but **not** on the one
  users get; `popover=hint`, `dialog.closedBy`, `calc-size()`/`interpolate-size`
  and `appearance: base-select` work nowhere yet. `docs/architecture.md` carries
  the layer map and the invariants, each row naming the file it lives in **and the
  test that enforces it** — an invariant with no enforcement is a comment.
- Smaller things in the same release: the packaged payload is checked against a
  92 MB budget in CI, the vendored QRCode is pinned by sha256 (verified in CI on
  every run), and the dependency manifest stays deliberately narrow (`bare-dgram`
  pinned by hand) so a routine bump cannot move the wire by accident.

</details>

<details id="v0.15.0">
<summary><b>v0.15.0</b> — light mode is readable, and the colors can't drift again</summary>

- **Every color in `style.css` is now a token, and light mode was the reason to
  care.** 23 hardcoded sites in component rules became tokens; the other 6 were
  dead `var()` fallbacks (`var(--bg, #0f172a)`) that the token layer already
  supplied. Six of them were unreachable from light mode, which is why it read as
  broken rather than plain: log errors measured **1.30–1.75:1** contrast and the
  toast's own text **1.10:1** — invisible on a light surface. Light values are now
  picked against the _composited_ surface (the rgba tint over the panel), all
  clearing 4.5:1: log successes 1.30 → 4.63, log errors 1.75 → 5.98, the banner's
  strong 1.67 → 8.48, the badges 2.0/2.7/1.6 → 5.46/6.26/6.29.
- Two traps worth naming. An **alias does not follow the theme**:
  `--badge-relay: var(--yellow)` declared on `:root` resolves `--yellow` at
  `:root`, so light mode still rendered the dark yellow — the alias has to be
  re-declared in the light block. And an 11px bold badge is **not** WCAG large
  text, so `--accent` (4.21:1) and `--yellow` (4.45:1) both miss on their own
  tinted chip; the three badge values are picked against the tint instead.
- The invariant is a check, not a habit: `scripts/css-token-check.py --self-test`
  fails on a literal outside the two theme blocks, on a `var()` nothing defines,
  and on a light override for a token `:root` never declares — and its self-test
  injects each one, because a checker that cannot fail proves nothing. It runs in
  CI next to the licence step. Dark mode is provably unchanged: 19/19 computed
  values identical before and after.
- **A worker that dies mid-test now says so.** Killing the worker inside the
  harness's capped-transfer section used to print nothing for four minutes and
  then report only `FATAL: overall test timeout`, naming no section. It now
  reports `nothing happened for 120s while in: 13d) bandwidth cap throttles a
session`. The wait that never settled was a socket read against a dead tunnel
  whose own safety check sat after the await.

</details>

<details id="v0.14.1">
<summary><b>v0.14.1</b> — the update offer installs once, not once per click</summary>

- **A second click on "Download & install" forked a second full download.**
  `installUpdate()` had no in-flight guard, so every click ran the whole
  `check → download → install` chain again for a fresh ~107 MB artifact, and the
  download already running was never cancelled. Measured on a v0.13.0 build: a
  5-second click loop produced **33 concurrent downloads of the same artifact**
  — 33 established connections to the release CDN, 596 MB received, app RSS
  781 MiB — and none finished, because they shared the link. Clicking the offer
  twice was enough to make an update that takes 20 seconds stall for minutes.
- The guard is a module-level flag set before the first `await` and cleared in a
  `finally`, so a _failed_ download leaves the offer retryable instead of
  retiring it for the life of the process. It lives in `installUpdate()` because
  that is the one path every caller routes through, and a repeat click now says
  "Already downloading…" rather than starting work.
- `test/renderer.test.js` asserts it by counting `plugin:updater|download`
  invocations across overlapping calls — no second download while one runs, and
  the guard clears so a later click still installs. Both fail on the pre-fix code.
- That file also gained a 15-second watchdog: a hung `await` left node with
  nothing pending, so the run ended mid-file and the harness reported green on a
  truncated test. A stall is now a failure.

</details>

<details id="v0.14.0">
<summary><b>v0.14.0</b> — the UI is keyboard-operable and screen-reader-legible, and the payload is now budgeted</summary>

- **Accessibility pass, asserted rather than eyeballed.** Tabs are a real
  `tablist`/`tab` pair with `aria-selected` maintained by `switchTab()` — the
  panels were always switched correctly, but no tab ever reported
  `STATE_SELECTED`, so the selection did not exist for assistive technology at
  all. The event-log heading was a mouse-only toggle exposed to AT as
  `Event log ▾` (the caret glyph was part of its accessible name); it is an
  `<h2>` containing a real button now, operable with Enter/Space and reporting
  `aria-expanded`. The reveal control is no longer named by its `👁` glyph —
  junk read aloud, and tofu when the emoji font is missing — but by a
  state-aware label saying what the click does. Plus `label for=` on the import
  textarea, `role="status"` on the toast, and `role="dialog"` + `aria-modal` on
  the "Node.js required" overlay.
- **The smoke test is what makes that a claim.** `scripts/ci-ui-smoke.py`
  asserts each of the above and FAILS on v0.13.0 — including a scan that
  rejects any exposed name carrying a glyph. All tabs stay tabbable on purpose:
  keyboard navigation here is numeric (1-4), so a roving tabindex without arrow
  keys would take tabs _out_ of the tab order.
- **The payload size is tracked and budgeted in CI.** The Linux job prints
  `dist-resources` / `bare` / AppImage sizes into the run summary and fails past
  92,000,000 B (measured today: 78,627,452 B). This is what keeps "would an
  all-Rust worker be smaller?" answerable with data — and it is now answered:
  **13–16 MB off a ~106 MB download (12–15%), in exchange for rewriting the whole
  worker in Rust, not just its engine.** The ~18.4 MB the worker costs the
  download is the `bare` runtime — one 65 MB binary — executing ~110 KB of our
  JavaScript, so the saving exists only if the worker goes to Rust _everywhere_,
  Android included. Retired on that evidence rather than quoted; the engine-level
  spike is in the `holesail-gui` skill (`references/rust-engine-port-spike.md`).
- **The vendored QR library is pinned by hash.** `renderer/vendor/qrcode.js`
  (MIT, Kazuhiko Arase) shipped with no recorded origin; its sha256 is recorded
  in `renderer/vendor/README.md` and enforced by `licence-check.py --vendored`,
  part of the licence step in CI.
- `prepare-resources.mjs` warns when a run without `--bare` leaves no bundled
  runtime, instead of letting the bundler fail later on a missing resource path.

</details>

<details id="v0.13.0">
<summary><b>v0.13.0</b> — the tunnel engine is this repo's own, and the payload carries no copyleft</summary>

- **The AGPL engine is gone, not worked around.** `worker/engine/hs.js`
  implements the holesail protocol — HyperDHT transport, `hs://` keys, the
  shared-identity firewall, the mutable DHT record with its 50-minute refresh —
  directly over `hyperdht` (MIT), `z32` (MIT) and
  `@holesail/hyper-cmd-lib-net` (Apache-2.0). `holesail` (AGPL-3.0) and the
  GPL-3.0 `holesail-server` / `holesail-logger` / `barely-colours` it dragged in
  are no longer dependencies, so the installers carry no copyleft code and no
  source-availability obligation attaches to them. The old build vendored the
  licence texts those packages never shipped; the new build instead refuses to
  build if a copyleft package ever reappears in the bundle.
- **Interop was proven before the swap.** A spike ran the new engine against the
  real holesail in both directions, TCP and UDP, byte-exact (7/7 cases); then
  `npm test` (153 checks) and `npm run test:bare` drove every app path through
  it — server, client, folder share, permanent shares, pause/resume, per-session
  bandwidth caps, `lookup`, the oversized-datagram case and the invite and
  session-state suites.
- **Pin the piper, or the caps stop working.** `@holesail/hyper-cmd-lib-net`
  stays at 1.1.2: 2.x reorders its signatures, pipes with `.pipe()` — which
  respects `write()` back-pressure, where the bandwidth-cap overflow guard
  depends on that back-pressure being ignored — and threads no stats object, so
  per-session `locCnt`/`remCnt` stop updating. The engine now throws at load if
  that API moves.
- **`bare-dgram` stays at 1.0.1** (`overrides` in package.json): 1.1.x is a
  bare-only addon, so the Node-mode test suite could not load the engine at all.
- `scripts/licence-check.py` fails on ANY copyleft package now instead of
  requiring a licence text beside it, and its self-test proves a licence text no
  longer rescues one. The README's licence and architecture sections state what
  actually ships.</details>

<details id="v0.12.12">
<summary><b>v0.12.12</b> — the failed-auth counter counts one client once, and leaves the tunnel's leg alone</summary>

- **One client, one bucket.** A dual-stack (`::`) bind reports an IPv4 peer as
  `::ffff:a.b.c.d` and an IPv6 peer as `::1`, so the same client could spend the
  quota once per address family — sixteen guesses a minute instead of eight. The
  address is now normalised before it is counted. Measured on a `::` bind:
  `remoteAddress` came back as `::ffff:127.0.0.1` for the IPv4 client and `::1`
  for the IPv6 one.
- **Loopback is exempt from the counter.** The tunnel dials this server over
  `127.0.0.1` (the v0.12.9 note below says so), so _every_ remote visitor arrives
  as that one address: nine failed guesses from any visitor would have answered
  the share's real recipient with `429` for a minute — a lockout a remote
  guesser could keep renewing. The tunnel rate-limits its own clients and this
  counter exists for the direct LAN leg, so loopback is not counted while real
  LAN addresses still are.
- `fileserver.test.js`: the throttle check now runs against a real LAN address
  (wildcard bind plus a non-loopback IPv4 from `os.networkInterfaces()`, and it
  says so when the host has none, instead of passing vacuously), asserts the key
  normalisation directly, and a new check fires twelve loopback guesses and
  requires every one to stay `401`. Negative control: with the loopback
  exemption disabled, that check fails on guess 9.

</details>

<details id="v0.12.11">
<summary><b>v0.12.11</b> — password guessing over the LAN is now throttled</summary>

- **A folder share's password could be guessed without limit.** The tunnel in
  front of a share rate-limits its own clients, but a share also listens on the
  LAN (v0.12.9) and that leg went straight to the file server — the security
  note below disclosed the bypass rather than closing it. The server now keeps
  its own per-client counter: eight failed attempts from one address inside a
  minute, and that address gets `429` with a `Retry-After` until the window
  passes. A correct password clears the counter, so only a guesser is held back.
- **The disclosure now describes the throttle** instead of the bypass. The
  counter lives in memory, is bounded at 512 entries, and is keyed per client:
  a restart forgives, and guesses spread across many addresses are out of scope
  for a share that is reachable on a LAN.
- `fileserver.test.js` asserts the contract on its own server instance (the
  shared one already spends three failed guesses): the right password works,
  eight guesses are refused `401`, the ninth is `429` with a `Retry-After`, a
  _correct_ password is held too while the window is open, and the endpoint
  serves again once the window passes. Negative control: with the guard
  disabled the check fails.

</details>

<details id="v0.12.10">
<summary><b>v0.12.10</b> — a share can no longer be talked out of its folder by a symlink</summary>

- **A symlink inside the shared folder walked straight out of it.** Containment
  was string-level: every `..` segment is dropped, however it is encoded — but a
  symlink names no `..` at all, and the path was never resolved. Measured on a
  live share: a link to `/etc/passwd` planted in the folder returned **200** with
  the real file's contents, and a link to `/etc` served anything under it; the
  plain, encoded and encoded-slash `..` attempts all returned `404` while the
  links did not. Containment is now decided on the **resolved real path**, in the
  one place every request passes through: a request whose real path is outside
  the shared folder is `404`, and one whose link stays inside still works. Both
  cases are asserted, and the guard has a negative control — with it removed the
  new test fails, so it is not a test that passes either way. Found by probing
  the installed build rather than reading the comment that claimed otherwise.
- **The share's log line said loopback while it listened on every interface.**
  v0.12.9 bound the share to all interfaces and left the log naming the address
  the tunnel dials, so the app reported `127.0.0.1:<port>` for a share anyone on
  the network could reach. The line now names the LAN address the share is
  actually reachable at. `fileserver.test.js` also asserts the file-row glyph
  that keeps file names aligned with folder names, which nothing checked before.
- **Docs.** The security notes now state the symlink containment, and the two
  consequences of the direct LAN path: it is plain HTTP, so the password crosses
  that network in the clear (the DHT path is Noise-encrypted), and it bypasses
  the tunnel's rate limit. They previously claimed the server was "chrooted with
  `..` rejected", which was true of the filter and false of the outcome.
- **The duplicate `hs://` filter is gone**, reverted after the APK's element tree
  showed the Tauri deep-link plugin already merges that filter (see v0.12.9).

</details>

<details id="v0.12.9">
<summary><b>v0.12.9</b> — the LAN address a phone can actually open</summary>

- **A folder share is reachable on the LAN, as its card always claimed.** The
  session card offers a **Copy LAN URL** row for folder shares, and this README
  says a phone on the same network can use it — but the file server bound
  loopback. Measured on a live share: the app logged `127.0.0.1:<port>`, `ss`
  showed loopback only, and a request to `<lan-ip>:<port>` was **refused**. On
  the phone that row was therefore a dead address, and the invite link (through
  the DHT) was the only way in. It now binds all interfaces, while the tunnel
  keeps dialling loopback, since connecting _to_ `0.0.0.0` is not routable on
  every platform. Nothing about the protection changes: the per-share random
  password is still checked behind a `401` challenge and the server is still
  read-only. LAN reach is what the card advertised — but it did widen the
  exposure of an unrelated containment bug in the same server, found and fixed
  in v0.12.10.
- **Android deep links: a claim withdrawn.** This release first claimed the
  Android app had no `hs://` intent filter, on the evidence of
  `unzip -p app.apk AndroidManifest.xml | strings -el | grep -x hs` finding none.
  That probe is broken, not the app: the manifest's string pool contains `hs`
  whether or not any filter declares it, and the built APK — v0.12.8's included —
  already carries a `VIEW`/`BROWSABLE` filter for the scheme, merged in by the
  Tauri deep-link plugin. Parsing the element tree instead shows it plainly. So
  v0.12.9 adds a _second_, duplicate filter (harmless: the same activity already
  handled the scheme) which the next release removes. The lesson is the probe.
- **Files line up with folders in a listing.** Folder rows got a glyph before
  the name and file rows did not, so file names started at the _icon_ column
  while folder names started after it.

The service suite asserts LAN reach by requesting the share at the machine's own
LAN address — not `127.0.0.1`, which a loopback bind answers just as well — and
that assertion was itself checked against the previous loopback bind, where it
reports `refused`.
</details>

<details id="v0.12.8">
<summary><b>v0.12.8</b> — the range requests a browser actually sends, and an audit that can fail</summary>

- **A `Range: bytes=-3` request works.** Probing the running server, rather than
  re-reading its tests, turned up two faults in the file server's range
  handling. A suffix range answered `416`: the suffix length was clamped with
  the same `min(N, size-1)` used for an end offset, so the computed start
  exceeded the computed end. That is the shape Chromium's media stack probes an
  MP4's `moov` atom with, so seeking or probing media in a shared folder could
  fail. And every request that was not one clean `bytes=a-b` — multiple ranges,
  a foreign unit, a malformed spec — also answered `416`, which claims
  "unsatisfiable" and is simply false: those headers are now ignored and the
  whole entity is sent with `200`, as RFC 9110 allows. `416` is kept for
  genuinely impossible ranges. The suite grew the six shapes it never tried
  (22 checks), and the folder-share E2E now asserts four of them through a real
  tunnel on the installed build (28/28), with a negative control: the previous
  release's server answers `416` to the suffix and multi-range probes where
  this one answers `206` and `200`.
- **The licence audit no longer shrugs at an unknown licence.** It treated a
  package with an unrecognised licence string — or with no licence field at all
  — as nothing to report, so this README's claim that every bundled package is
  permissive apart from the listed copyleft family had no check behind it (a
  tree containing a `WTFPL` package and one with no licence passed). It now
  fails and names the package, and its `--self-test` covers the case.
- **CI audits the APK's own bundled licences.** The Android payload is built
  from its own prepared tree, so the deb/AppImage audit never looked at it, even
  though the checker reads an `.apk` directly. All 133 packages, the 5 copyleft
  ones and their texts are now checked there too.

</details>
<details id="v0.12.7">
<summary><b>v0.12.7</b> — licence texts derived from what each package declares</summary>

- **The vendored licence texts come from the shipped package's own
  declaration.** The hand-written table behind v0.12.6 was wrong within the
  hour: `holesail-logger`'s installed 1.1.0 declares GPL 3.0 while the npm
  metadata for 2.0.0 says AGPL, and `holesail-server` contradicts itself
  (its manifest says GPL, its repository says AGPL), so it now ships both texts.
  If the packaging step meets a licence family it holds no text for, the build
  fails rather than shipping silence.
- `scripts/prepare-resources.mjs` honours an absolute `--out` path instead of
  nesting it under the repository.

</details>
<details id="v0.12.6">
<summary><b>v0.12.6</b> — every bundled licence ships its text</summary>

- **Three copyleft packages shipped without their licence text.** Sweeping all
  133 bundled packages found 5 copyleft dependencies (`holesail` AGPL-3.0,
  `holesail-server`, `holesail-logger`, `holesail-client` GPL-3.0 and
  `barely-colours` GPL-3.0) and three of them carried no text beside them. The
  packaging step now vendors each one, and `scripts/licence-check.py` — with a
  self-test, and run by CI on the published deb and AppImage — fails the build
  if a copyleft package ever ships without one.

</details>
<details id="v0.12.5">
<summary><b>v0.12.5</b> — the folder share runs this repository's own file server</summary>

- **The file server is ours, and MIT.** The share was served by `livefiles`,
  a GPLv3 package: not prunable, because the engine's entry point requires it.
  Only its read path was ever reachable (no UI path sets the admin role, so its
  upload, mkdir and delete routes were dead code), so it was replaced in one
  pass by `worker/fileserver.js` — same contract (admin default, a 401
  challenge, byte ranges, a listing) with two deliberate differences:
  `ready()` rejects instead of exiting the process, and the `..` chroot is
  filter-based. `test/fileserver.test.js` covers it, including a negative
  control for traversal.
- **The packaged tree carries no `livefiles`.** Verified on the installed
  AppImage's payload, not on intent: the file server, its `bare-http1`
  dependency and no `livefiles` anywhere. `holesail` (AGPL-3.0) is now the only
  copyleft dependency in the bundle.

</details>
<details id="v0.12.4">
<summary><b>v0.12.4</b> — a saved connection survives a restart, and a legible header logo</summary>

- **A saved connection comes back after a restart with a URL that still logs
  in.** Driving the cycle (share a folder → save the invite → restart →
  autostart → fetch) turned up three separate faults. A permanent folder share
  regenerated its password on every start: its record was written before the
  session existed, so the worker's random pair never reached it, and after a
  restart the owner served a new password while the receiver's saved pair was
  the old one — the fetch answered 401. A saved _client_ whose key matched a
  share this same app was running was matched to that share, so it was marked
  running and its autostart was skipped entirely. And both copy buttons captured
  their URL when the card was drawn, while the credentials arrive a moment later
  — so **Copy URL** handed out a bare `localhost` URL even though the saved
  record held the right password. The full cycle now passes 24/24, ending with
  200 through the restored client and 401 without the credential.
- **The header logo is legible at 34px.** The artwork's thin brown mast, boom
  and keel sat at 1.66:1 against the header's own `#0f1420`, and at 28px the 1px
  strokes anti-aliased into it (measured on the running app: 75% of the mark's
  footprint within 0.2% of the header luminance). 34px keeps the artwork's own
  palette and lifts the surviving mark pixels about 25% measured live; a
  brightness filter gained 3% more for recolouring the user's mark, so it was
  rejected.
- **The launcher icons are guarded in CI now, from the repo.** The icon check
  ran nowhere but a developer's machine and lived outside the repository, which
  is how an oversized foreground shipped unreported. It is now
  `scripts/apk-icon-check.py`, with a self-test — a correct APK must pass and an
  oversized foreground must fail — and the android job runs both on every build.
  The linux job byte-compares each installed icon in the deb and the AppImage
  against `src-tauri/icons`, because an `Icon=` name that merely _resolves_ to a
  file can still be the wrong art. The APK handed to the phone is hashed, and
  that hash is checked against the published release asset.

</details>
<details id="v0.12.3">
<summary><b>v0.12.3</b> — the launcher icon sits properly inside the circle</summary>

- **The Android launcher mark no longer touches the circular mask.** An adaptive
  icon paints the foreground on a 108dp canvas but shows only its inner ~66%, so
  artwork that fills the canvas renders jammed against the mask: measured on the
  v0.12.2 APK the mark filled 81.7% of that layer, and on a OnePlus 13R it
  pressed against the circle. `scripts/android-icons.sh` now trims the master's
  mark and insets it to 70% of each foreground canvas (68.5–69.9% as measured,
  the shortfall being anti-aliased edges under the alpha threshold) — Android
  only, by design: a Linux launcher and the in-app header both want the mark
  large.
- **The icon checker was verifying the path the device does not take.** It
  compared only the flat `ic_launcher.png`, while a modern launcher draws the
  foreground through `mipmap-anydpi-v26` — so it reported `ok` while an
  oversized foreground shipped. It checks both layers at every density now, with
  the v0.12.2 APK as the negative control (its foreground rows differ by 23–24
  where a correct build scores 0.00).

</details>
<details id="v0.12.2">
<summary><b>v0.12.2</b> — the Android app finally carries the app's own icon</summary>

- **The APK had been shipping Tauri's stock template icon since the project
  began.** Measured on the v0.12.1 APK: its `ic_launcher.png` was the template's
  cyan-and-amber mark while the app's icon is the sailboat. `src-tauri/gen/` is
  gitignored, so every CI run re-created the Android project from the framework
  template and its `res/mipmap-*` were template art; nothing copied this app's
  family over them, and the APK carried no `mipmap-anydpi-v26` either, so
  `@mipmap/ic_launcher` resolved to exactly those template PNGs.
- **Two fixes.** `src-tauri/icons/android/` holds the real family again — it had
  never been regenerated since the initial commit and still held an abandoned
  flat two-colour mark — and `scripts/android-glue.mjs` copies that family into
  the generated project's `res/` before the build, deliberately above its NDK and
  worker-bundle guards: neither has anything to do with the launcher icon, and a
  missing guard must not silently decide what the phone shows.
- Also: `src-tauri/icons/source.png` had stopped being the master — an earlier
  commit left it holding the same abandoned mark while its filename still
  claimed otherwise — so regenerating from it reverted the icon on every
  platform. Recover a master from the committed `icon.icns` (its `ic10` chunk is
  a 1024px PNG) rather than trusting the filename.

</details>
<details id="v0.12.1">
<summary><b>v0.12.1</b> — fixes found by driving the real app</summary>

- **A plain (non-folder) share was never affected, and still is not.** The
  credential fragment rides only on folder-share links. Verified end to end that
  an ordinary port share's invite link and its client's **Copy URL** are exactly
  what they were, and that a fetch through that tunnel still answers 200.
- **Pause, Resume and Disconnect are verified by measurement, not by eye.** With
  a real service behind a port share: **Pause** makes the fetch stop answering,
  **Resume** restores it, and **Disconnect** releases the client's local proxy
  port — checked on the socket table, since that is the part a user cannot see.
- **A stopped tunnel now says so in the log.** It removed the card and released
  the port correctly but printed nothing, and silence is what "Stop did nothing"
  looks like from the outside. Card, port and log now agree.
- **A connection started from the Saved tab keeps its login.** Credentials the
  invite link carried are stored with the saved tunnel (in the keychain, like the
  rest of the record), so reconnecting — including the autostart at launch —
  hands out a URL that logs in instead of a bare `localhost` URL that answers 401. Records saved by older versions still load.
- **`log()` can no longer break its caller.** Persisting a log line is
  best-effort by design, but a missing bridge throws _synchronously_, which
  escaped the promise's `.catch()` and took the calling code down with it.

</details>

<details id="v0.12.0">
<summary><b>v0.12.0</b> — a folder share's login travels with the link</summary>

- **Scanning a folder share no longer lands you on a login prompt.** The invite
  link carries its credentials in the URL fragment (`hs://…/#u=…&p=…`), so the QR
  code and **Copy invite link** hand over a link that logs you in on arrival: the
  receiver's **Copy URL** gives their browser
  `http://admin:<password>@localhost:<port>/`. Chromium authenticates a
  navigation that carries credentials embedded in the URL without raising its
  Basic-auth prompt — measured against a throwaway 401 server, not read from
  docs — and that measurement is what makes this work at all: the local proxy
  belongs to the tunnel library, so there is no header seam to inject. Links
  without a fragment behave exactly as before, and displayed forms stay masked
  behind the reveal.
- **A link is now the secret.** The credentials ride in it, so an invite link
  grants folder access. Send it the way you would send a password.
- **The folder card shows the login it is protecting** — the username the file
  server actually uses (`admin`; the form never sent one, which is what made the
  prompt unanswerable) — and copies the password for hand-entry.
- **A second folder share no longer takes the whole worker down.** Folder shares
  used a fixed 5409, and the file server exits the process when its listen fails,
  so any second share — or anything else already on 5409 — ended every tunnel in
  the app. They now ask the OS for a free port, as the client path already did.
- **Android: updates install, and the worker re-extracts.** Every CI run
  generated a fresh debug keystore, so no APK could install over a previous one
  and the phone kept its old app (and old icon); the keystore is now cached, so
  one uninstall clears the old signature for good. The extractor also keys its
  stamp on the version — an updated APK now really does re-extract the worker —
  and the stored version no longer freezes at 0.1.0.
- **A stopped tunnel stops being remembered.** The stop branch cleared six
  per-session maps by name and forgot the replay params, so tunnel keys — and,
  once links carried them, credentials — stayed alive after their tunnel was
  gone. Per-session state is cleared by shape now, so a collection added later
  cannot be missed.
- Smaller: port chips are real 26 px buttons with accessible names, the theme
  toggle follows the system preference, worker parameters are validated in Rust,
  and a bandwidth cap refuses past its ceiling instead of buffering.

</details>

<details id="v0.11.4">
<summary><b>v0.11.4</b> — the QR code is no longer a dead end</summary>

- **"QR hidden while key is masked" gave you nowhere to go.** Encrypted shares
  keep the QR behind the reveal gate on purpose — the code encodes the same
  secret as the invite link, so drawing it while the key is masked would be a
  lie. But the placeholder named no way out, and the eye button that reveals it
  sits beside the URL, where it reads as belonging to the URL alone. The
  placeholder now carries a **Show QR** button.
- **One reveal path for the card.** The eye and the new button call the same
  handler so they cannot drift apart. The first attempt declared that handler
  inside the block that renders the QR while the eye lives outside it, which
  threw `ReferenceError: toggleReveal is not defined` and left the whole card
  unrendered — caught by driving the real card in a browser, not by reading it.
- Verified in a real DOM: the masked URL reads `hs://abc12…aaaaaaaa`; clicking
  Show QR produces a 164x164 image (2,442 bytes of QR data) _and_ unmasks the
  URL; the eye puts the placeholder back.

</details>

<details id="v0.11.3">
<summary><b>v0.11.3</b> — new app icon: the sailboat gains a cyan jib</summary>

- New artwork, generated and supplied by the user: an orange hull, brown spars, a
  yellow-to-amber main sail and a new cyan jib. The whole family is regenerated
  from one 1254px transparent master with `npx tauri icon`, so every size comes
  from the same source and cannot drift.
- Framing is normalised to the outgoing master — content fills 81.6% x 82.5% of
  the canvas, against the previous 80.4% x 82.5% — so the mark does not change
  size in the launcher.
- Verified: master corner alpha 0; reads on both `#0f1420` and `#eef2f9`; no
  colour family collapses at launcher size (cyan 20.2% -> 19.1%, gold 19.6% ->
  18.9%, orange-red 35.1% -> 32.0%, brown 13.0% -> 16.0%). The in-app header
  keeps deriving its logo from `128x128.png` each build.

</details>

<details id="v0.11.2">
<summary><b>v0.11.2</b> — stopping a share now actually clears the card</summary>

- **"Stop sharing" looked like it did nothing.** The worker stopped the tunnel
  and sent a `stopped` event; the renderer deleted the session from every state
  map — and never re-rendered. The card stayed on screen until some unrelated
  event happened to rebuild the list, so a share that was already down still
  looked live. The `stopped` branch re-renders now, which also brings the empty
  state back when the last share ends.
- **The Saved tab had the same shape of bug.** Its Start/Stop button reads the
  live session, but neither action refreshed the list, so the button kept
  offering "Stop" for a tunnel that was already down. Both paths refresh.
- **A renderer check now guards it**, which is why it shipped: nothing asserted
  the _screen_ after a stop, only that the state changed. `test/renderer.test.js`
  drives the real renderer module against a minimal DOM stub and fails if a
  stopped session stays on the page — proven to fail on the pre-fix code and to
  pass on this one.

</details>

<details id="v0.11.1">
<summary><b>v0.11.1</b> — a folder in your home is shareable again, and the port field suggests real ports</summary>

- **A folder sitting directly in your home could not be shared.** The guard
  refused the home directory _and every immediate child of it_, so its own
  advice — "share a specific subfolder instead" — was impossible to follow:
  `~/SAP_fico_doc` was rejected as a "broad path". Only hidden entries
  (`~/.ssh`, `~/.gnupg`, `~/.aws`) hold secrets; a named child is the intended
  use. Both implementations move together (`worker/guards.js` and the
  renderer's twin in `ui.js`), and the suite now asserts the ALLOWED direction
  as well as the refusal — the refusal-only assertion passed while the allowed
  direction was broken, which is how this survived several releases.
- **The Local port field suggests the ports this machine is listening on** —
  "node 3000 · python 8000", each entry clickable to fill the field, refreshed
  when the field is focused. (A random free port would have been the wrong
  control: on Share a port you are exposing a service that is _already_
  running, so a free port tunnels to nothing.)
- **A dead renderer is caught before it ships.** A named import that does not
  exist fails the whole module graph to link while the static markup still
  renders — the window looks normal, every listener is silently absent, and
  nothing reaches the event log, with eslint, prettier and both suites green.
  The link stage is now checked: `node --input-type=module -e "import('./renderer/app.js')"`.

</details>

<details id="v0.11.0">
<summary><b>v0.11.0</b> — the folder share gets its own tab, and <code>hidden</code> starts working</summary>

- **Sharing a folder was effectively the hidden feature.** An adversarial UX
  pass as a non-technical persona (a bookkeeper sharing a folder with a client)
  found the folder form sitting at y=1276 in an 888-tall window, while the port
  form — a task she did not have — had a complete submit button at y=700 and no
  nav entry pointed at her screen. The folder share is now its own tab, above
  the fold, and the port tab points at it.
- **`hidden` did nothing on a form label.** The UA rule
  `[hidden] { display: none }` is outranked by any class rule that sets
  `display`, and `.grid-form label { display: flex }` does exactly that — so the
  folder form rendered Name and Custom key while "Permanent" was unticked, and
  the port form's Name field had the same latent bug. Fixed once at the root,
  which also made the older single-element `#recent-row[hidden]` rule redundant.
- **The delivery moment is named for its purpose.** The card's action is
  "Copy invite link" (it was "Copy", tooltip "Copy connection string") and says
  what to do with it; "Private mode (secure)" became "Private link
  (encrypted)"; the Connect tab says "paste the link you were sent"; and the
  Node-runtime screen no longer claims "v18+" or tells a user of a bundled
  build to install Node.js.
- **Number-key tab shortcuts follow the tab row** instead of hardcoded 1/2/3,
  which the fourth tab would otherwise have desynced (2 opened Connect).

</details>

<details id="v0.10.5">
<summary><b>v0.10.5</b> — the chosen sailboat icon, and the header logo stops aliasing</summary>

- **The icon is one transparent master**, expanded by `npx tauri icon` into the
  whole 35-file family (window, installers, launcher, Android, macOS, Windows),
  so the launcher, taskbar, tray and in-app header cannot disagree about what
  the app looks like. It has to be transparent: the same file is drawn on the
  header's dark background and used as the launcher icon, so a badge or a
  coloured tile would render a hard square in the header.
- **The header had been drawing that logo with nearest-neighbour aliasing since
  v0.10.3.** That release removed an `image-rendering: pixelated` hint — correct
  for the old pixel-art mark, wrong for this artwork — but the edit missed the
  `.logo` declaration and the comment left behind claimed it had been removed.
  The hint is gone, the logo is 28px, and the QR code keeps `pixelated`, where
  it is genuinely correct.

</details>

<details id="v0.10.4">
<summary><b>v0.10.4</b> — icon iteration, and CI stops skipping an assertion</summary>

- Icon-only: a second candidate master, normalized to the same coverage and
  checked at 32×32 and on both a dark and a light background before being
  expanded into the family. A later candidate superseded it.
- **CI was skipping an assertion it was supposed to run.** The installer
  smoke's desktop-database check reported a skip because
  `update-desktop-database` was missing on the runner, so the handler entry was
  never verified there. The linux job installs `desktop-file-utils` and the
  assertion now runs for real.

</details>

<details id="v0.10.3">
<summary><b>v0.10.3</b> — a crisp sailboat replaces the pixel-art mark; the installer writes the <code>hs://</code> handler</summary>

- **The old mark was pixel art**, so every size above 32px showed hard edges.
  It is replaced by a vector master rendered at 1024 and expanded into the full
  family, and the Android notification silhouette is regenerated from the same
  file.
- **A brand-new user clicking an `hs://` invite link before the app's first
  launch got nothing.** Tauri writes the scheme handler at runtime, on first
  launch, and the installer wrote only the menu entry.
  `scripts/install-linux.sh` now writes the handler entry and refreshes the
  desktop database, and the installer smoke asserts both.
- **The Flatpak showed a generic icon in every menu**: the manifest installed
  `io.holesail.gui.png` while the desktop entry asked for `Icon=holesail-gui`.
  Fixed, and CI now asserts that the `Icon=` name resolves — for the flatpak
  and for the deb.

</details>

<details id="v0.10.2">
<summary><b>v0.10.2</b> — the sailboat icon returns; <code>install-linux.sh</code> stops failing silently</summary>

- **`--no-build` with no build failed with no message at all.** Under
  `set -euo pipefail`, `APPIMAGE="$(ls … | head -1)"` takes the failing
  pipeline's status and exits _before_ the guard that would have explained the
  missing AppImage. Fixed with `|| true` and a comment recording the trap, and
  `scripts/ci-install-smoke.sh` now runs the REAL installer into a throwaway
  `HOME`, asserting both directions — including that the guard FIRES.
- The launcher and in-app header icons are derived from `src-tauri/icons/` at
  build time, so they cannot drift from the master.

</details>

<details id="v0.10.1">
<summary><b>v0.10.1</b> — folder shares get a real password, not the well-known default</summary>

- **A folder share used to be protected by `admin`/`admin`.** The bundled
  Livefiles file server defaults to those credentials, the worker passed none,
  and the session card displays the pair in use with a reveal toggle — so the UI
  advertised a secret where there was a well-known default. On a **public**
  tunnel (`hs://0000…`, whose key is public by design) that left the shared
  folder effectively unauthenticated: the password was the only remaining
  barrier and it was guessable. Each share now generates a 96-bit password and
  shows it, and an explicit username/password from a caller still wins — a
  deliberate divergence from the CLI's `--filemanager`, which has no card to
  display the pair on.
- The suite checks both directions: the generated password is accepted, and
  `admin:admin` is **refused with a 401** (without that second assertion the
  first would still pass if the generated password were ignored).

</details>
<details id="v0.10.0">
<summary><b>v0.10.0</b> — one engine again: the iroh engine became its own project</summary>

- **The iroh engine moved out.** It was built here as an opt-in second engine
  (`TUNNEL_ENGINE=iroh`) and could never ship from this repo: `@number0/iroh`
  ships NAPI-RS prebuilds needing Node >= 20.3, while packaged builds run the
  worker under Bare, which loads only its own addon ABI. It lives at
  **github.com/chethan62/iroh-tunnel** now — with the UDP datagram work, the
  reachability probe, the throughput analysis, and its own tests (including the
  key-parser check that used to be §22 here). `@number0/iroh` is out of
  package.json, Rust no longer reads `TUNNEL_ENGINE`, the engine seam is a
  holesail-only re-export, and the CI leg that ran the iroh suite is gone.
  **No behaviour change for users**: no shipped build could select iroh, since
  the packaged worker never had a Node runtime to load it in.
- **Engine-agnostic code stayed and was reworded, not deleted.** The Saved tab's
  handling of a server with no fixed key — no derivable connection string — was
  written for iroh's tickets but is a real holesail case too, so it kept its
  behaviour and only lost the iroh naming; the UI hints no longer mention a key
  format this app cannot produce.

</details>
<details id="v0.9.5">
<summary><b>v0.9.5</b> — the GPLv3 dependency's licence now ships; the two method lists are checked</summary>

- **Compliance: an undisclosed GPLv3 dependency shipped without its licence
  text.** `livefiles` (the file server behind folder sharing) is GPLv3 and
  publishes no licence file, so every installer redistributed GPL code with no
  copy of the licence — which GPLv3 §4 requires you to pass on. The build now
  writes a vendored copy (`packaging/licenses/GPL-3.0.txt`) in beside the bundled
  package, so it rides the existing `node_modules` resource mapping into every
  installer (deb/rpm/AppImage, msi/exe, dmg, APK, flatpak) with no new packaging
  path to keep in sync, and refuses to build if that copy does not land. The
  README's licence note covered `holesail` alone, so the second copyleft
  dependency was undisclosed too; both are now listed with what they require.
- **The worker's dispatch table and the Rust allowlist are now checked against
  each other.** They are maintained by hand in two languages, and a drift is
  silent in both directions: a method missing from Rust's `ALLOWED` list is
  unreachable from the UI, and one missing from `dispatch.js` dies as an unknown
  method after a full round trip. Suite §23 parses both and asserts they agree in
  both directions, with `test:throw` as the single documented exception — a test
  hook the suite drives directly over stdio, which must stay out of production
  reach. The guard proved itself immediately by catching that assumption, and its
  failure direction is verified by deleting an entry from either list.

</details>
<details id="v0.9.4">
<summary><b>v0.9.4</b> — a rejected key is no longer written to the log</summary>

- **The iroh engine echoed part of a rejected key into an error message.** A bad
  key was reported as `Invalid key format: <first 24 characters>…`, and the
  renderer writes worker errors to the persistent event log — the one with a
  **Copy log** button, meant to be pasted into bug reports. So a truncated or
  mistyped key's first 24 characters went to disk and into the report. The
  message now reports the input's _length_ instead (same diagnostic value — a
  short paste is the actual cause) and carries no key material. The
  `Invalid key format` prefix stays: the renderer maps it to a peer status.
- **Two test suites had never run in CI.** The iroh engine is opt-in via
  `TUNNEL_ENGINE`, and that string appeared nowhere in the build workflow — so
  every iroh assertion, including the new one above, ran only on a developer's
  machine. The 28 Rust tests had the same gap: they were a hand-run pre-release
  step. Both are CI steps now, and both pass there.
- **Docs corrected**: the macOS note called the bundles unsigned and told you to
  right-click → Open. They have been ad-hoc signed since v0.9.2 (CI asserts the
  signature seals the bundled runtime), and right-click → Open stopped working in
  Sequoia — first launch is allowed under System Settings → Privacy & Security.
  An unsigned `.app` cannot run on Apple Silicon at all. The suite is also 22
  sections, not 21.

</details>
<details id="v0.9.3">
<summary><b>v0.9.3</b> — flatpak installs work: their worker could not start</summary>

- **The flatpak bundle shipped a worker that died at startup.** The manifest
  installs the worker from a hand-written file list, and that list said
  `worker/*.js` — a flat glob. When the engine seam added `worker/engine/`, the
  directory stopped being installed, so every flatpak build since v0.9.0 loaded
  `service-worker.js`, failed to find `./engine/index.js` and exited: a flatpak
  user got a dead worker, "connecting…" and no tunnels. Every other packaging
  path copies the whole directory, which is why flatpak alone was affected — and
  why nothing noticed for four releases. The manifest now copies recursively (a
  future subdirectory cannot drift), and the flatpak job boots the worker it
  installed before uploading the artifact.
- **Android now gets a real check too** — CI asserts the APK contains the worker
  entry and modules, and that the bundled runtime exports the addon ABI symbols
  it binds against. That is the same test that caught the macOS breakage, run on
  the one platform CI cannot boot.

</details>

<details id="v0.9.2">
<summary><b>v0.9.2</b> — macOS downloads install now: the bundle is signed</summary>

- **macOS builds are ad-hoc signed, so a downloaded `.dmg` opens.** v0.9.1 fixed
  the macOS worker dying at startup, but the `.app` inside it carried no
  signature at all, and Apple Silicon refuses unsigned apps from the internet:
  macOS calls them "damaged and can't be opened", which is not a prompt you can
  click past. The macOS build now signs ad-hoc
  (`APPLE_SIGNING_IDENTITY=-`), so first launch shows the
  unidentified-developer warning you CAN allow under System Settings → Privacy &
  Security. **If you downloaded v0.9.1's `.dmg`, use this one.** Not notarized —
  that needs a paid Apple Developer account, so the prompt stays for now.
- **CI asserts the signature rather than trusting the build to have made one** —
  the bundle must carry `_CodeSignature/CodeResources`, that file must seal
  `Resources/bare` (an unsigned runtime inside a signed app is the exact failure
  that made the earlier macOS builds dead on arrival), `codesign --verify --deep
--strict` must pass, and every nested `.bare` addon must carry a signature of
  its own (33/33 at the time of writing — an unsigned one is something arm64
  refuses to load).

</details>

<details id="v0.9.1">
<summary><b>v0.9.1</b> — macOS builds actually worked on: they were dying at startup</summary>

- **macOS installs could never have worked — now they boot.** The bundle shipped
  a runtime stripped with `--strip-all`, which on a Mach-O deletes the global
  symbol table a `.bare` addon resolves when it loads, so the worker segfaulted
  the instant it started: every macOS build so far was dead on arrival, and
  nothing said so. Linux and Windows are unaffected (ELF and PE keep what
  addons need, so they keep the size win). Found by the new check below; the
  shipped `.app`'s own runtime now carries the symbols, verified in the release
  artifact. **If you downloaded the v0.9.0 `.dmg`, it is broken — use this one.**
- **CI now boots the worker each platform packaged, under the runtime it
  bundled** — Linux (deb + AppImage payloads), Windows and macOS. This is the
  check that found the macOS failure, so it stays strict; the older macOS
  bundles had only ever been "the dmg built". The suite's own passing run is
  what a packaged build has to reproduce.
- **The UI stopped fighting the platform's own widgets** — the Tunnel-type
  dropdown rendered white in the dark theme (WebKitGTK ignores a select's
  background until `appearance: none`), the number fields' native spinners read
  as unlabelled buttons, and the topbar's icon buttons were ~26×22 with no
  background. Icons are inline SVG now, with accessible names and a focus ring;
  the logo matches the app's own artwork instead of an emoji; and the window
  opens tall enough to show the whole Share form.
- **An oversize UDP datagram's fate is described, not asserted** — whether
  holesail delivers an 8 KiB datagram intact or truncates it at 2 KB varies
  with the machine (measured: intact under Bare on one box, 2 KB on a CI runner
  and under Node everywhere), so the suite asserts what holds everywhere — never
  a third length, never silently nothing, tunnel keeps working — and logs the
  number it measured instead of asserting it.

</details>

<details id="v0.9.0">
<summary><b>v0.9.0</b> — swappable tunnel engine (iroh, opt-in) + UDP traffic fixed</summary>

- **UDP tunnel cards show their traffic again** — a UDP session sat at 0/0
  up/down forever: the worker looked for the engine's datagram socket under one
  field name while the engine publishes it under another. Both directions now
  count, and UDP has end-to-end coverage for the first time (a datagram echoed
  through the tunnel from two different local sources — the topology that keeps
  two clients of one UDP service apart).
- **The tunnel engine is swappable** — `TUNNEL_ENGINE=iroh` runs the same
  worker on [iroh](https://iroh.computer) (QUIC, hole-punching with relay
  fallback, MIT/Apache-2.0) instead of holesail, behind the same RPC contract.
  holesail stays the default and an installed build behaves exactly as before;
  iroh is selectable in dev/test builds only, because packaged installers
  bundle the Bare runtime and iroh's native prebuilds cannot load there.
  Measured trade-offs — ~7x slower bulk throughput, ~40x faster connection
  setup — are in [Architecture](#architecture).
- **A dead peer no longer hangs silently** — with the peer gone, app sockets
  used to sit open with nothing logged while the session still read "running";
  the connection's death now resets the streams riding it, and a normal Stop
  no longer writes an error line into the event log.
- **Sessions can be listed right after a start** — listing them within ~200 ms
  of starting one serialized live limiter state and threw `Converting circular
structure to JSON`.
- **Release artifacts are checked themselves** — a packaged build could not
  have started from this line as it stood (the worker read Node's global
  `process`, which the bundled Bare runtime does not have). The deb's own
  worker is now exercised under its own bundled runtime, and the installed
  layout is checked by the UI smoke.

</details>

<details id="v0.8.0">
<summary><b>v0.8.0</b> — total speed limit across all tunnels + capped-transfer fixes</summary>

- **All-tunnels speed limit** — the Sessions header takes a **Total speed limit
  (KB/s)** that shapes every tunnel against one shared budget, so N busy tunnels
  can't each use a full allowance. Live (change or clear it while tunnels run)
  and remembered across restarts, so a link you deliberately capped doesn't come
  back uncapped when permanent tunnels auto-restart.
- **Capped transfers are no longer truncated** — the tunnel engine relays `end`
  through to the far socket and Node silently drops writes after it, so a capped
  transfer whose sender closed on finishing (every HTTP response) was delivered
  truncated with no error. The end is now held until the queue has drained.
- **A cap can't buffer the machine to death** — a producer faster than the cap
  cannot be paused (the engine ignores socket backpressure), so a tunnel's
  backlog is bounded at 16 MB; past that the tunnel stops with an actionable
  error instead of piling up until the app is OOM-killed.
- **Client session Up/Down counters were reversed** — client cards showed
  download as upload (the server and UDP paths were already correct).
- **CI: Android SDK install fixed** — `android-actions/setup-android` defaults to
  the legacy `tools` package, which google no longer publishes; pinned to
  `platform-tools`.

</details>

<details id="v0.7.1">
<summary><b>v0.7.1</b> — reliability fixes: append-only event log, updater progress, payload hygiene</summary>

- **Append-only event log** — `log_append` no longer reads + rewrites the whole
  file on every log line; it appends and only trims once the 64 KiB cap is
  exceeded (was O(n²) on long sessions).
- **Updater progress fixed** — the download percentage now accumulates chunk
  lengths across `Progress` events instead of reporting each chunk as a
  fraction of the total (it previously jumped straight to ~99%).
- **Sessions payload strip** — `sessions:list` no longer serializes the
  Livefiles file-server instance alongside the holesail engine; non-serializable
  engine graphs stay out of every RPC response.
- **Filemanager port guard** — a `0`/negative/NaN port now consistently falls
  back to the default 5409 instead of misbehaving.
- **Android glue drift guard** — the boot/foreground-service patch now fails
  loudly if the Tauri template drifted, instead of silently rewriting
  `MainActivity.kt` unchanged while claiming success.
- **Shared error-wrap helper** — `rpc()` and every `saved-*` call now go
  through one `invokeWrapped()` that normalizes Tauri's raw-string rejections.

</details>

<details id="v0.7.0">
<summary><b>v0.7.0</b> — modular codebase + CI guardrails + UI/security polish</summary>

- **Modular codebase** — the renderer (1,791-line monolith), Rust backend
  (1,694-line `lib.rs`), and service worker (769-line file) are each split
  into focused acyclic modules (15 renderer ES modules, 7 Rust modules, 10
  worker CommonJS modules). Same behavior, far easier to fix and extend.
- **CI guardrails** — ESLint (`npm run lint`) and `rustfmt --check` now run
  in CI; Prettier added as an opt-in formatter.
- **Public-mode warning** — unchecking "Private mode" (or pasting a public
  `hs://0000…` key) shows an amber "no encryption" banner.
- **Plain-English errors** — worker/engine errors are mapped to readable
  messages with a hint instead of raw strings; friendlier empty state with
  a CTA.
- **Drag-and-drop folder sharing** — drop a folder on the window to share it.
- **Live per-session traffic stats**: every tunnel card now shows
  cumulative upload/download bytes, live connection count, and a rolling
  throughput sparkline (teal = upload, yellow = download), refreshed ~2×/s
  in place.
- **Peer notifications**: when someone connects to one of your server
  tunnels, the app logs it and shows a toast (rate-limited) with a total
  connection count.
- **Relay-routing badge**: if the DHT can't hole-punch and falls back to a
  relay, the session card shows a "⇄ via relay" badge (higher latency) and
  the peer's address is logged.
- **Per-session bandwidth cap**: Speed limit (KB/s) on Share, Share-a-folder
  and Connect forms caps combined upload+download throughput (token bucket);
  persisted on saved tunnels; shown as "⏱ cap" on the card.
- App icon replaced with a custom flat two-color mark (teal + yellow,
  transparent background).

</details>

<details id="v0.6.0">
<summary><b>v0.6.0</b> — security hardening + flatpak restored</summary>

- Worker-side broad-path guard: filemanager refuses `/`, `~`, home children (defense-in-depth behind the renderer confirm)
- Flatpak fixed (ayatana-ido pc-file cleanup) — CI job restored, bundle ships with releases again
- `livefiles` declared as a direct dependency (was hoisting-dependent)
- `rust-version = 1.91` pinned; saved-import capped at 100 tunnels (+test)
- Fixed: `confirmInline` crash (both guardrails were dead code), ghost saved tunnels on failed start, filemanager password masking, `logAppend` unhandled rejection, saved-tunnel 90s timeout, `find_node` on Windows
- README overhaul: TOC, benefits, known issues, FAQ — all collapsible

</details>

<details id="v0.5.0">
<summary><b>v0.5.0</b> — permanent folder shares + security hardening</summary>

- **Permanent folder shares**: "Permanent" toggle on the Share-a-folder form (fixed key, saved with the tunnel, auto-restarts with the app)
- Saved tunnels (keys + filemanager creds) now live in the **OS keychain** (0600 file fallback), not plaintext JSON
- Broad-path guardrail: sharing `/`, `~`, or a home dir child asks for confirmation
- Worker session cap (50) + RPC method allowlist
- Bare runtime bundled on **Windows/macOS** too — no Node.js needed anywhere

</details>

<details id="v0.4.0">
<summary><b>v0.4.0</b> — DHT preflight + UI polish</summary>

- Connect flow checks the DHT first — clear "no tunnel found" feedback instead of hanging
- Saved-tab online/offline status badges, LAN URL row on server cards
- Fixed reconnect routing for saved sessions, `hs://0000` display for insecure keys
- UI polish: dark-mode safe-area fixes, badges, focus states

</details>

## Known issues & limitations

<details>
<summary>Current rough edges (honest list)</summary>

- **Public mode (`hs://0000…`) has no encryption** — treat it as an unauthenticated TCP relay; anyone with the key can connect
- **No TCP-over-DHT portability guarantee** — like upstream holesail, tunnels are UDP-DHT based; some restrictive networks still block UDP hole-punching (rare; falls back through DHT relays automatically)
- **macOS/Windows bundles are boot-checked in CI, but the apps are unlaunched there** — no Mac or Windows machine here, so "the packaged worker boots under the packaged runtime" is verified and "the window appears" is not. macOS builds are **ad-hoc signed but not notarized**, so the first launch is
  itself a Gatekeeper prompt to allow in System Settings → Privacy & Security
  (CI asserts the signature exists and that it seals the bundled runtime, so a
  downloaded `.dmg` is installable rather than "damaged"; a Developer ID
  certificate plus notarization would remove the prompt and is a paid-account
  decision, not a code change)
- **Flatpak** — ships with releases again (CI job restored in v0.6.0); runtime
  behavior on real desktops is still being validated
- **Bandwidth caps: per-tunnel, or one total for all of them** — the Speed-limit (KB/s) field caps a single tunnel's combined up+down; the Sessions header's **Total speed limit** is a shared budget every tunnel is charged against. There's no per-direction control yet (one combined figure per tunnel, and one total)
- **A cap can't slow a sender it doesn't control** — the engine's TCP piper ignores socket backpressure, so a producer sending faster than the cap cannot be paused. The worker bounds a tunnel's backlog at 16 MB and stops _that_ tunnel with a clear, actionable error rather than buffering the burst into RAM (so for a transfer much larger than that, raise or remove the cap)
- **Tunnel engine: holesail only** — the iroh engine became its own project (github.com/chethan62/iroh-tunnel) because `@number0/iroh`'s NAPI-RS prebuilds cannot load under the Bare runtime this app packages, and shipping it would have meant bundling Node (+~22 MB per installer) for an engine ~7x slower at bulk transfer. Its UDP datagram work, reachability probe and tests went with it
- **File manager sharing is basic** — single root path, one tunnel = one `admin` username with a freshly generated password (both shown in the session card, with a reveal toggle); no multi-user ACLs
- **Session cap is 50** — intentional, prevents fd exhaustion; raise `MAX_SESSIONS`
  in `worker/guards.js` if you truly need more
- **AGPL-3.0 implications** for the bundled holesail engine if you redistribute commercially (see License)

</details>

## FAQ & details

<details>
<summary>How do I reach my PC from my phone?</summary>

Share the port on the PC, copy the `hs://s000…` string, paste it into Connect on the phone (same app on Android, or the holesail CLI). The phone finds the PC over the DHT and tunnels the port — no port forwarding.
</details>

<details>
<summary>Is the traffic really peer-to-peer?</summary>

Yes — both ends register on the public HyperDHT and exchange connection info; the data path is direct. If a direct connection is impossible (double NAT), the DHT relays packets, still encrypted in secure mode.
</details>

<details>
<summary>What does "secure" mode actually encrypt?</summary>

`hs://s000…` keys derive an encryption key; the tunnel payloads are end-to-end encrypted. `hs://0000…` (public) is plaintext — only use it for services you'd expose publicly anyway.
</details>

<details>
<summary>Why is there a separate worker process?</summary>

The holesail engine uses native addons prebuilt for a specific runtime ABI. Running them inside a webview crashes on ABI mismatch. The worker process (Node in dev, bundled Bare runtime in packages) keeps them stable; the GUI just talks JSON-RPC over stdio.
</details>

<details>
<summary>Does the tunnel survive app restart / reboot?</summary>

Permanent tunnels: yes — desktop login autostart and the Android boot receiver restore them. Temporary tunnels get a fresh key each start and are not restored.
</details>

<details>
<summary>What are the system requirements for end users?</summary>

None beyond the OS — packaged builds embed the Bare runtime, so no Node.js. (Development needs Node 18+ and Rust.)
</details>

## Security notes

- Private connection strings are credentials — treat them like SSH keys.
- The GUI runs a local service worker; the renderer is sandboxed
  (`withGlobalTauri`, CSP `default-src 'self'`, `style-src 'unsafe-inline'`) and
  can only talk to it through the whitelisted `rpc` command. Untrusted values
  (keys, hosts, logs) are rendered with `textContent`, never injected as HTML.
- **Recent keys live in the OS keychain on desktop** (Secret Service /
  Keychain / Credential Manager, falling back to a 0600 file if no keychain
  daemon is reachable) **and a 0600 file on Android** — never in web storage.
  The "clear" button wipes the backing store.
- **A folder share listens on every interface**, so it is reachable by anything
  on the same network as well as through the tunnel — that is what makes the
  card's **Copy LAN URL** row real. The barrier is the per-share random password
  behind a `401` challenge (the `admin` username is fixed and public). Change
  `admin`'s password by making a new share. Two consequences of reaching it
  directly, rather than through the tunnel: the LAN leg is **plain HTTP**, so
  the password crosses that network in the clear (the DHT leg is Noise-encrypted
  end to end), and it **bypasses the tunnel's rate limit** — so the file server
  keeps its own counter: eight failed attempts from one client inside a minute
  and that client is answered `429` with a `Retry-After` until the window
  passes, a correct password clears the counter, and while the window is open
  that client is refused even with the right password. Traffic arriving through
  the tunnel is not counted at all: the tunnel dials the server over loopback,
  so every remote visitor would share that one address, and a single guesser
  would hold the share's real recipient out. Neither applies if you hand over
  the invite link instead of the LAN URL.
- **The share is read-only and confined to the folder you chose.** Every `..`
  segment is dropped however it is encoded, and containment is then decided on
  the **resolved real path**, so a symlink inside the shared folder that points
  outside it (at `/etc`, at `$HOME`, at another disk) is refused with `404`
  rather than followed. Links that stay inside the folder still work.

## Acknowledgements

- [holesail](https://github.com/holesail/holesail) — the peer-to-peer
  TCP/UDP tunnel engine this app is a GUI for (**AGPL-3.0** — see the license
  note below).
- **`worker/fileserver.js`** — the HTTP file server behind folder sharing, and
  this repo's own (MIT): read-only, confined to the shared folder (`..` dropped,
  real paths required to stay inside it), with `Range`/`HEAD` support.
  It replaced `livefiles` (GPLv3, which every installer had been redistributing
  without its licence text) in v0.12.5 — see that changelog entry. Nothing to
  vendor for it, and no separate copy of a licence to keep in sync.
- [Bare](https://github.com/holepunchto/bare) — holepunch's JavaScript
  runtime; powers the Android and embedded-Linux backends so end users don't
  need Node.js (Apache-2.0).
- [HyperDHT](https://github.com/holepunchto/hyperdht), [udx-native](https://github.com/holepunchto/udx-native)
  and [sodium-native](https://github.com/holepunchto/sodium-native) — the
  encrypted DHT and networking stack underneath (MIT/Apache-2.0).
- [Tauri](https://tauri.app) — the desktop/mobile framework (MIT/Apache-2.0).
- The app icon is a custom flat sailboat (orange hull, cyan jib, brown mast and
  boom, transparent background), designed for this project; master artwork in
  `src-tauri/icons/source.png`, regenerable via `tauri icon`. The Android launcher
  icons come from the same master via `scripts/android-icons.sh`, which insets the
  adaptive **foreground** to 70% of its canvas — Android only ever shows the inner
  ~66% of that layer, so a full-bleed mark renders jammed against the circle.

## License

[MIT](LICENSE) © 2026 chethan62 — for this project's own code.

**Everything that ships is permissive.** The tunnel engine is this repository's
own code (`worker/engine/hs.js`) over `hyperdht` (MIT), `z32` (MIT) and
`@holesail/hyper-cmd-lib-net` (Apache-2.0), which owns the TCP/UDP piping. No
package in the payload is copyleft:

- The AGPL-3.0 `holesail` package — and the GPL-3.0 `holesail-server`,
  `holesail-logger` and `barely-colours` it dragged in — _were_ the engine until
  v0.13.0. That engine now implements the same protocol directly, so they are
  gone from the dependency tree rather than vendored or pruned around.
- Folder sharing's HTTP file server is this repository's own code
  (`worker/fileserver.js`, MIT): it replaced `livefiles` (GPLv3), which only
  holesail's CLI used.
- `scripts/prepare-resources.mjs` refuses to build if a copyleft package appears
  in the bundled tree, and `scripts/licence-check.py` verifies the shipped
  payload carries none — CI runs it on every build, on the deb and AppImage trees
  and on the APK's. `--self-test` proves the check can fail.

So no source-availability obligation attaches to redistributing this app's
installers. (A description of the licences, not legal advice.)

Every other bundled package is permissive (MIT/Apache-2.0) and ships its own
`LICENSE` inside the bundled `node_modules`; this project's own code stays MIT.
