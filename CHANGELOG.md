# AIME changelog

AIME started inside the [Cyberdeck OS repository](https://github.com/venuspcs/cyberdeck-os), where every release up to 3.0.0 was published with an `aime-v*` tag. From 3.0.0 on, AIME has her own repository here.

This history is taken from the published GitHub releases, the AIME changelog and overview in cyberdeck-os, and the commit history of the 3.0.0 build. Where the records are thin, the entry says so.

## 3.5.0 (2026-12-26)

- **Code page:** Grok Build, the open-source coding agent from xai-org/grok-build (Apache 2.0), runs inside AIME on AIME's own local models. It stays offline, works only inside the project folder you pick, and shows streaming output, tool calls and file changes. Stop ends a run.
- **Grok Build built in:** AIME 3.5.0 now has Grok Build built in, completely offline, with no API key or subscription needed. The Code page runs on Linux (x86_64 and ARM64).
- **Default window:** AIME opens at about 1430x988, and rows of controls wrap instead of overlapping on smaller windows.

## 3.4.0 (2026-12-25)

- **Redesigned window:** a sidebar with Home and every page, a right info panel on Home with this computer, the project, installed models and memory notes, and cards with clear spacing.
- **Light and dark themes:** both use the same color roles. The default follows the system setting, and Settings adds AIME Dark and AIME Light. The other themes stay.
- **One main button per view:** Send is the filled button on Home, and New chat is an outline button.
- **Job controls:** with no active job, Status and Stop stay hidden, and so do Go, Download and Exclude until a job needs them.
- **Keyboard and screen readers:** icon buttons have accessible names, tooltips on hover and keyboard focus, and a visible focus ring.
- **Readable text:** text colors meet 4.5:1 in both themes, and chat reading text stays near 60 characters per line while code stays wide.
- **Why it's free:** the free builds replace the Donate section and the bottom-right Donate button with one line linking to the Why It's Free! page, and the button reads "Why it's free".
- **Windows version:** AIME.exe takes its version from package.json and is compiled during the build. A stale-version check stops a build whose files disagree.
- **Windows update checks:** a bundled certificate list lets "Check now" verify GitHub on a fresh Windows 11.

## 3.3.0 (2026-12-23)

- **Five-control agent security:** Separation of Authority (automatic secret redaction and strict agent environment isolation), Observation-Bound Actions (screen and file-state preflight checks against time-of-check/time-of-use changes), Reconciliation Instead of Replay (write-ahead action journal), Exact-Call Single-Use Approvals (HMAC-signed call digests), and Evidence-Gated Completion.
- **HTTPS downgrade protection:** AIME refuses redirects that would send a secure HTTPS request on to plain HTTP.
- **About tab on first run only:** AIME opens on the About/Donate tab the first time it starts, and straight to its main tab on every later start. The Donate button stays in the bottom right.
- **Model list dropdown:** the llama.cpp engine's model list no longer inserts typed text as a new entry, shows up to 15 models, and has a button that opens the list.
- **Offline libraries restored:** the "Get libraries" window (Project Nomad / Kiwix ZIMs) and the size display are complete again in this build.

## 3.2.3 (2026-12-20)

- **Stall watchdog respects active thinking and read-only analysis**: `proxyWithRepair` now streams upstream SSE tokens (including `thinking`/`reasoning` tokens) and reports live progress to the `runDsh` watchdog, and `isProgressEvent` recognizes thinking, reasoning, delta, and read-only tool events. Long CPU reasoning and read-only audit jobs are no longer killed at 15 minutes while actively working, while genuinely hung runs with zero activity are still stopped.
- **Unified RAM accounting across route planner and 409 load guard**: Added a single shared `readSystemMemory()` (reading Linux `/proc/meminfo` `MemAvailable` and respecting cgroup v2/v1 limits), `isModelResident()`, and `effectiveNodeMemory()` helper used by both route planning and `loadDecision`/`admitLocalModel`. Already-resident models are never refused with HTTP 409, and route plans and load checks report the exact same free RAM figure.
- **Opt-in automatic model fallback & explicit model labeling**: Automatic fallback to a smaller model is now opt-in (`router.allowFallback: false` by default). When a requested model fails, AIME fails honestly with an actionable error instead of silently substituting a weaker model. Every job record, API/SSE response, summary, and GUI status line explicitly labels the actual model that produced the output (and shows a prominent fallback notice when fallback is opted in and used).

## 3.2.2 (2026-12-19)

- **Sandbox probe fix:** Properly escaped newline characters inside `probeArgs()` in `src/agentsandbox.mjs` so the sandbox probe script parses cleanly and prints `HOST_BLOCKED` / `NET_BLOCKED` on both bwrap and portal paths.
- **Network preload & SSE keepalives:** Reworked `src/dsh-net-preload.mjs` to pair `undici.fetch` and `undici.Agent` from the same `undici` package (eliminating `UND_ERR_INVALID_ARG: invalid onRequestStart method` with Node's built-in undici) and filter WHATWG SSE `: keepalive` / `: stream open` comment lines.
- **Slow CPU model streaming & retry control:** `proxyWithRepair()` now flushes SSE headers immediately and emits valid empty-delta heartbeats while waiting on slow local generations, and `dshPatchYaml()` bounds `retryPolicy.maxRetries` to `1` to avoid piling up duplicate requests in single-slot Ollama queues.
- **Local model tool calling:** Disabled unavailable offline web tools (`web_fetch` / `web_search`) and non-essential orchestration bloat (`todo_write`, `create_goal`, `workflow`, `session-title-llm`) in sandboxed runs, and upgraded `repairToolCalls()` to handle Qwen3 `<think>...</think>`, `<tool_call>...</tool_call>`, and XML `<function=...><parameter=...>` blocks.
- **Container GPU detection:** `procNvidiaGpus()` now requires an actual `/dev/nvidiactl` or `/dev/nvidia0` device node so containers without GPU passthrough report `gpu: false` instead of host procfs values.

## 3.2.1 — 2026-12-19

Updates that finish themselves, on Linux and Windows:

- **Updates land in the installed copy:** the Linux updater checks whether AIME is installed system-wide (as Cyberdeck OS pre-installs her) or for the user. A system-wide copy is updated in place with permission, and a leftover user duplicate is removed, so reopening AIME always starts the new version.
- **Clean fallback:** when the system-wide copy cannot be updated, the update installs for the user and the AIME menu and Desktop launchers open that updated copy.
- **Automatic restart:** after an update or rollback, AIME stops the old window and background service and opens again in the new version, on Linux and on Windows.
- **The real version everywhere:** About, the update check, and the service read the version from `package.json`, so they always match the installed release.

## 3.2.0 — 2026-12-19

Security, reliability, and supply-chain hardening release addressing 10 community reports:

- **Signed release bundles & verified rollback (#33):** Releases now ship `SHA256SUMS.sig` (Ed25519) verified against the bundled `assets/aime-release.pub` key using a zero-dependency pure-Python verifier across Linux, ARM64, and Windows. The updater checks bundle filenames against the release tag, labels unsigned releases accurately as `sha256 only`, and verifies the recorded SHA-256 sidecar before rolling back to a previous bundle.
- **Reproducible dependency lockfile & clean audit (#34):** Committed `package-lock.json`, switched Flatpak builds to `npm ci --omit=dev --ignore-scripts`, pinned PyQt6 wheels to exact versions, upgraded `rea-agents` to `7.2.0` with dependency overrides (0 critical, 0 high advisories on `npm audit --audit-level=high`), and added a SHA-pinned CI workflow.
- **Digest-pinned Local AI & voice downloads (#36):** Pinned Whisper and Piper voice downloads to exact Hugging Face commit hashes and SHA-256 digests, pinned voice pip packages to exact versions, pinned Cline extension installs to `saoudrizwan.claude-dev@4.1.30`, added Ollama manifest SHA-256 verification, and added `Pinned` / `Not pinned` indicators to Local AI catalog rows.
- **Chat & Bots link confirmation (#66):** Disabled one-click external links in Chat and Bots output views, restricted links to `http://` and `https://` only, and added a full-URL confirmation prompt before opening any link.
- **Strict `/api/ctx-variant` validation (#65):** Validated `model` names with `MODEL_NAME` (HTTP 400 on invalid input) and verified the base model is already installed in Ollama before creating a context variant (HTTP 404 otherwise).
- **Exact model catalog license labels (#68):** Replaced substring regex guessing with an exact base-model license table and Ollama `/api/show` license metadata lookup.
- **Quoted Local AI storage drop-ins (#67):** Quoted and escaped spaces and `%` specifiers in systemd `ollama.service.d/aime-storage.conf` and `environment.d/aime-local-ai.conf`, and rejected paths containing line breaks or null bytes.
- **Singleton `aime open` daemon check (#64):** Treated any HTTP response (including 401) as a running daemon so `aime open` no longer spawns duplicate background servers.
- **Proper HTTP error on failed git clone (#63):** Wrapped `git clone` in `startJob` to return HTTP 502 with git stderr and prevented raw child-process exit codes (like git's 128) from becoming HTTP status codes.
- **Session-layer reliability for local models (#62):** Made sandbox probe output synchronous (`fs.writeSync`) with retry on empty output to eliminate false-positive sandbox refusals, bound isolated `dsh-home` into `bwrap`, raised `dsh` `streamIdleTimeoutMs`/`timeoutMs` to 30 minutes, added a Node undici preload (`src/dsh-net-preload.mjs`) lifting hidden 300 s headers/body timeouts, updated watchdog progress tracking for read/analysis tools, and handled `flush on a closed handle` races gracefully.

## 3.1.0 (2026-12-17)

#### Windows x64: native desktop app (added December 17, 2026)
- **Native Windows app.** AIME 3.1.0 now runs natively on 64-bit Windows (Intel/AMD), with the same PyQt6 desktop window as on Linux: About and Donate, Home chat, Bots, Hardware, Jobs, Library, Local AI, Memory, Models, Peers, Projects and Settings.
- **Per-user installer, no admin.** `AIME-3.1.0-win-x64.msi` installs to `%LOCALAPPDATA%\AIME` with no administrator rights and no UAC prompt, adds Desktop and Start Menu shortcuts, and shows up in Installed apps. A `.zip` with `Install-AIME.cmd` is offered too.
- **Local models.** The Vulkan llama.cpp engine is bundled, and Ollama is supported (install it for your user).
- **Local voice.** Speech output, speech input and the "hey jarvis" wake word install per user from inside the app.
- **LAN peers.** Pair with AIME on other computers over TCP 8766 / UDP 8767 with the same pairing code.
- **Private Shared Memory** works on Windows, off by default.
- **Windows hardware.** About shows the CPU, GPU, RAM, page file, drives and temperatures on Windows; Library's Fast drives detects NVMe drives.
- **Updates.** About > Check for updates can install a newer per-user MSI after checking its SHA-256, and keeps the previous installer for rollback.
- **Security.** Local API over a per-user named pipe with an HMAC handshake, a per-user sign-in token on every API route, child processes hidden, system tools called by full path, add-on downloads pinned by SHA-256. Full security audit before release; every finding fixed.
- **Not on Windows in 3.1.0:** agent (coding) jobs (Linux sandbox), the Ask Cyberdeck helper, the systemd service, and a few Linux-only Local AI tools.
- The Windows files are not code-signed yet, so SmartScreen may warn on first run; check `SHA256SUMS.txt`.

**AIME's memory now follows you to every computer you own, and nobody else can read it.** Turn on Private Shared Memory, create an AIME Sync Account, and sign in on your other AIME computers, on any network. What you tell her to remember on one shows up on all of them.

#### Private Shared Memory (optional, off by default)
- **Your own sync account.** A username and a strong passphrase, with a one-time recovery key. Sign in on as many as 10 computers.
- **End-to-end encrypted.** Facts, preferences, memory notes, short project summaries and deletes are encrypted on your computer with AES-256-GCM (a fresh random nonce for every write, bound to your account, the record and its version) before upload. The passphrase becomes keys on your computer (scrypt N=2^17, then HKDF into separate sign-in and encryption keys). The server only stores ciphertext, random ids and keyed hashes: no usernames, no passphrases, no keys, no IP addresses.
- **Delta sync.** Only changes move, in order, with conflict handling (the newest edit wins on every computer) and protection against a server replaying old versions.
- **Settings.** On/off switch, Create Account, Sign In, Unlock, Use Recovery Key, Sign Out, Sync Now, Linked Devices with Revoke, Synced Memories with Forget, Change Passphrase and Delete Account, plus last-synced time and item counts. Off shows "Local only".
- **Remember on this machine** keeps the computer unlocked after a restart (key file mode 600 in AIME's data folder). Without it, AIME asks for the passphrase once after each restart and unlocks on the computer, with no network call.
- **Server code is public** in `server/private-memory` (Cloudflare Worker + D1), with its own tests.

#### Removed
- The third-party cloud memory option from 3.0.1 and 3.0.2, its API key setting and its client. On first start, 3.1.0 removes the leftover key file and offline outbox that option kept on your computer.

#### Security
- A full security review of the new sync code (crypto, sessions, rate limits, SQL, local key storage, offline privacy) before release; every finding fixed and re-tested.

## 3.0.2 (2026-12-16)

**AIME now remembers what you tell her, and actually uses it.** Say "Remember my truck is a white 2021 Ford F150" and she saves it and tells you so. Ask "what truck do I have" in any chat, on any of your machines, and the answer comes straight back.

#### Meko mode
- **"Remember ..." just works.** Chat lines like "Remember ...", "Note that ..." and "My X is ..." are saved as a memory (Meko `memory_add` plus this computer's memory notes). AIME answers "Saved to Meko", or "Saved on this computer" when Meko is off or offline.
- **Remember box in Settings.** Type a fact, press **Remember this**. A note explains that normal chats save to Meko automatically.
- **Stronger recall.** Each reply now searches Meko memories and past chats with a wider net, and tries an even wider search when the first one finds nothing. Memories come first.
- **Facts, not noise.** What Meko finds goes in right before your question as "Known facts about the user (from Meko)", with clear instructions to use them. Old "I don't know" replies are stripped out, and with Meko on the system prompt no longer tells the model it knows nothing.
- **The switch applies at once.** Turning Meko mode on or off saves immediately, with no extra Save click.
- **See what happened.** Settings shows the last Meko search: how much was found and how much was used. The decision trace records the same, plus any error.
- **Token savings add up.** When Meko reports savings per bucket (memories, past chats, documents) but a zero overall total, AIME adds the buckets up, so Settings shows the real number instead of about 0.

#### Chat
- **New chat** button next to Clear. Clear wipes the screen but keeps the conversation going. New chat starts a fresh one, and the old one stays saved.

## 3.0.1 (test build, 2026-12-16, shipped publicly as part of 3.0.2)

**Meko mode is here: AIME gets a shared memory that follows her everywhere.** Flip one switch in Settings, paste your own [Meko](https://mekodata.ai) API key, and every AIME you own can draw on the same memory, the same knowledge base and the same history of past chats. It is off by default. Leave it off and AIME is exactly as offline as before: no call goes out at all.

#### Meko mode (optional, off by default)
- **Shared context in every chat.** Before each reply AIME runs one Meko `context_search` across your memories, your knowledge base and past conversations, and hands the best matches to the local model.
- **Every turn saved with its reasons.** Each reply goes to your Meko datapack with a decision trace: why the router picked that model, what context it found, and which steps it took. Token counts are tracked for every answer, and the status line shows how many tokens shared context saved.
- **Memory notes become Meko memories.** Notes you save in AIME are added to Meko once each, so your other machines and agents know them too.
- **Coding jobs keep their paper trail.** A finished job saves its plan and model picks as a trace, plus its report and up to five changed files as Meko artifacts.
- **Add documents to Meko knowledge.** Pick a PDF, TXT, Markdown, JSON, CSV, XML or HTML file (up to 5 MB) and Meko indexes it for search.
- **Works through outages.** No connection? Writes wait in a small outbox on this computer and are sent when Meko is back. Chat keeps working on local memory notes the whole time.
- **Your key stays yours.** The key lives in its own file in AIME's config folder with mode 600. It is never written to the config file, never logged, never shown again and never sent to a linked computer. **Forget key** deletes it.
- AIME uses its own datapack, named `AIME` unless you pick another name in Settings.

#### Updates
- About > Updates now reads releases from [github.com/venuspcs/aime](https://github.com/venuspcs/aime), and still falls back to the older cyberdeck-os releases.

#### Also
- Older development-build notes in the app metadata were shortened.

## 3.0.0 (2026-12-14)

AIME 3.0. Offline AI for your own Linux computers: local chat and coding, a Library with full ZIM browsing, linked computers on x86_64 and ARM64, offline maps, local images, bots and Team. Flatpaks: `AIME-3.0.0-x86_64.flatpak` and `AIME-3.0.0-aarch64.flatpak`.

#### Library and ZIMs
- Search music, videos, ebooks, notes and ZIM encyclopedias in one Library tab.
- Open a whole ZIM in your browser from a small offline server on this computer.
- Download new ZIMs from the Kiwix catalog when you want them.

#### Linked computers (x86_64 and ARM64)
- Pair AIME on more than one machine, including Raspberry Pi.
- Peers share models and can hand jobs to the peer that fits best.
- Flatpaks for both CPUs; About > Updates picks the Flatpak that matches this CPU.

#### Maps, images, bots and Team
- Cut a region from an offline world map and view it in AIME.
- Make images with a local Stable Diffusion engine you download in the app (x86_64).
- Starter bots for everyday tasks.
- A Team that plans a job, works the steps, and reviews the answer on your own models.

#### Models
- No model is bundled. Install what fits from Local AI (Ollama library and Hugging Face GGUFs).

## Development builds between 2.0.3 and 3.0.0 (2026-12-12 to 2026-12-14)

Versions 2.5.0 through 2.9.7 were private test builds and were never published. Their work shipped together in 3.0.0.

- **2.5.0:** Offline Library tab (media, ebooks, ZIMs, notes, maps), fast-drive planning for big models, role-based peers ready for ARM64, status-bar Donate.
- **2.6.0 / 2.6.1:** bundled llama.cpp engine with the Vulkan backend (NVIDIA, AMD and Intel GPUs) that reads the GGUF files Ollama already downloaded, built-in player and EPUB reader, ZIM reader, meaning search, research with cited sources.
- **2.7.0 / 2.7.1:** role-based job dispatch between peers, Kiwix ZIM downloads, engine picker and Hugging Face GGUF downloads, web research, PDF reader.
- **2.8.0 to 2.8.3:** first-run choice of where files are saved, Hugging Face file picker, Hardware tab (boards, live GPU, drive speed), LAN web chat with a PIN, Project Gutenberg ebooks, ZIM updates, MOBI reader, themes applied everywhere, Create New Bot.
- **2.8.4:** live progress and Cancel for every bot, the Team (planner, workers, reviewer), Ask AIME launcher.
- **2.8.5 to 2.8.7:** in-app add-on downloads (size, progress, cancel), ZIM full-text search, offline maps, local images, a browser helper that asks before each step; SHA-256 checks for every add-on download; CUDA engine option for NVIDIA on x86_64; GPS check.
- **2.8.8 to 2.8.9:** longer timeouts for slow CPU models in bot and Team chat, smaller-only model fallback, friendly machine name, map viewer fixes.
- **2.9.0:** Local AI Tools can load the Test Suite tools source.
- **2.9.6 / 2.9.7:** a whole ZIM opens in place, and each file is listed once; 2.9.7 opens whole ZIMs in your full web browser from a small offline server on this computer only.

## 2.0.3 (2026-12-12)

AIME 2.0.3. The first public AIME 2.0 release. AIME can now run coding jobs straight from chat, checks its own work before it calls a job done, and links computers so they share models. All 1.x users can update.

#### Coding jobs from chat
- Ask for an app or a script in chat and AIME starts a coding job that writes real files in the project folder.
- Reply to a job and the reply continues that job on the coding model, instead of starting over.
- The project folder path is given to the agent at the top of every job, so files land where you expect.
- AIME refuses "TASK COMPLETE" when no file was written, and asks the model to try once more.
- Multi-agent tools are off. One agent works on one job at a time.
- A job that makes no progress for 5 minutes, or hits the same error twice, stops with a clear message instead of hanging.

#### AIME checks its own work
- A job is not marked done until AIME has seen the program run without errors.
- Hardcoded results, placeholder text such as YOUR_API_KEY, and config files that their program cannot parse are flagged. The model gets one round to fix them; if the problems remain, the job fails and says why.
- Models of 4B or less get a warning that results may be shallow.

#### Models and memory
- A model already loaded in Ollama is never refused by the memory guard in the middle of a job.
- When the last model in a job fails, AIME really runs a fallback: the same model on a paired computer, or a smaller model that fits this one.
- NVIDIA GPUs are detected without nvidia-smi.
- qwen3:14b is preferred for coding when it fits.
- Hugging Face and Flathub search fixed. Local AI has a tool search box.

#### Linked computers and desktop
- Paired computers hand a model request to the peer that has the model, instead of failing with 403.
- Chat streams can run for up to 15 minutes.
- A Bots tab replaces the X tab. Theme presets and a new sidebar order.
- AIME opens to About the first time after an update, with a Donations box.
- Empty placeholder folders left in AIME-Projects by older versions are removed on start. Folders with anything in them are never touched.

2.0.0, 2.0.1 and 2.0.2 were private builds that led to 2.0.3.

## 1.2.0 (2026-12-08)

Security hardening release: fixes 5 privately reported security issues in the local API, approval dialog, agent sandbox, voice/JARVIS inputs and peer link. Thanks to Nathan ([nathan-v](https://github.com/nathan-v)) for responsible disclosure. All users should update.

1.2.0 still pairs with 1.0.x peers. Upgrade both when you can.

## 1.0.10 (2026-12-05)

- About > Download and install now runs Flatpak on the host, so the update works from inside the AIME Flatpak. This fixes the `flatpak not found` error from 1.0.9. After a successful install or rollback, AIME tells you to restart.
- Ticking Check 3rd Party Sources immediately searches the MCP Registry and Flathub in the background and refreshes the Tools table, with a status line and a Search button.

## 1.0.9 (2026-12-05)

- Chat on Auto uses a small model that does not hide a long thinking step, and it stays loaded. "do it", "please do", and "go ahead" start a job that is waiting.
- Peer checks run in the background, so the window stays usable. A missed check keeps a peer for 30 seconds. Repeated failed handshakes block that computer for 10 minutes.
- Add peer checks the address before it saves, and each saved peer shows Connected, Not answering, Code mismatch, or Locked out.
- Local AI shows Installed Models, the model database, Installed Tools, then Tools. Installed models are hidden from the database unless Show installed is on. Column widths can be dragged and are remembered.
- Check 3rd Party Sources is off until you tick it.
- Voicebox, Chatterbox and Piper install only when their files are really on disk.

## 1.0.8 (2026-12-05)

- Pairing accepts a code typed on both machines. Ticking LAN access with no code generates one and shows it. The peer port listens once that code is set, and only an added address is allowed to use it.
- After an upgrade, a leftover AIME that still holds port 8765 is stopped, and the new service is started.
- JARVIS Mode starts on. A computer where it was turned off stays off.
- HTTP errors in the window show the server's message.

## 1.0.7.1 (draft, never published)

- After an upgrade, AIME stops the older copy still holding ports 8765 and 8766, then starts the new service. This fix shipped in 1.0.8.

## 1.0.7 (2026-12-04, published as a pre-release for testers)

- Each Local AI list has its own drag handle, and the height is saved.
- Model search runs again when the query, size, category, or fits-this-machine setting changes.
- Saved Memory notes are added to every chat.
- Times use this computer's time zone.
- Home can rebuild an app or a website from a spec, a file, or a screenshot.
- About has Check now and a schedule: Manual, Daily, Weekly, Monthly, or Never. Download starts after you confirm, the sha256 or Flatpak signature is checked, and the previous bundle is kept.

## 1.0.6 (test build, not published)

Custom themes, multi-select model downloads with a total size, models that do not fit hidden, and chat, memory and jobs kept across an upgrade. Its work shipped in 1.0.7.

## 1.0.5 (test only, not published)

Fixes from 1.0.4, a security pass on the API token, session and jobs API, and the first model database for the Ollama library and Hugging Face GGUFs.

## 1.0.3 and 1.0.4 (not published)

Committed between 1.0.2 and the test builds. 1.0.3 restored chat by sending the window's session token with every message. 1.0.4 made tool requests become jobs and kept a failed job's log. No release notes were written for them.

## 1.0.2 (2026-12-01)

- Fixes the talk key on Debian and Cyberdeck OS. The Flatpak asks the host shell where `qdbus6` is, then runs that program.

## 1.0.1 (2026-12-01)