# AIME Roadmap

AIME is free, offline AI for your own computers: chat, coding, a Library, linked computers, maps, images, bots and a Team, all on your own hardware with no account and no cloud.

Where things stand: **AIME 3.2.1 is released** (December 19, 2026), as a Flatpak for x86_64 and ARM64 on Linux and a native desktop app for Windows x64. What it does is in the [changelog](CHANGELOG.md).

AIME is built in public, so anyone can pitch in. If you want to help, open an issue or a pull request. It is free, and it stays free. If it is useful to you, you can support it at [github.com/sponsors/venuspcs](https://github.com/sponsors/venuspcs).

## Now: AIME 3.x

Small updates on top of 3.0.0, with each one tested before it ships.

- **3.2.1 (released Dec 19, 2026): updates that finish themselves.** The in-app updater updates the copy of AIME that is installed (the system-wide copy on Cyberdeck OS, or the user copy), clears a duplicate user copy, points the menu launchers at the updated copy when the system copy cannot be changed, and restarts AIME into the new version on Linux and Windows. About, the update check and the service now read the version from `package.json`.

- **3.2.0 (released Dec 19, 2026): signed releases and hardening.** Release bundles are signed (Ed25519) and checked by the updater, which also verifies the stored checksum before rolling back. Local AI and voice downloads are pinned to exact versions and digests, links in Chat and Bots ask before opening, and local-model sessions are more reliable.
- **3.1.0 (released Dec 17, 2026): Private Shared Memory.** An optional, off-by-default, end-to-end encrypted memory that follows you across all your own computers, on any network, with your own AIME Sync Account. It replaces the third-party cloud memory option from 3.0.1 and 3.0.2.
- **3.0.2 (released Dec 16, 2026): Meko recall.** "Remember ..." in chat saves to Meko, saved facts come back in every chat, and a New chat button.
- **3.0.1 (test build, shipped in 3.0.2): Meko mode.** An optional, off-by-default switch that gives all your AIMEs one shared memory, knowledge base and decision-trace history through [Meko](https://mekodata.ai).

- Keep every part of AIME working well on x86_64 and ARM64, including Raspberry Pi.
- Better model picking, so AIME suggests what fits your computer.
- Polish for the Library, linked computers, maps, images, bots and Team.
- The same design everywhere: an About page that opens first, a Donate section, and a Donate button that is always in the bottom right corner.

## AIME for Windows

AIME 3.1.0 shipped for Windows x64 on December 17, 2026, as a native desktop app with a per-user installer. Windows on ARM64 is next. From then on, every release goes out for Linux and Windows together, on both x86-64 and ARM64.

## Cyberdeck OS 2.0

AIME 3.0 is built into the Cyberdeck OS Live images. On installed Full systems it comes pre-installed, and on Lite it is offered in Install Extras. The full plan is in the [Cyberdeck OS roadmap](https://github.com/venuspcs/cyberdeck-os/blob/main/docs/ROADMAP.md).

## Later: AIME 4.0 (an idea, not started)

AIME 4.0 ships for **Linux, Windows and Google Book OS**.

### Portable app store
- **Windows:** search for, download and run PortableApps (`.paf`) programs.
- **Linux:** search for, download and run AppImage programs.
- These run without installing or admin rights, so they work on locked-down machines and stay available offline once downloaded.

### Safety for downloads
- Only trusted sources: PortableApps.com on Windows, and AppImageHub or official project release pages on Linux.
- Checksums or signatures are verified where the source provides them, before anything runs.
- AIME shows the source and size and asks before the first run of any new download.

### Google Book OS and Chromebooks
- Google Book OS (Android-based) has a Linux environment, so AIME may run there the same way it runs on Linux. The container type, Flatpak support and CPU (likely ARM64) need a test on a real device first. An Android APK is a possible fallback.
- Chromebooks (ChromeOS and ChromeOS Flex) can run the Linux Flatpak inside the built-in Linux (Debian) environment, with small (Lite) models by default for 4-8 GB machines, a one-click installer and a Chromebook model picker. Managed school or work devices often block Linux.

### Install instructions
- Install steps for Linux, Windows and Google Book OS go on this repository's pages and on the veteranprepper.org blog pages.

## Earlier releases

AIME 0.1.0 Beta 1 through 2.0.3 shipped between November 29 and December 12, 2026. The [changelog](CHANGELOG.md) lists what each one added, and earlier downloads stay on the [cyberdeck-os releases page](https://github.com/venuspcs/cyberdeck-os/releases).
