AIME 3.4.0 for Windows (x64) - the offline AI super-agent
==========================================================

INSTALL (recommended)
  Double-click AIME-3.4.0-win-x64.msi. It installs for your user only, needs no administrator
  rights and shows no UAC prompt. AIME goes to %LOCALAPPDATA%\AIME, with AIME shortcuts on the
  Desktop and in the Start Menu, and an entry in Settings > Apps > Installed apps.

INSTALL (zip)
  1. Unzip AIME-3.4.0-win-x64.zip anywhere.
  2. Double-click Install-AIME.cmd (no administrator needed).

CHECK THE DOWNLOAD
  The files are not code-signed yet, so Windows SmartScreen may warn. Compare the SHA-256 with
  SHA256SUMS.txt first:  certutil -hashfile AIME-3.4.0-win-x64.msi SHA256

USING AIME
  Open AIME from the Desktop or Start Menu. It is the same native desktop app as on Linux: About and
  Why it's free (https://www.veteranprepper.org/p/why-its-free.html), Home chat, Bots, Hardware, Jobs, Library, Local AI, Memory, Models, Peers, Projects and
  Settings (voice, JARVIS mode, Private Shared Memory, off by default). The AIME service listens on
  127.0.0.1 only and needs a per-user sign-in token; closing the window stops it.
  For local models install Ollama for your user:  winget install --id Ollama.Ollama --scope user
  The llama.cpp engine (Vulkan) is bundled. Agent jobs and a few Linux-only Local AI tools are not
  available on Windows in 3.3.0.

PEERS
  Peers pair over TCP 8766 / UDP 8767 with the same pairing code. If another machine cannot see this
  one, allow those ports for your Private network in Windows Firewall. Never open them to the internet.

UNINSTALL
  Settings > Apps > Installed apps > AIME > Uninstall (MSI install), or for the zip install:
  powershell -ExecutionPolicy Bypass -File "%LOCALAPPDATA%\AIME\uninstall.ps1"
  Your settings, memory and projects are kept (%APPDATA%\AIME and your AIME folder).
