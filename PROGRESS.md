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
