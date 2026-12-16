# AIME 3.0.0

Meet AIME, free offline AI for your own Linux computers. Chat, write and run code, search your files and ZIM libraries, read offline maps, make images, and link machines so they share the work, all without sending your data to the cloud.

Free and open source, built by a disabled Navy veteran. This is AIME's first release from her own repository.

## What you can do

### Local chat and coding
Talk to a model that runs on this computer. Ask for a script or a small app in chat and AIME starts a coding job that writes real files, runs them, and checks the result before it calls the job done.

### Your library, offline
Search music, videos, ebooks, notes and ZIM encyclopedias in one Library tab. Open a whole ZIM in your browser from a small offline server on this computer. Download new ZIMs from the Kiwix catalog when you want them.

### Linked computers
Pair AIME on more than one machine. They share models and can hand jobs to the peer that fits best. Works on x86_64 and ARM64 (including Raspberry Pi).

### Offline maps and local images
Cut a region from an offline world map and view it in AIME. Make images with a local Stable Diffusion engine you download in the app (x86_64).

### Bots and Team
Starter bots for everyday tasks, plus a Team that plans a job, works the steps, and reviews the answer, still on your own models.

### Models you choose
No model is bundled. Install what fits this machine from Local AI (Ollama library and Hugging Face GGUFs).

## Install

1. Install Flatpak and add Flathub if needed:
   `flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo`
2. Download the Flatpak for your CPU and `SHA256SUMS` from this release:
   - `AIME-3.0.0-x86_64.flatpak` (Intel/AMD PCs)
   - `AIME-3.0.0-aarch64.flatpak` (ARM64 / Raspberry Pi)
3. Check the download: `sha256sum -c --ignore-missing SHA256SUMS`
4. Install: `flatpak install --user AIME-3.0.0-<your-arch>.flatpak`
5. Open **AIME** from your app menu, or run `flatpak run io.github.venuspcs.AIME`.

## Upgrade from 2.0.x or 1.x

Chat, memory, jobs and settings stay on this computer.

- In the app: **About > Check for updates**, then confirm. AIME picks the Flatpak that matches this CPU.
- Or from a terminal: `sha256sum -c --ignore-missing SHA256SUMS`, then `flatpak install --user AIME-3.0.0-<your-arch>.flatpak`.

Upgrade every paired computer when you can.

## Windows

AIME for Windows is coming in January 2027, for x86-64 and ARM64.

## Security

- AIME never runs as root. Flatpak installs for your user only; no sudo.
- Coding jobs run in a sandbox with no network and no host access.
- LAN features (peer link, optional PIN web chat) stay on your local network.

## Links

- AIME: https://www.veteranprepper.org/p/aime-offline-ai-agent.html
- Cyberdeck OS (built on Debian): https://github.com/venuspcs/cyberdeck-os
- AIME Test Suite: https://github.com/venuspcs/aime-test-suite
- Support AIME: https://github.com/sponsors/venuspcs

Earlier AIME releases (0.1.0 Beta 1 to 2.0.3) are on https://github.com/venuspcs/cyberdeck-os/releases.
