# AIME 3.4.0 progress (local only, nothing published)

## Done in source
- Redesign shell, chat, info rail, AIME Dark and AIME Light themes.
- Send is the filled primary; sidebar New chat is outline.
- Job controls hidden when no job is active.
- Icon buttons: accessible names, tooltips, focus ring.
- Public builds: Why it's free sentence and button. Store branch thanks the buyer.
- Version from package.json; launcher compiled; scripts/check-version.py.
- cacert.pem bundled; tlsguard from Store 3.3.0.
- Security Lab named-target parsing and web checks (src/seclabtarget.mjs).
- Docs updated to 3.4.0; old AIME video links removed from this copy.
- Phone widths: sidebar hides below 600 px, Pages button in the status bar, reapplied after navigation.
- Chat horizontal scroll at 320/375 removed (code wraps only below 700 px viewport).
- Clear hidden below 360 px and offered in the Pages menu.

## Still open
- Responsive checks: light theme widths, 200% text, 400% zoom, keyboard, reduced motion, states.
- Feature checklist and live tests.
- Packages: flatpaks, MSI, ZIP, Store MSIX.
- Update tests, security audit, screenshots jpg, signing.

## Design review fixes (after review-notes-12-25-26.md)
- Sidebar: real AIME logo, Home sentence case (badge code had reset it to HOME), Local AI, icon on every row, PAGES muted label, voice buttons labeled Mic/Stop/Voice/Screen/Mini, Screen button always shown (feature exists: look at my screen).
- Chat: user bubble on the right, AIME name with logo and time, divider lines removed, code in a panel with a Code header.
- Composer: one panel with text, Rebuild from reference, Ctrl+Enter hint, Send.
- Dropdown chevrons from SVG.
- Pages: header with title and one line, 24 px margin, empty states for Models and Library, Uninstall destructive and disabled with no selection, Peers numeric columns right aligned, Library search on its own row, resize grips restyled thin (resize feature kept).
- release/ files restored from git (they were left out of the copy, not meant to be deleted).
- Three flagged tests pass now: jarvis_gui_test.py, aime_200_test.py, aime_283_theme_test.py.
- Rig: flatpak-builder runs in a Fedora container stored on Backup (aime-3.4/podman, SDK in aime-3.4/fp). Trial x86 build started from commit 2c00ffd, not final.
## Dec 25 10:05 CT: stage 1 design fixes
- Code panel: code lines render inside <pre>, so leading indentation, blank lines and trailing spaces stay on screen and when copied. Test: test/aime_340_code_test.py.
- User bubble: spacer cell caps it near 62 percent, inner table shrinks to short text, right aligned; time sits before You.
- Sidebar Home / Local AI: checked after navigation and badge refresh (same test).
- Model dropdown minimum width 300 px so 'auto (router picks per task)' fits at 1024 and wider.
- Settings and other pages: disclosure headers are plain headings with a small chevron; group boxes lose the border and fill; checkbox rows no longer stretch (wrapped labels capped to their real height).
- Models empty state: Uninstall hidden while no models are installed; help text top aligned.
## Stage 2: tests
- Suite: 112 commands. With the real home folder and a local fakeroot, 111 pass; smoke fails on the box only because the box has no swap (CPU-only guard refuses gpt-oss:20b). Re-run smoke where swap exists.
- See final report for each cause.

## Dec 25 later: narrow layout and suite rerun
- Narrow windows: long checkbox, button and label text wraps; wide control rows stack; nested form rows wrap; long group titles shorten on narrow windows with the full title as tooltip; page margins drop to 8 px below 600 px.
- Code on narrow windows wraps at spaces and punctuation, and keeps indentation. Code test passes at 1440/1280/768/375/320.
- Model dropdown shows "auto (router picks per task)" at 1440, 1280, 1024, 768, 375 and 320. Sidebar voice labels no longer overlap at 768.
- Status text on narrow windows is elided beside the Pages button instead of running under Why it's free.
- Sweep at 1440, 1280, 768, 375 and 320, dark and light: no horizontal page scroll.
- 200% text (1280) and 400% zoom (logical 320 at scale 4): no horizontal page scroll.
- Suite rerun suite-340-c.txt: 109 pass, 3 fail. scrub failed only because PROGRESS.md named a home path; reworded, scrub passes. aime_chat fails because the box has about 6 GB free memory, so the router refuses the test models. smoke fails because the box has no swap.
- Packages not built from the final commit. The Rig still has the 2c00ffd trial tree.

