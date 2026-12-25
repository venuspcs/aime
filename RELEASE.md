# AIME 3.4.0

AIME, the offline AI super-agent, for your own Linux and Windows computers, with Private Shared Memory: your saved facts, preferences and notes on all your computers, end-to-end encrypted, on any network. Chat, write and run code, search your files and ZIM libraries, make images, and link machines so they share the work, without sending your data to the cloud.

Free and open source.

## Downloads

- [AIME 3.4.0 release](https://github.com/venuspcs/aime/releases/tag/v3.4.0)
  - `AIME-3.4.0-x86_64.flatpak` (Intel/AMD)
  - `AIME-3.4.0-aarch64.flatpak` (ARM64 / Raspberry Pi)
  - `AIME-3.4.0-win-x64.msi` (Windows x64, recommended)
  - `AIME-3.4.0-win-x64.zip` (Windows x64, no installer)
  - `SHA256SUMS` / `SHA256SUMS.txt`
  - `SHA256SUMS.sig` (Ed25519 signature of the checksums, checked by AIME's updater)

```
aceac4a18a7ad587c6273087d5639dd61e55cfaeb28b1400e113279b41c0f921  AIME-3.4.0-x86_64.flatpak
93a75fb04b61585b6f1ba7629934112241a06971c9544b087d22572e906648a8  AIME-3.4.0-aarch64.flatpak
660c80c247a5761bc84565fc16c63634a6956fab74192395867f443c6425092b  AIME-3.4.0-win-x64.msi
1559088d96dc72d57f6e877a31cdbc532184bb817c17901fd7ecd7d7f71c4ad1  AIME-3.4.0-win-x64.zip
```

## Install

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum -c --ignore-missing SHA256SUMS
flatpak install --user AIME-3.4.0-x86_64.flatpak   # or AIME-3.4.0-aarch64.flatpak
flatpak run io.github.venuspcs.AIME
```

From 3.0.2, **About > Check for updates** finds this release. Coming from 3.0.0 or older, install 3.4.0 once with the commands above.

## Windows (x64)

Double-click `AIME-3.4.0-win-x64.msi` (per user, no administrator or UAC), or unzip `AIME-3.4.0-win-x64.zip` and run `Install-AIME.cmd`. Check the SHA-256 first with `certutil -hashfile AIME-3.4.0-win-x64.msi SHA256`. The files are not code-signed yet, so SmartScreen may warn. See [README.md](README.md#install-on-windows-x64).

## New in 3.4.0

- Redesigned window: a sidebar with Home and every page, a right info panel on Home, and a light theme and a dark theme built from the same color roles. The default follows the system light or dark setting, and Settings can pin AIME Dark or AIME Light.
- One filled main button per view: Send on Home. New chat is an outline button in the sidebar.
- With no active job, Status and Stop stay hidden, along with the job buttons that cannot start anything.
- Icon buttons have names for screen readers, tooltips, and a visible focus ring.
- Chat reading text stays near 60 characters per line. Code and job output stay wide.
- The free builds show one line, "This is free for everyone, and you can read why here: Why It's Free!", and the bottom-right button reads "Why it's free".
- Windows: AIME.exe takes its version from package.json and is compiled during the build, and a stale-version check stops the build if a file disagrees.
- Windows: update checks use a bundled certificate list, so "Check now" works on a fresh Windows 11.
- Updates from 3.3.0 install 3.4.0.

Everything from 3.3.0 stays: Private Shared Memory (off by default), the native Windows x64 app, the Library, offline maps, local images, bots, Team and linked computers.

Full details: [CHANGELOG.md](CHANGELOG.md).

## Security

AIME never runs as root. Coding jobs are sandboxed with no network. LAN features stay on your network. Private Shared Memory is off unless you turn it on. When it is on, your passphrase and keys never leave your computer, and the sync server ([server/private-memory](server/private-memory)) only ever sees encrypted data.
