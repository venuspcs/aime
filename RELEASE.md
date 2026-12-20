# AIME 3.2.2

AIME, the offline AI super-agent, for your own Linux and Windows computers, with Private Shared Memory: your saved facts, preferences and notes on all your computers, end-to-end encrypted, on any network. Chat, write and run code, search your files and ZIM libraries, make images, and link machines so they share the work, without sending your data to the cloud.

Free and open source.

**Watch the demo:** [AIME 3.1.0 Private Shared Memory on YouTube](https://youtu.be/HMmX4LKE3-I)

## Downloads

- [AIME 3.2.2 release](https://github.com/venuspcs/aime/releases/tag/v3.2.2)
  - `AIME-3.2.2-x86_64.flatpak` (Intel/AMD)
  - `AIME-3.2.2-aarch64.flatpak` (ARM64 / Raspberry Pi)
  - `AIME-3.2.2-win-x64.msi` (Windows x64, recommended)
  - `AIME-3.2.2-win-x64.zip` (Windows x64, no installer)
  - `SHA256SUMS` / `SHA256SUMS.txt`
  - `SHA256SUMS.sig` (Ed25519 signature of the checksums, checked by AIME's updater)

```
74be5d1082c424fabe5162c83e6e0771b2f430d6af0405a00ca32a5d9d846536  AIME-3.2.2-x86_64.flatpak
915a3bd72bda49d7a2e78398d69934eb49d7327d0a3f0aac51178cdb975e861c  AIME-3.2.2-aarch64.flatpak
da37a72f252e865b24695bed13045a45ab7a1ebab8f357fb9b405c1c59c93fea  AIME-3.2.2-win-x64.msi
30966754f695ff7b09656586d2626c7e483f02f2c7e5ca0d987fb20b1bcaa989  AIME-3.2.2-win-x64.zip
```

## Install

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum -c --ignore-missing SHA256SUMS
flatpak install --user AIME-3.2.2-x86_64.flatpak   # or AIME-3.2.2-aarch64.flatpak
flatpak run io.github.venuspcs.AIME
```

From 3.0.2, **About > Check for updates** finds this release. Coming from 3.0.0 or older, install 3.2.2 once with the commands above.

## Windows (x64)

Double-click `AIME-3.2.2-win-x64.msi` (per user, no administrator or UAC), or unzip `AIME-3.2.2-win-x64.zip` and run `Install-AIME.cmd`. Check the SHA-256 first with `certutil -hashfile AIME-3.2.2-win-x64.msi SHA256`. The files are not code-signed yet, so SmartScreen may warn. See [README.md](README.md#install-on-windows-x64).

## New in 3.2.2

- Seamless updates: AIME updates the copy that is actually installed, system-wide or per user, so reopening always starts the new version
- Automatic restart: after an update or rollback, AIME restarts herself into the new version on Linux and Windows
- The real version everywhere: About, the update check and the service all read the version from one source, so they always match the installed release
- Signed downloads: every download ships `SHA256SUMS.sig` (Ed25519), checked by AIME's built-in updater

Everything from 3.1.0 stays: Private Shared Memory (off by default), the native Windows x64 app, the Library, offline maps, local images, bots, Team and linked computers.

Full details: [CHANGELOG.md](CHANGELOG.md).

## Security

AIME never runs as root. Coding jobs are sandboxed with no network. LAN features stay on your network. Private Shared Memory is off unless you turn it on. When it is on, your passphrase and keys never leave your computer, and the sync server ([server/private-memory](server/private-memory)) only ever sees encrypted data.