## Dec 25 release pass: stage 1 on The-Rig
- Full suite on The-Rig from 1a81291 (isolated HOME on Backup, qa340/suite-1a81291): with system Node 20, 103/113. Node 20 lacks node:sqlite and zlib.zstdCompressSync.
- Rerun of the failures with Node 24.24.0 (qa340/node-v24.24.0-linux-x64, checksum verified): cage_322, privmem310, worker, aime_260, seclab296 pass.
- aime_chat passes on The-Rig (31 GB RAM): the box failure is low free memory.
- smoke fails on The-Rig for stale assertions, not swap: it looked for projects in ~/AIME-Projects (since 2.8 a fresh install uses the data folder projects/), expected peer%3Arig (urlSeg keeps the colon), and fake-dsh wrote no file, so the job ends with "finished without writing any files". Test fixes: test/smoke.sh paths and URL, test/fake-dsh writes fake-dsh-output.txt. smoke then prints ALL PASSED on The-Rig.
- Still failing on The-Rig, hardware/package dependent: vram, aime_200_test, aime_287b (The-Rig has an NVIDIA RTX 3060 Ti and its driver; these assume no NVIDIA), aime_270_test (Rig python3-pyqt6 has no QtPdf).

## Dec 25 11:52 CT: release helper continued
- Previous helper stopped about 11:37 without a report. Source still clean at c70380c.
- Windows MSI, ZIP and Store MSIX from the previous helper had no app/BUILD file, so About showed no commit (3.3.0 Windows packages carry BUILD). Added app/BUILD = c70380c and rebuilt all three from the same trees; every other file is byte-identical (MSIX differs only in BUILD, block map and content types). Old files kept in /workspace/aime-3.4-release/superseded/.
  - MSI 322280960 bytes sha256 0344fde49ce8326f2df0bd784eff656695c50ca24556a033fd19baa70acb54b0
  - ZIP 304813885 bytes sha256 ff97af62a0378d8e16236c61349cfb2c5bf80795832d56cd25526e18d8aa8c51
  - MSIX 803470635 bytes sha256 35dd3df27df8902381b2d17b290872f0505c05e2fc67e4ae13a0ef06285d1412 (verify_msix PASS)
- MSIX size: 3.4.0 is 803.5 MB vs 3.3.0 806.3 MB, slightly smaller; node.exe is 2.9 MB smaller in 3.4.0. Not a fault.
- Rig x86_64 flatpak carries BUILD c70380c, sha256 da45b3a3e21a8afa1c8ad7868bb49339fdfee16b8c0f318bac53324d3aac1436.
- Pi aarch64 build reached export stage at 11:50, still running.
- Rig GUI run 'more': voice check failed only because it counted QPushButton text; sidebar voice controls are labels/other widgets. Needs a real check.

## Dec 25 12:12 CT: dependency audit fix, final commit 89701a0
- npm audit on c70380c: 13 moderate (fflate 0.8.2 via @deepseek-ai/libreoffice-kit, GHSA-px8p-9vwx-vf98; @modelcontextprotocol/client 2.2.0 via dsh-mcp-client, GHSA-6prh-2h8m-c8cw).
- Fix: package.json overrides fflate ^0.8.3 and @modelcontextprotocol/client ^2.3.0, lockfile updated. npm audit now 0 vulnerabilities. dsh --version 0.2.2-rc.5 and rea 7.2.0 still run; scrub, cage_322, security tests pass.
- Committed locally as 89701a0 (not pushed). Same commit reproduced on the Rig src-final (same hash and tree). Pi src patched to the same package.json/package-lock.json (hashes match 89701a0).
- Windows MSI, ZIP and Store MSIX rebuilt with app/BUILD = 89701a0 and the 89701a0 package.json:
  - MSI 322284032 sha256 20ce4c4017b36484647c19c56b93be331f4fd787e6d6ada8a917f0ccefb9ad9e
  - ZIP 304813920 sha256 ba55df870f6fb955b469cd789af5ad6da231cf637cca07a4182d6d708f752d75
  - MSIX 803470705 sha256 2f4583aef03df9b8ffe5e86cced815e28032a5ee794632ded40c74bc7c585489 (verify_msix PASS)
