# AIME 3.2.0

AIME, the offline AI super-agent, for your own Linux and Windows computers, with Private Shared Memory: your saved facts, preferences and notes on all your computers, end-to-end encrypted, on any network. Chat, write and run code, search your files and ZIM libraries, make images, and link machines so they share the work, without sending your data to the cloud.

Free and open source.

**Watch the demo:** [AIME 3.1.0 Private Shared Memory on YouTube](https://youtu.be/HMmX4LKE3-I)

## Downloads

- [AIME 3.2.0 release](https://github.com/venuspcs/aime/releases/tag/v3.2.0)
  - `AIME-3.2.0-x86_64.flatpak` (Intel/AMD)
  - `AIME-3.2.0-aarch64.flatpak` (ARM64 / Raspberry Pi)
  - `AIME-3.2.0-win-x64.msi` (Windows x64, recommended)
  - `AIME-3.2.0-win-x64.zip` (Windows x64, no installer)
  - `SHA256SUMS` / `SHA256SUMS.txt`
  - `SHA256SUMS.sig` (Ed25519 signature of the checksums, checked by AIME's updater)

```
610bc0eb8b5c81b00f117c978f72ac12bd02a2a4e7e939042a8835a990bda540  AIME-3.2.0-x86_64.flatpak
a4c76bf0f91eedca227283695ed0e530819a4283b8b06547fc00c1c9f0ca6c3b  AIME-3.2.0-aarch64.flatpak
5b247518d72e1df4ec19dde952fac06378145c7bf11e83cb88424accdf4aa4ca  AIME-3.2.0-win-x64.msi
4d59f9d3209a7006110d4bdd8c21e4380eaaf177bd0a0bc86b9ce393369fbb36  AIME-3.2.0-win-x64.zip
```

## Install

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum -c --ignore-missing SHA256SUMS
flatpak install --user AIME-3.2.0-x86_64.flatpak   # or AIME-3.2.0-aarch64.flatpak
flatpak run io.github.venuspcs.AIME
```

From 3.0.2, **About > Check for updates** finds this release. Coming from 3.0.0 or older, install 3.2.0 once with the commands above.

## Windows (x64)

Double-click `AIME-3.2.0-win-x64.msi` (per user, no administrator or UAC), or unzip `AIME-3.2.0-win-x64.zip` and run `Install-AIME.cmd`. Check the SHA-256 first with `certutil -hashfile AIME-3.2.0-win-x64.msi SHA256`. The files are not code-signed yet, so SmartScreen may warn. See [README.md](README.md#install-on-windows-x64).

## New in 3.2.0

- Signed releases: every download ships `SHA256SUMS.sig`, and AIME's built-in updater checks it against AIME's bundled release key before installing
- Verified rollback: the updater checks the saved checksum before restoring a previous version
- Pinned downloads: Local AI and voice downloads are tied to exact versions and digests, and catalog rows show whether a download is pinned
- Safer links: links in Chat and Bots ask you to confirm the full address before they open, and only `http://` and `https://` links can open
- Steadier local-model sessions for long coding and analysis jobs
- Opens to About/Donate on first run only, and straight to Home after that, with the Donate button always in the bottom right corner

Everything from 3.1.0 stays: Private Shared Memory (off by default), the native Windows x64 app, the Library, offline maps, local images, bots, Team and linked computers.

Full details: [CHANGELOG.md](CHANGELOG.md).

## Security

AIME never runs as root. Coding jobs are sandboxed with no network. LAN features stay on your network. Private Shared Memory is off unless you turn it on. When it is on, your passphrase and keys never leave your computer, and the sync server ([server/private-memory](server/private-memory)) only ever sees encrypted data.
