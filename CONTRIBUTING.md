# Contributing to AIME

Thank you for helping. AIME is free, offline AI for your own computers, and she stays free. Bug reports, fixes, translations, testing on new hardware and clear docs are all welcome.

## Report a bug or suggest a feature

- Open an issue: <https://github.com/venuspcs/aime/issues>. The [AIME bug form](.github/ISSUE_TEMPLATE/aime_bug.yml) helps.
- Include the AIME version from the About tab, your Linux distribution, and your CPU (x86_64 or ARM64).
- Leave out tokens, pairing codes, passwords and personal files.

## Security problems

Please report a security problem in private, not in a public issue. See [SECURITY.md](SECURITY.md).

## Run the tests

The tests need Node.js 24 and Python 3 with PyQt6.

```sh
npm test
```

`node test/scrub.test.mjs` checks that the tree holds no personal or machine-specific data.

## Build the Flatpak

```sh
sh flatpak/build.sh
```

The manifest is `flatpak/io.github.venuspcs.AIME.yml`, and it builds for x86_64 and aarch64. Build each CPU's bundle on a machine with that CPU.

## Pull requests

- Keep each pull request focused, and say what it changes and why.
- Run the tests before you open it.
- Keep the AIME design: the app opens to an About page with a Donate section, and the Donate button stays visible in the bottom right corner.
- AIME never runs as root on its own computer, and nothing downloads without the user's yes. Please keep both.

## Licenses

- Code, build files and scripts: GNU GPL v3.0 or later. See [LICENSE](LICENSE).
- Documentation (the Markdown files, including this one): CC BY 4.0. See [LICENSE-docs](LICENSE-docs).

There is no separate contributor license agreement.
