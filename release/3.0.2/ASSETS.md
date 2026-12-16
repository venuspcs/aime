# AIME 3.0.2 release assets

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `AIME-3.0.2-x86_64.flatpak` | 318,521,928 | `f931a6f42814d0f0c6f8c0d89ecc4304a39634d27e23549375bd9b9cb9cfc300` |
| `AIME-3.0.2-aarch64.flatpak` | 303,332,344 | `10ca83b60ac89779c1235eba636b4a77d40857e360ec857b87a452cdd8ed2be3` |
| `SHA256SUMS` | 185 | |

Built from commit eaa4404. x86_64: full flatpak-builder build. aarch64: the tested 3.0.0 aarch64 runtime payload (node, PyQt6, llama-server, kiwix-serve, node_modules) with the 3.0.2 AIME source, metadata and BUILD stamp from the same commit; no native code changed between 3.0.0 and 3.0.2.
