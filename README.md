# AIME: Offline AI Agent

**Meet AIME (say "Amy").** She is free, private AI that lives on your own computer. Chat, write and run code, search your offline library, read maps, make pictures, and link your computers so they share the work, all with local models and no account, no subscription and no cloud.

Built by a disabled Navy veteran. Free and open source.

**Current version: AIME 3.0.2** (released December 16, 2026), as a Flatpak for Linux on Intel/AMD (x86_64) and ARM64 (aarch64, including Raspberry Pi).

[Download AIME 3.0.2](https://github.com/venuspcs/aime/releases/tag/v3.0.2) · [AIME on veteranprepper.org](https://www.veteranprepper.org/p/aime-offline-ai-agent.html) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md)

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
- **Your data stays yours.** Nothing is sent to a cloud service unless you turn on Meko mode yourself.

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

### Meko mode: one shared memory for all your AIMEs (new in 3.0.1, sharper recall in 3.0.2, optional)
Turn on **Settings > Meko shared memory**, paste your own [Meko](https://mekodata.ai) API key, and AIME plugs into a shared context layer:

- **Context in:** before each chat reply, one Meko search across your memories, knowledge base and past chats feeds the best matches to your local model.
- **Decision traces out:** every reply is saved with why the router picked that model, what context it found and the token count. Coding jobs save their plan, report and changed files.
- **Memory everywhere:** memory notes you save become Meko memories, so every machine that shares the datapack knows them.
- **Remember anything:** type "Remember my truck is a white 2021 Ford F150" and she saves it and says so. Ask "what truck do I have" later, in any chat, on any of your machines.
- **Offline-safe:** no connection, no problem. Writes wait on your computer and go out later, and chat keeps working locally.

It is **off by default**. Off means no call leaves your computer. Your key is stored in its own file with mode 600, never logged and never shared with linked computers.

### She remembers what you tell her
Save a memory note once and she uses it in every chat. Notes and jobs stay in your own user folder, so they survive an upgrade.

### Link your computers, Intel and ARM together
Pair AIME on more than one machine with a code you type on both. Linked computers share models and can hand a job to the one that fits best. Pairing works across x86_64 and ARM64, so a Raspberry Pi can lean on the big desktop in the next room. It is off until you set it up.

### Updates you control
In About, pick Manual, Daily, Weekly, Monthly or Never. The updater picks the Flatpak that matches your CPU, checks the download, installs it for your user, and keeps the previous version so you can roll back.

## Install on Linux (Flatpak)

Any Linux computer with Flatpak can run AIME. Cyberdeck OS is not required. It takes a few minutes and never needs root.

1. Install Flatpak if you don't have it, and add Flathub:
   ```sh
   flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
   ```
2. Download the file for your CPU from the [AIME 3.0.2 release](https://github.com/venuspcs/aime/releases/tag/v3.0.2), plus `SHA256SUMS`, into the same folder:
   - `AIME-3.0.2-x86_64.flatpak` for Intel and AMD PCs (about 304 MB)
   - `AIME-3.0.2-aarch64.flatpak` for ARM64 and Raspberry Pi (about 289 MB)
3. Check the download (it should say `OK` next to your file):
   ```sh
   sha256sum -c --ignore-missing SHA256SUMS
   ```
4. Install and start it:
   ```sh
   flatpak install --user AIME-3.0.2-x86_64.flatpak     # or AIME-3.0.2-aarch64.flatpak
   flatpak run io.github.venuspcs.AIME
   ```

Checksums:

```
f931a6f42814d0f0c6f8c0d89ecc4304a39634d27e23549375bd9b9cb9cfc300  AIME-3.0.2-x86_64.flatpak
10ca83b60ac89779c1235eba636b4a77d40857e360ec857b87a452cdd8ed2be3  AIME-3.0.2-aarch64.flatpak
```

Upgrading from an older AIME keeps your chat, memory, jobs and settings. From 3.0.2 on, use **About > Check for updates**; on 3.0.0 or older, install 3.0.2 once with the steps above. Remove AIME with `flatpak uninstall --user io.github.venuspcs.AIME`.

Older versions: [all releases](https://github.com/venuspcs/aime/releases). AIME 2.x and earlier are on the [cyberdeck-os releases page](https://github.com/venuspcs/cyberdeck-os/releases).

## Windows: coming January 2027

AIME for Windows is coming in January 2027, for both x86-64 and ARM64. From then on, every AIME release goes out for Linux and Windows together. See the [roadmap](ROADMAP.md).

## Build from source

The Flatpak manifest is [`flatpak/io.github.venuspcs.AIME.yml`](flatpak/io.github.venuspcs.AIME.yml). It builds on x86_64 and aarch64.

```sh
sh flatpak/build.sh
```

The script stamps the commit, builds with `flatpak-builder`, and writes `AIME-<version>-<arch>.flatpak` and its checksum. Build each CPU's bundle on a machine with that CPU. See [CONTRIBUTING.md](CONTRIBUTING.md) for the tests.

## What's in this repository

| Path | What it is |
| --- | --- |
| `src/` | The AIME service (Node.js): chat, jobs, models, peers, Library, maps, images, bots, Team and optional Meko mode (`src/meko.mjs`) |
| `desktop/` | The desktop window (Python, PyQt6) |
| `gui/` | The web interface served to the window |
| `flatpak/` | Flatpak manifest, launcher, desktop files and metadata, and `build.sh` |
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
