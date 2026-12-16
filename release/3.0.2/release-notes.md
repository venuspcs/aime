# AIME 3.0.2: one memory for all your AIMEs

**AIME now remembers what you tell her, on every computer you own.** Tell her once, ask her anywhere. AIME 3.0.2 brings optional **Meko mode**: a shared memory that follows AIME across your desktop, your laptop and your Raspberry Pi, while your models and chats keep running on your own hardware.

Free and open source, built by a disabled Navy veteran.

## What's new

### "Remember ..." just works
Type *"Remember my truck is a white 2021 Ford F150"* in chat and AIME saves it and tells you so: **Saved to Meko**. Lines like "Note that ..." and "My ... is ..." work too. With Meko off, the fact is saved on this computer instead.

### Recall in any chat, on any machine
Ask *"What truck do I have?"* tomorrow, in a brand-new chat, on a different AIME, and she knows. Before each reply AIME looks through your saved memories and past chats, puts the facts she finds right in front of the model, and tells it to use them. Even small local models like Llama 3.2 3B get it right.

### New chat button
Start a fresh conversation with one click. **Clear** wipes the screen but keeps the conversation going; **New chat** starts a new one, and everything you told her before is still remembered.

### Instant Meko switch
Turn Meko mode on or off in Settings and it takes effect right away. No extra Save click.

### Remember box in Settings
Type a fact AIME should always know, press **Remember this**, done. Settings also shows what the last memory search found, so you can see recall working.

### Meko mode is your choice
Meko mode is **off by default**. Turn it on with your own free [Meko](https://mekodata.ai) API key to share memory, knowledge and chat history across all your AIMEs. Your key stays in its own private file on your computer and is never logged or shared with linked machines. If the connection drops, AIME keeps working and catches up later. Leave Meko off and AIME stays 100% offline, exactly like before.

### Also in this release
- Updates now come from AIME's own repository, [github.com/venuspcs/aime](https://github.com/venuspcs/aime). From 3.0.2 on, **About > Check for updates** finds every new release here.
- Everything from 3.0: local chat and coding jobs, the Library with full ZIM browsing, offline maps, local images, bots and a Team, and linked computers on x86_64 and ARM64.

## Downloads

| File | For | SHA-256 |
| --- | --- | --- |
| `AIME-3.0.2-x86_64.flatpak` | Intel / AMD PCs | `f931a6f42814d0f0c6f8c0d89ecc4304a39634d27e23549375bd9b9cb9cfc300` |
| `AIME-3.0.2-aarch64.flatpak` | ARM64 / Raspberry Pi | `10ca83b60ac89779c1235eba636b4a77d40857e360ec857b87a452cdd8ed2be3` |
| `SHA256SUMS` | checksums for both | |

## Install

1. Install Flatpak and add Flathub if needed:
   `flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo`
2. Download the Flatpak for your CPU and `SHA256SUMS` into the same folder.
3. Check the download: `sha256sum -c --ignore-missing SHA256SUMS`
4. Install: `flatpak install --user AIME-3.0.2-<your-arch>.flatpak`
5. Open **AIME** from your app menu, or run `flatpak run io.github.venuspcs.AIME`.

## Upgrade

Chat, memory notes, jobs and settings stay on this computer.

- Coming from 3.0.0 or older: install 3.0.2 once with the steps above (the older updater looks in the old Cyberdeck OS repository). From 3.0.2 on, **About > Check for updates** does it for you.
- Or from a terminal: `sha256sum -c --ignore-missing SHA256SUMS`, then `flatpak install --user AIME-3.0.2-<your-arch>.flatpak`.

Upgrade every linked computer when you can.

## Windows

AIME for Windows is coming in January 2027, for x86-64 and ARM64.

## Security

- AIME never runs as root. Flatpak installs for your user only; no sudo.
- Coding jobs run in a sandbox with no network and no host access.
- Meko mode is off until you turn it on, and your Meko key never leaves this computer except to talk to Meko.

Full history: [CHANGELOG.md](https://github.com/venuspcs/aime/blob/main/CHANGELOG.md). Like AIME? [Sponsor on GitHub](https://github.com/sponsors/venuspcs).
