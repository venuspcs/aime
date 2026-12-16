# AIME 3.0.2

Offline AI for your own Linux computers, now with an optional shared memory across all of them. Chat, write and run code, search your files and ZIM libraries, make images, and link machines so they share the work, without sending your data to the cloud.

Free and open source.

## Downloads

- [AIME 3.0.2 release](https://github.com/venuspcs/aime/releases/tag/v3.0.2)
  - `AIME-3.0.2-x86_64.flatpak` (Intel/AMD)
  - `AIME-3.0.2-aarch64.flatpak` (ARM64 / Raspberry Pi)
  - `SHA256SUMS`

```
f931a6f42814d0f0c6f8c0d89ecc4304a39634d27e23549375bd9b9cb9cfc300  AIME-3.0.2-x86_64.flatpak
10ca83b60ac89779c1235eba636b4a77d40857e360ec857b87a452cdd8ed2be3  AIME-3.0.2-aarch64.flatpak
```

## Install

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
sha256sum -c --ignore-missing SHA256SUMS
flatpak install --user AIME-3.0.2-x86_64.flatpak   # or AIME-3.0.2-aarch64.flatpak
flatpak run io.github.venuspcs.AIME
```

Coming from 3.0.0 or older, install 3.0.2 once with the commands above. From 3.0.2 on, **About > Check for updates** finds new releases in this repository.

## New in 3.0.2

- Optional Meko mode (off by default): one shared memory for all your AIMEs
- "Remember ..." in chat saves the fact and confirms it
- Recall in any chat, on any of your computers, even on small local models
- New chat button next to Clear
- The Meko switch applies the moment you flip it; Remember box in Settings

## What is in 3.0

- Local chat and coding jobs that write, run, and check real files
- Library: music, video, ebooks, ZIMs (full browser view), notes, offline maps
- Linked computers that share models and jobs (x86_64 and ARM64)
- Local image making and a browser agent that asks before each step
- Bots and a Team that plans, works, and reviews on your models
- Models you choose (Ollama and Hugging Face GGUFs); nothing is bundled

## Security

AIME never runs as root. Coding jobs are sandboxed with no network. LAN features stay on your network. Meko mode is off unless you turn it on, and your Meko key stays on your computer.