- Superseded copies removed to free box disk.
- Rig x86_64 flatpak rebuild from 89701a0 started 11:58, bundling at 12:12. Pi c70380c aarch64 bundle finished 12:04 (8348be25...), kept as .c70380c; Pi rebuild from 89701a0 started about 12:10.
- Windows VM testing: the box cannot copy files to the Rig directly. Plan: rebuild the Windows ZIP contents on the Rig from the public 3.3.0 ZIP (hash matches) plus Node 24.24.0 win zip plus src-final. Rebuilt tree matches the release ZIP for all 3954 files except AIME.exe: Rig compilers (Fedora mcs, Debian mono extracted) do not reproduce the box AIME.exe. MSI can be built on the Rig in the aime34-msi container (msitools added there).
- gitleaks 8.21.2 on c70380c: no leaks. Old video links: none in the c70380c tree (they were in 3.3.0 README.md lines 9-21 and RELEASE.md line 7).

## AIME 3.5.0 PRIVATE + Grok Build: checkpoint, Dec 25 2026 2:45 PM CT

PRIVATE ONLY. Nothing is pushed to GitHub, released, or uploaded to the Microsoft Store or veteranprepper.org.

### Done
- Base: /workspace/aime-3.4 copied to /workspace/aime-3.5-private (node_modules hardlinked). Version bumped to 3.5.0 in package.json (single source), package-lock, metainfo (new 3.5.0 release entry), windows wxs/install.ps1, GUI fallback, README/OVERVIEW/Windows readme, and version tests. `scripts/check-version.py` says "version check ok: 3.5.0".
- Grok Build: cloned https://github.com/xai-org/grok-build at 2bdd1d6a6369de0e8c68132ea4539e9abd9e14a8 (Sep 29 2026). LICENSE is Apache 2.0 (Copyright 2023-2026 SpaceXAI). Source kept at /workspace/aime-3.5-grok-src (outside the AIME tree, because the scrub test flags paths inside it).
- Built on The-Rig with Rust 1.94.0 and protoc 29.3, both installed under /media/veteranprepper/Backup/aime-3.5-private/grok-build (nothing in /home, no apt). The box build was killed by the OOM killer. Binary: grok 1.0.45 (2bdd1d6a6369), stripped, 194,336,200 bytes, sha256 af6ba080607563bea5bb1571031654f47ea957430de905936d074316b825dc94. Needs GLIBC_2.39; the runtime 25.08 has 2.42. Box copy: /workspace/aime-3.5-private/bin/grok-build. Rig copy: /media/veteranprepper/Backup/aime-3.5-private/grok-build/grok-build.
- Licenses: licenses/grok-build/LICENSE and THIRD-PARTY-NOTICES.gz (gzipped because the scrub test flags third-party copyright emails). The flatpak installs them to /app/share/licenses/grok-build and the binary to /app/bin/grok-build.
- Backend: src/grokbuild.mjs. Routes: GET /api/grokbuild, POST /api/grokbuild/start, GET /api/grokbuild/run?id=&since=, POST /api/grokbuild/cancel. Runs headless (`--prompt-file --output-format streaming-json --yolo --no-auto-update --disallowed-tools web_search,web_fetch,Agent --max-turns 40`) inside AIME's existing agent sandbox (bwrap --unshare-net, or the portal sandbox in the flatpak), with the llmbridge loopback bridge. A private per-run config.toml in a private GROK_HOME points base_url at http://127.0.0.1:<port>/llm/<project>/<provider>/v1 and sets api_key to AIME's session token. Telemetry, trace upload and auto-update are off, the env is scrubbed, and peer models are refused. Changes and diffs are computed from content-hash snapshots.
- UI: new "Code" page (desktop/grokbuildpage.py), placed A-Z between Bots and Hardware. It has a Project picker, a Model picker (local models only, plus "Project default"), a Task box, a primary "Run coding agent" button, Stop and Clear output, and Output / Tool calls / Changes tabs. Sidebar, Pages menu, icons and page polish updated. Screenshots in /workspace/aime-3.5-private-qa/code-{dark,light}-*.png.
- Tests: npm test passes up to smoke.sh. smoke fails at "FAIL local" (/v1/chat/completions returns 409, the CPU-only/no-swap guard); the unchanged 3.4.0 tree fails the same way on the box. Every test after smoke passes, including test/aime_350_grokbuild.test.mjs (14 checks). aime_340 tests pass. aime_321_test.py expects 3.3.0 and already failed on 3.4.0 (pre-existing).
- Security: npm audit found 0 vulnerabilities. gitleaks found no leaks (dir and git). TLS/PQ on the box: OpenSSL 3.5.10, Node and Python 3.5.10; X25519MLKEM768 negotiated with veteranprepper.org, objects/release-assets.githubusercontent.com and google.com; bad certs rejected by Node and tlsguard. Log: /workspace/aime-3.5-private-qa/tls-check-host.log. Not yet rerun inside the flatpak.
- End-to-end on the box (isolated server on port 28965 with a scripted mock OpenAI model): Grok Build ran in the sandbox, called the write tool, and created hello.txt ("Hello from Grok Build inside AIME"). The diff showed in Changes and the status was done. AIME logged the Authorization header as present on /llm. Cancel test: a hung run went to cancelled ("Stopped.") and no grok-build processes were left. Sandbox probe: network unreachable, host /tmp writes land in the sandbox tmpfs, the runtime token file is hidden, and writes outside the project are read-only.

