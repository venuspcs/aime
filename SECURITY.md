# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 3.2.x | Yes, the current release |
| 3.1.x and 3.0.x | Please update to 3.2.0 |
| 2.0.3 and earlier | Please update to 3.2.0 |

## Reporting a vulnerability

Please report a vulnerability in private. Do not open a public issue for an unfixed vulnerability.

1. Open a draft security advisory on this repository: <https://github.com/venuspcs/aime/security/advisories/new>.
2. Say which AIME version you run (from the About tab), what is affected, and what an attacker could do. You do not need to write an exploit.

The maintainer will acknowledge a private report, work on a fix before any public write-up, and credit you if you want to be named. There is no bug-bounty program.

## How AIME protects you

- AIME runs as your desktop user. She never runs as root on her own computer and does not keep your password. A step that needs an administrator goes through your desktop's own password prompt, every time.
- The local API listens on `127.0.0.1` only and needs a per-session token.
- Coding jobs run in a sandbox with no network and see only the project folder.
- Linking computers is off until you turn it on. The peer port opens only after a pairing code is set, and only addresses you add may connect.
- Nothing downloads without your yes. Downloads are checked against a sha256 where one is published.

More detail is in [the AIME security notes](docs/SECURITY-NOTES.md).
