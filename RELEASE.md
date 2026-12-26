# AIME 3.5.0

AIME, the offline AI super-agent, for your own Linux and Windows computers. **AIME 3.5.0 now has Grok Build built in, completely offline, with no API key or subscription needed.** The Code page runs Grok Build, the open-source coding agent, on AIME's own local models, and it runs on Linux (x86_64 and ARM64). AIME opens at about 1430x988, and rows of controls wrap instead of overlapping on smaller windows.

Free and open source.

## Downloads

- [AIME 3.5.0 release](https://github.com/venuspcs/aime/releases/tag/v3.5.0)
  - `AIME-3.5.0-x86_64.flatpak` (Intel/AMD)
  - `AIME-3.5.0-aarch64.flatpak` (ARM64 / Raspberry Pi)
  - `AIME-3.5.0-win-x64.msi` (Windows x64, recommended)
  - `AIME-3.5.0-win-x64.zip` (Windows x64, no installer)
  - `SHA256SUMS` / `SHA256SUMS.txt`
  - `SHA256SUMS.sig` (Ed25519 signature of the checksums, checked by AIME's updater)

```
3f484561c05ecabfb5530c101a86899c84105506f5f7dc2779b6def23cf34a3d  AIME-3.5.0-x86_64.flatpak
88e8db64e74ecf7129db772c5b8af3ea2793e50df02461e4ef517a96944265b6  AIME-3.5.0-aarch64.flatpak
732b375705aa0a06dbb707c7e3290bbdb68556218cfaf3fc63f9166e3cec2570  AIME-3.5.0-win-x64.msi
bdc5186fed5d7e3ebe576138a6e6ce47d077dc7ee2e8f9c226df820427f04f78  AIME-3.5.0-win-x64.zip
```

## Install

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum -c --ignore-missing SHA256SUMS
flatpak install --user AIME-3.5.0-x86_64.flatpak   # or AIME-3.5.0-aarch64.flatpak
flatpak run io.github.venuspcs.AIME
```

From 3.0.2, **About > Check for updates** finds this release. Coming from 3.0.0 or older, install 3.5.0 once with the commands above.

## Windows (x64)

Windows users get AIME from the Microsoft Store: <https://apps.microsoft.com/detail/9P4RV4B939R8>. The Store installs and updates the app. The MSI and ZIP on the GitHub release are the same Windows x64 app for people who install from GitHub. Double-click `AIME-3.5.0-win-x64.msi` (per user, no administrator or UAC), or unzip `AIME-3.5.0-win-x64.zip` and run `Install-AIME.cmd`. Check the SHA-256 first with `certutil -hashfile AIME-3.5.0-win-x64.msi SHA256`. The files are not code-signed yet, so SmartScreen may warn. See [README.md](README.md#install-on-windows-x64).

The Code page's Grok Build agent runs on Linux (x86_64 and ARM64). It is not available on Windows in 3.5.0.

## New in 3.5.0

- **Grok Build built in:** the Code page runs Grok Build 1.0.45 (Apache 2.0) on AIME's own local models, completely offline, with no API key or subscription needed. It works only inside the project folder you pick, in a sandbox with no network, and shows streaming output, tool calls and file changes. The Code page runs on Linux (x86_64 and ARM64).
- **Default window:** AIME opens at about 1430x988, and rows of controls wrap instead of overlapping on smaller windows.

Everything from 3.4.0 stays: the redesigned sidebar and Home info panel, the light and dark themes, Private Shared Memory (off by default), the native Windows x64 app, the Library, offline maps, local images, bots, Team and linked computers.

Full details: [CHANGELOG.md](CHANGELOG.md).

## Security

AIME never runs as root. Coding jobs are sandboxed with no network. LAN features stay on your network. Private Shared Memory is off unless you turn it on. When it is on, your passphrase and keys never leave your computer, and the sync server ([server/private-memory](server/private-memory)) only ever sees encrypted data.
