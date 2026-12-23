# AIME: the offline AI super-agent

**Meet AIME (say "Amy"), the offline AI super-agent.** She is free, private AI that lives on your own computer. Chat, write and run code, search your offline library, read maps, make pictures, and link your computers so they share the work, all with local models and no account, no subscription and no cloud.

Built by a disabled Navy veteran. Free and open source.

**Current version: AIME 3.3.0** (released December 23, 2026), as a Flatpak for Linux on Intel/AMD (x86_64) and ARM64 (aarch64, including Raspberry Pi), and as a native desktop app for Windows x64.

[Download AIME 3.3.0](https://github.com/venuspcs/aime/releases/tag/v3.3.0) · [Watch the Cyberdeck OS 2 walkthrough](https://youtu.be/j5BixHKhTME) · [Watch the AIME 3.1.0 demo](https://youtu.be/HMmX4LKE3-I) · [AIME on veteranprepper.org](https://www.veteranprepper.org/p/aime-offline-ai-agent.html) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md)

## Watch: Cyberdeck OS 2 - Your Private Digital Fortress

[![Watch Cyberdeck OS 2: Your Private Digital Fortress on YouTube](https://img.youtube.com/vi/j5BixHKhTME/hqdefault.jpg)](https://youtu.be/j5BixHKhTME)

**[Watch the full Cyberdeck OS 2 walkthrough on YouTube](https://youtu.be/j5BixHKhTME)**: see AIME, the offline AI super-agent, running on Cyberdeck OS 2 starting at [05:27](https://youtu.be/j5BixHKhTME?t=327), alongside CyberShield, CyberNAS and the Windows 11-style desktop.

## Watch the demo: AIME 3.1.0 Private Shared Memory

[![Watch the AIME 3.1.0 Private Shared Memory demo on YouTube](https://img.youtube.com/vi/HMmX4LKE3-I/hqdefault.jpg)](https://youtu.be/HMmX4LKE3-I)

**[Watch the AIME 3.1.0 demo on YouTube](https://youtu.be/HMmX4LKE3-I)**: see Private Shared Memory carry what you tell AIME from one computer to another, end-to-end encrypted.

## Screenshots

| | |
| --- | --- |
| ![AIME Home: chat, start a project, or talk to her](docs/screenshots/aime-home.jpg) | ![A real answer from a local model](docs/screenshots/aime-chat-answer.jpg) |
| **Home.** Chat, start a project, or talk to her. | **A real answer.** Asked and answered on a local model. |
| ![A coding job at work](docs/screenshots/aime-coding-job.jpg) | ![The model database](docs/screenshots/aime-model-database.jpg) |
| **A coding job.** The job log shows each step. | **Model database.** Search, filter by what fits, download after you confirm. |
| ![Memory notes](docs/screenshots/aime-memory.jpg) | ![Linked computers](docs/screenshots/aime-peers.jpg) |
| **Memory.** Notes you save go into every chat. | **Peers.** Linked computers on your own network. |

## Why AIME

Paid AI services add up fast, and they stop working the moment the internet does. AIME is built for people who want a helper that is free, private and still there when the grid isn't.

- **No cloud, no subscription.** She uses free local models through [Ollama](https://ollama.com), and can also use her bundled llama.cpp engine. Chats, memory notes, jobs, libraries and models stay on your computers.
- **Never root.** AIME doesn't run as root and doesn't keep your password. If a step needs an administrator, your own desktop asks and you approve or deny it.
- **Nothing downloads without a yes.** Models, voice files, ZIM libraries and tools wait until you agree, and every download shows its size first.
- **Your data stays yours.** Nothing leaves your computer unless you turn on Private Shared Memory yourself, and then only end-to-end encrypted data that only your own computers can read.

## What AIME can do

### Talk to her, type to her
Ask a question in plain words and get an answer from a model running on your own computer. Turn voice on and say "Amy" or press the talk key, and she speaks her answers out loud. Chat can pick a model for you on Auto, or you can choose one yourself.

### Find and run local models
You don't need to know model names. The Local AI page has a model database that searches the Ollama library and Hugging Face GGUF models, and can show only the models that fit this machine. Pick several, see the total size, and confirm once. No model comes bundled, so you choose what lives on your drive.

The [AIME Test Suite](https://github.com/venuspcs/aime-test-suite) tools pack installs from **Local AI > Tools**.

### A coding helper that stays in its lane
Ask for an app or a script in chat and AIME starts a coding job that writes real files in your project folder. The coding agent runs in a sandbox with no network and no access to the rest of the computer. She checks her own work: a job isn't done until AIME has watched the program actually run. She can also rebuild an app or a website from a written spec, a file or a screenshot.

### Your whole library, offline
Music, videos, ebooks, notes and ZIM encyclopedias, all searchable from one Library tab. Open a whole ZIM in your browser from a small offline server that runs on your own computer, and download new ZIMs from the Kiwix catalog when you want them.

### Offline maps and local images
Cut a region out of an offline world map and view it right inside AIME. Make images with a local Stable Diffusion engine that you download in the app when you want it (x86_64).

### Bots and a Team
The Bots tab gives you ready-made helpers for everyday tasks, and you can shape them to fit how you work. The Team plans a job, works the steps, and reviews the answer before it reaches you, all on your own models.

### Private Shared Memory: your memory on all your computers, end-to-end encrypted (new in 3.1.0, optional)
Turn on **Settings > Private Shared Memory**, create an AIME Sync Account (a username and a strong passphrase), and sign in to the same account on any of your other AIME computers, even on a different network.

- **Remember anything, everywhere:** type "Remember my truck is a white 2021 Ford F150" on one computer and ask "what truck do I have" on another.
- **What syncs:** facts you ask her to remember, your preferences, your memory notes, short summaries of finished coding jobs, and deletes. Chats and files never sync.
- **Zero-knowledge:** everything is encrypted on your computer with AES-256-GCM before it leaves. Your passphrase is turned into keys on your computer (scrypt, then HKDF), and it never leaves it. The sync server only stores scrambled data, so even someone with the whole database could not read a word of your memory.
- **Your devices, your call:** see every linked device, revoke one, sign out, change your passphrase, or delete the account and everything on the server.
- **Recovery key:** shown once when you create the account, for the day you forget your passphrase.
- **Offline-safe:** no connection? Memory saves on your computer and syncs later. Chat always works locally.

It is **off by default**. Off means AIME makes zero network calls for memory. The sync server's code is in [server/private-memory](server/private-memory), so anyone can check what it stores.

### She remembers what you tell her
Save a memory note once and she uses it in every chat. Notes and jobs stay in your own user folder, so they survive an upgrade.

### Link your computers, Intel and ARM together
Pair AIME on more than one machine with a code you type on both. Linked computers share models and can hand a job to the one that fits best. Pairing works across x86_64 and ARM64, so a Raspberry Pi can lean on the big desktop in the next room. It is off until you set it up.

### Updates you control
In About, pick Manual, Daily, Weekly, Monthly or Never. The updater picks the Flatpak that matches your CPU, checks the download and its Ed25519 release signature, installs it for your user, and keeps the previous version so you can roll back.

## Install on Linux (Flatpak)

Any Linux computer with Flatpak can run AIME. Cyberdeck OS is not required. It takes a few minutes and never needs root.

1. Install Flatpak if you don't have it, and add Flathub:
   ```sh
   flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
   ```
2. Download the file for your CPU from the [AIME 3.3.0 release](https://github.com/venuspcs/aime/releases/tag/v3.3.0), plus `SHA256SUMS` (and `SHA256SUMS.sig` if you want to check the release signature), into the same folder:
   - `AIME-3.3.0-x86_64.flatpak` for Intel and AMD PCs (about 312 MB)
   - `AIME-3.3.0-aarch64.flatpak` for ARM64 and Raspberry Pi (about 300 MB)
3. Check the download (it should say `OK` next to your file):
   ```sh
   sha256sum -c --ignore-missing SHA256SUMS
   ```
4. Install and start it:
   ```sh
   flatpak install --user AIME-3.3.0-x86_64.flatpak     # or AIME-3.3.0-aarch64.flatpak
   flatpak run io.github.venuspcs.AIME
   ```

Checksums:

The SHA-256 checksums of these files are in `SHA256SUMS` and `SHA256SUMS.txt` on the [AIME 3.3.0 release](https://github.com/venuspcs/aime/releases/tag/v3.3.0), signed with `SHA256SUMS.sig`.

Upgrading from an older AIME keeps your chat, memory, jobs and settings. From 3.0.2 on, use **About > Check for updates**; on 3.0.0 or older, install 3.0.2 once with the steps above. Remove AIME with `flatpak uninstall --user io.github.venuspcs.AIME`.

Older versions: [all releases](https://github.com/venuspcs/aime/releases). AIME 2.x and earlier are on the [cyberdeck-os releases page](https://github.com/venuspcs/cyberdeck-os/releases).

## Install on Windows (x64)

AIME 3.3.0 is a native Windows desktop app: the same PyQt6 window as on Linux, with AIME's bundled Vulkan llama.cpp engine and support for Ollama. It runs on 64-bit Windows (Intel/AMD). It installs for your user only, needs no administrator rights and shows no UAC prompt.

1. Download from the [AIME 3.3.0 release](https://github.com/venuspcs/aime/releases/tag/v3.3.0), plus `SHA256SUMS.txt`:
   - `AIME-3.3.0-win-x64.msi` (recommended, about 307 MB)
   - `AIME-3.3.0-win-x64.zip` (about 291 MB), if you prefer not to use an installer
2. Check the download in PowerShell (compare the result with `SHA256SUMS.txt`):
   ```powershell
   Get-FileHash .\AIME-3.3.0-win-x64.msi -Algorithm SHA256
   ```
   or in Command Prompt: `certutil -hashfile AIME-3.3.0-win-x64.msi SHA256`
3. Install:
   - **MSI (recommended):** double-click `AIME-3.3.0-win-x64.msi`. AIME goes to `%LOCALAPPDATA%\AIME`, with shortcuts on the Desktop and in the Start Menu, and an entry in **Settings > Apps > Installed apps**.
   - **ZIP:** unzip `AIME-3.3.0-win-x64.zip` anywhere and double-click `Install-AIME.cmd` (no administrator needed).
4. Open **AIME** from the Desktop or Start Menu.

Checksums:

The SHA-256 checksums of these files are in `SHA256SUMS` and `SHA256SUMS.txt` on the [AIME 3.3.0 release](https://github.com/venuspcs/aime/releases/tag/v3.3.0), signed with `SHA256SUMS.sig`.

Good to know on Windows:

- **SmartScreen:** the Windows files are not code-signed yet, so Windows SmartScreen may warn on first run. Check the SHA-256 first, then choose **More info > Run anyway** if it matches.
- **Local models:** install Ollama for your user with `winget install --id Ollama.Ollama --scope user`, or let AIME use her bundled llama.cpp engine.
- **Voice:** the local voice stack (speaking answers, speech input and the "hey jarvis" wake word) installs from inside the app, for your user only, after you agree.
- **Peers:** linked computers pair over TCP 8766 / UDP 8767. If another machine cannot see this one, allow those ports for your Private network in Windows Firewall. Never open them to the internet.
- **Private Shared Memory** works on Windows too, and is off by default.
- **Not on Windows in 3.3.0:** agent (coding) jobs, the Ask Cyberdeck helper, and a few Linux-only Local AI tools (VoiceBox, YuE2, FreeVideo, Hermes).
- **Updates:** **About > Check for updates** can install a newer `-win-x64.msi` after checking its SHA-256.
- **Uninstall:** **Settings > Apps > Installed apps > AIME > Uninstall**. Your settings, memory and projects are kept.

Windows on ARM64 is still to come. See the [roadmap](ROADMAP.md). Details: [`windows/README-WINDOWS.txt`](windows/README-WINDOWS.txt).

## Build from source

The Flatpak manifest is [`flatpak/io.github.venuspcs.AIME.yml`](flatpak/io.github.venuspcs.AIME.yml). It builds on x86_64 and aarch64.

```sh
sh flatpak/build.sh
```

The script stamps the commit, builds with `flatpak-builder`, and writes `AIME-<version>-<arch>.flatpak` and its checksum. Build each CPU's bundle on a machine with that CPU. See [CONTRIBUTING.md](CONTRIBUTING.md) for the tests.

## What's in this repository

| Path | What it is |
| --- | --- |
| `src/` | The AIME service (Node.js): chat, jobs, models, peers, Library, maps, images, bots, Team and optional Private Shared Memory (`src/privmem.mjs`) |
| `desktop/` | The desktop window (Python, PyQt6) |
| `gui/` | The web interface served to the window |
| `flatpak/` | Flatpak manifest, launcher, desktop files and metadata, and `build.sh` |
| `windows/` | Windows x64 app launcher, per-user MSI definition, install/uninstall scripts, build script and Windows tests |
| `host/` | Optional host helper package (`aime-priv`) |
| `assets/` | Icons and fonts |
| `test/` | Automated tests |
| `docs/` | Screenshots and older release notes |

## Links

- AIME on veteranprepper.org: <https://www.veteranprepper.org/p/aime-offline-ai-agent.html>
- Cyberdeck OS, the free Linux system built on Debian that AIME was made for: <https://github.com/venuspcs/cyberdeck-os>
- AIME Test Suite: <https://github.com/venuspcs/aime-test-suite>
- Earlier AIME releases: <https://github.com/venuspcs/cyberdeck-os/releases>

## Donate

AIME is free, with no ads, no account and no subscription. If she helps you, please consider supporting her development. The goal is $150 a month.

**[Sponsor AIME on GitHub](https://github.com/sponsors/venuspcs)**

The Donate button is always in the bottom right corner of the app, and the About page has a Donate section too.

## License

AIME is licensed under the GNU General Public License v3.0 or later ([LICENSE](LICENSE)). Documentation is under CC BY 4.0 ([LICENSE-docs](LICENSE-docs)).
