# AIME 3.3.0

AIME, the offline AI super-agent, for your own Linux and Windows computers, with Private Shared Memory: your saved facts, preferences and notes on all your computers, end-to-end encrypted, on any network. Chat, write and run code, search your files and ZIM libraries, make images, and link machines so they share the work, without sending your data to the cloud.

Free and open source.

**Watch the demo:** [AIME 3.1.0 Private Shared Memory on YouTube](https://youtu.be/HMmX4LKE3-I)

## Downloads

- [AIME 3.3.0 release](https://github.com/venuspcs/aime/releases/tag/v3.3.0)
  - `AIME-3.3.0-x86_64.flatpak` (Intel/AMD)
  - `AIME-3.3.0-aarch64.flatpak` (ARM64 / Raspberry Pi)
  - `AIME-3.3.0-win-x64.msi` (Windows x64, recommended)
  - `AIME-3.3.0-win-x64.zip` (Windows x64, no installer)
  - `SHA256SUMS` / `SHA256SUMS.txt`
  - `SHA256SUMS.sig` (Ed25519 signature of the checksums, checked by AIME's updater)

```
f3732920b61c1fb38848db2a7ddb7592f50efc07db357e9fc81f33d69aacec60  AIME-3.3.0-x86_64.flatpak
3d08a939754eb9aac544df60e0e89f2638be65c68ffdad65597c97f3183b435c  AIME-3.3.0-aarch64.flatpak
bd3f1140da637bae92420ca65fc2c8023ef2078644c833cf409482bdd4b5eb3b  AIME-3.3.0-win-x64.msi
e337c470e08e7c1e14fc3a00ffa9c69655e915549cd0a38293b8c383cf3041db  AIME-3.3.0-win-x64.zip
```

## Install

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum -c --ignore-missing SHA256SUMS
flatpak install --user AIME-3.3.0-x86_64.flatpak   # or AIME-3.3.0-aarch64.flatpak
flatpak run io.github.venuspcs.AIME
```

From 3.0.2, **About > Check for updates** finds this release. Coming from 3.0.0 or older, install 3.3.0 once with the commands above.

## Windows (x64)

Double-click `AIME-3.3.0-win-x64.msi` (per user, no administrator or UAC), or unzip `AIME-3.3.0-win-x64.zip` and run `Install-AIME.cmd`. Check the SHA-256 first with `certutil -hashfile AIME-3.3.0-win-x64.msi SHA256`. The files are not code-signed yet, so SmartScreen may warn. See [README.md](README.md#install-on-windows-x64).

## New in 3.3.0

- Five-control agent security: Separation of Authority (automatic secret redaction and strict agent environment isolation), Observation-Bound Actions (screen and file-state preflight checks), Reconciliation Instead of Replay (write-ahead action journal), Exact-Call Single-Use Approvals, and Evidence-Gated Completion.
- HTTPS downgrade protection: AIME refuses redirects that would send a secure HTTPS request on to plain HTTP.
- About tab on first run only: AIME opens on the About/Donate tab the first time it starts, and on its main tab after that. Donate stays in the bottom right.
- Model list dropdown: the llama.cpp engine's model list no longer adds typed text as a new entry, shows up to 15 models, and has a button that opens the list.
- Linux install fix: the Flatpak bundles are exported so they install cleanly, and the "Get libraries" (offline libraries) window is complete again.

Everything from 3.2.3 stays: Private Shared Memory (off by default), the native Windows x64 app, the Library, offline maps, local images, bots, Team and linked computers.

Full details: [CHANGELOG.md](CHANGELOG.md).

## Security

AIME never runs as root. Coding jobs are sandboxed with no network. LAN features stay on your network. Private Shared Memory is off unless you turn it on. When it is on, your passphrase and keys never leave your computer, and the sync server ([server/private-memory](server/private-memory)) only ever sees encrypted data.