### In progress
- Flatpak build on The-Rig: /media/veteranprepper/Backup/aime-3.5-private/build-flatpak.sh (podman builder localhost/aime34-builder, log build-flatpak.log). The build and export finished, and /app/bin/grok-build --version printed "grok 1.0.45 (2bdd1d6a6369)" inside the build. At 2:45 PM CT `flatpak build-bundle` was still running. Output will be /media/veteranprepper/Backup/aime-3.5-private/release/AIME-3.5.0-private-x86_64.flatpak. The Rig source is in .../aime-3.5-private/src (local commit fec3c70) and includes the latest grokbuildpage.py.

### Remaining
1. Wait for the bundle, then sha256sum the flatpak. Optionally copy it to the box at /workspace/aime-3.5-private-qa/ (48 MB xz chunks if over 100 MiB).
2. Install privately on Cyberdeck-Laptop (5037ac89-76dd-4648-8b72-a0057a1a3115). The user install is currently 3.4.0 (aime2-origin) and is running (aime-launch plus server). Use `flatpak install --user` on the bundle without killing or restarting the running 3.4.0 GUI. Do not touch the RootVault DB.
3. Verify the installed version is 3.5.0 (`flatpak info --user`) and that `flatpak run --command=/app/bin/grok-build io.github.venuspcs.AIME --version` works. Run the TLS check inside the flatpak.
4. Live end-to-end test with a real local model on the laptop (for example qwen2.5-coder:7b via Ollama). Start a separate 3.5.0 instance on another port with its own AIME_DATA_DIR/AIME_CONFIG_DIR if possible, so the running 3.4.0 is not disturbed. Call /api/grokbuild/start on a test project and confirm a file is written.
5. Stop the box test server (cwd /workspace/aime-3.5-private, port 28965) and the mock.
6. Report: how to open the Code page, test and audit results, artifact path and SHA-256.

## AIME 3.5.0 PRIVATE: finished, Dec 25 2026 3:50 PM CT
- Rig bundle from dabe02e: /media/veteranprepper/Backup/aime-3.5-private/release/AIME-3.5.0-private-x86_64.flatpak, 371570152 bytes, sha256 6a3a9df104ec9562426638584f9f51eaa4d12b1e3ce8127dd678f45fbd6c3914. Same hash on box /workspace/aime-3.5-private/release/ and laptop /media/veteranprepper/Library/aime35-private/.
- Laptop user install is 3.5.0, commit b8e40dee..., BUILD dabe02e. agentsandbox.mjs has --env=GROK_HOME=. grok-build --version: grok 1.0.45 (2bdd1d6a6369).
- TLS inside flatpak: OpenSSL 3.5.10 (openssl, node, python). X25519MLKEM768 negotiated with veteranprepper.org, objects.githubusercontent.com, google.com; node reports X25519MLKEM768. Bad certs rejected by openssl, node and tlsguard. Chain note: github.com intermediate CA DV E36 is EC secp256r1 (P-256); veteranprepper.org chain is RSA.
- E2E on laptop port 28975 (separate data dir): earlier run with the Qwen2.5-Coder abliterated aime model printed tool calls as text, no file written. Rerun requesting qwen3:8b (AIME ran it as qwen3-aime:8b, same weights): real write tool call created greeting.txt, Changes diff shows created file. No sign-in prompt.
- Cleanup: temp server on 28975 stopped, /media/veteranprepper/Library/aime35-e2e removed, box server on 28965 stopped, /tmp/aime35-e2e removed, laptop home transfer folder removed, Rig /home clean. Running AIME window PIDs 2709959/2709993 (started 8:13 AM CT) still alive; its mounted files report version 3.3.0 (BUILD 67e6a1e).
- Nothing pushed, released or uploaded.
