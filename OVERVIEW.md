# AIME overview

AIME (say "Amy") is the offline AI super-agent: free, offline AI for your own computer. She chats, writes and runs code, searches your offline library, shows offline maps, makes images, and links your computers so they share models and jobs. She uses local models, needs no account, and keeps your data on your machines.

- **Current version:** AIME 3.5.0 (December 26, 2026), a Flatpak for Linux on x86_64 and ARM64 (including Raspberry Pi), and a native desktop app for Windows x64.
- **What she can do and how to install:** [README.md](README.md)
- **What changed in each version:** [CHANGELOG.md](CHANGELOG.md)
- **What comes next, including Windows on ARM64 and AIME 4.0:** [ROADMAP.md](ROADMAP.md)
- **Security:** [SECURITY.md](SECURITY.md)
- **Home page:** <https://www.veteranprepper.org/p/aime-offline-ai-agent.html>

## Principles

- **Offline first.** AIME runs on this computer, with local models, without a cloud account.
- **No root, ever.** AIME does not run as root and does not keep your password. If a step needs an administrator, your own desktop asks, and you approve or deny it.
- **Nothing is downloaded without a yes.** Models, voice files, libraries and tools wait until you agree.
- **Data stays local.** Chats, memory notes, jobs and models stay on your computers.

## Versions

| Version | Released | Summary |
| --- | --- | --- |
| 3.5.0 | Dec 26, 2026 | Grok Build built in on the Code page, completely offline, with no API key or subscription needed (Linux x86_64 and ARM64), plus the 1430x988 default window and layout fixes. |
| 3.4.0 | Dec 25, 2026 | Redesigned window with a sidebar, a light theme and a dark theme, clearer buttons, and readable text in both themes. |
| 3.3.0 | Dec 23, 2026 | Five-control agent security, HTTPS-to-HTTP downgrade protection, About tab on first run only, llama.cpp model list dropdown fix, offline libraries window restored. |
| 3.2.3 | Dec 20, 2026 | Stall watchdog respects active thinking/read-only turns; unified MemAvailable/cgroup RAM check for route planner & 409 load guard; opt-in fallback with explicit actual-model labels. |
| 3.2.2 | Dec 19, 2026 | Updates install into the copy of AIME that is actually installed and AIME restarts herself into the new version on Linux and Windows; About and the update check always show the real installed version |
| 3.2.0 | Dec 19, 2026 | Signed release bundles with verified rollback, pinned and verified downloads, safer links in Chat and Bots, and reliability fixes for local models |
| 3.1.0 | Dec 17, 2026 | Private Shared Memory: optional, end-to-end encrypted memory across all your own computers with an AIME Sync Account, linked devices and revoke, recovery key |
| 3.0.2 | Dec 16, 2026 | Optional Meko mode: one shared memory for all your AIMEs. "Remember ..." in chat, recall in any chat, New chat button, instant Meko switch |
| 3.0.0 | Dec 14, 2026 | Library with full ZIM browsing, offline maps, local images, bots and Team, linked computers on x86_64 and ARM64 |
| 2.0.3 | Dec 12, 2026 | First public AIME 2.0: coding jobs from chat, AIME checks her own work, peer model handoff |
| 1.2.0 | Dec 8, 2026 | Security hardening release |
| 1.0.0 to 1.0.10 | Dec 1 to Dec 5, 2026 | First full release and 1.0 updates |
| 0.1.0 Beta 1 | Nov 29, 2026 | First public test build, with optional voice |

Earlier releases were published in the [Cyberdeck OS repository](https://github.com/venuspcs/cyberdeck-os/releases). Older notes are kept in [docs/history](docs/history/).

## Support AIME

AIME is free and stays free. [Sponsor AIME on GitHub](https://github.com/sponsors/venuspcs).
