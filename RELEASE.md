# AIME 3.1.0

AIME, the offline AI super-agent, for your own Linux and Windows computers, now with Private Shared Memory: your saved facts, preferences and notes on all your computers, end-to-end encrypted, on any network. Chat, write and run code, search your files and ZIM libraries, make images, and link machines so they share the work, without sending your data to the cloud.

Free and open source.

**Watch the demo:** [AIME 3.1.0 Private Shared Memory on YouTube](https://youtu.be/HMmX4LKE3-I)

## Downloads

- [AIME 3.1.0 release](https://github.com/venuspcs/aime/releases/tag/v3.1.0)
  - `AIME-3.1.0-x86_64.flatpak` (Intel/AMD)
  - `AIME-3.1.0-aarch64.flatpak` (ARM64 / Raspberry Pi)
  - `AIME-3.1.0-win-x64.msi` (Windows x64, recommended)
  - `AIME-3.1.0-win-x64.zip` (Windows x64, no installer)
  - `SHA256SUMS` / `SHA256SUMS.txt`

```
2f00f888743093ba38eb2a520518938b162b06ba3596a747067ffd5513d711ff  AIME-3.1.0-x86_64.flatpak
547b0786268a670d3dad5764b2661856ef9583c3760bfd1351199011e00c0011  AIME-3.1.0-aarch64.flatpak
678f766a3daf112f8f425943fe6609029b9f063bc9ba64c5a34a68cfe2358b54  AIME-3.1.0-win-x64.msi
6459ad980ec17eda26f5a144428ea8f46701c0dbccfda4c966d59eb29c51e5a6  AIME-3.1.0-win-x64.zip
```

## Install

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum -c --ignore-missing SHA256SUMS
flatpak install --user AIME-3.1.0-x86_64.flatpak   # or AIME-3.1.0-aarch64.flatpak
flatpak run io.github.venuspcs.AIME
```

From 3.0.2, **About > Check for updates** finds this release. Coming from 3.0.0 or older, install 3.1.0 once with the commands above.

## Windows (x64)

Double-click `AIME-3.1.0-win-x64.msi` (per user, no administrator or UAC), or unzip `AIME-3.1.0-win-x64.zip` and run `Install-AIME.cmd`. Check the SHA-256 first with `certutil -hashfile AIME-3.1.0-win-x64.msi SHA256`. The files are not code-signed yet, so SmartScreen may warn. See [README.md](README.md#install-on-windows-x64).

## New in 3.1.0

- Private Shared Memory (off by default): one memory for all your own computers, on any network
- Your own AIME Sync Account: create it once, sign in on each computer, with a recovery key
- True end-to-end encryption: AES-256-GCM on your computer; the server stores ciphertext only
- Linked Devices with Revoke, Sync Now, Synced Memories with Forget, Change Passphrase, Delete Account
- "Remember ..." in chat now reaches every computer you sign in on
- Replaces the third-party cloud memory option from 3.0.1/3.0.2 (no API key needed, nothing to pay)
- Native Windows x64 desktop app with a per-user `.msi` (no admin) and a `.zip` option

## Security

AIME never runs as root. Coding jobs are sandboxed with no network. LAN features stay on your network. Private Shared Memory is off unless you turn it on. When it is on, your passphrase and keys never leave your computer, and the sync server ([server/private-memory](server/private-memory)) only ever sees encrypted data.
