#!/usr/bin/env python3
"""Sign a release checksum file (SHA256SUMS) with Ed25519 and verify against assets/aime-release.pub.

Usage:
  python3 scripts/sign-release.py SHA256SUMS [SHA256SUMS.sig]
Private key path: $AIME_SIGNING_KEY or /workspace/.aime-release-signing/aime-release.key
"""
import base64
import os
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'desktop'))
from ed25519verify import verify_ed25519


def main():
    if len(sys.argv) < 2:
        sys.exit('usage: sign-release.py <SHA256SUMS> [output.sig]')
    target = pathlib.Path(sys.argv[1]).resolve()
    sig_out = pathlib.Path(sys.argv[2]).resolve() if len(sys.argv) >= 3 else target.with_name(target.name + '.sig')
    key_path = pathlib.Path(os.environ.get('AIME_SIGNING_KEY') or '/workspace/.aime-release-signing/aime-release.key')
    pub_path = ROOT / 'assets' / 'aime-release.pub'
    if not key_path.is_file():
        sys.exit(f'signing key not found: {key_path}')
    if not pub_path.is_file():
        sys.exit(f'public key not found: {pub_path}')
    raw_sig = subprocess.check_output(
        ['openssl', 'pkeyutl', '-sign', '-inkey', str(key_path), '-rawin', '-in', str(target)]
    )
    if len(raw_sig) != 64:
        sys.exit(f'unexpected signature length: {len(raw_sig)}')
    b64 = base64.b64encode(raw_sig).decode('ascii') + '\n'
    sig_out.write_text(b64, encoding='ascii')
    if not verify_ed25519(target.read_bytes(), b64, pub_path.read_bytes()):
        sig_out.unlink(missing_ok=True)
        sys.exit('self-verification failed against assets/aime-release.pub')
    print(f'Signed and verified: {sig_out}')


if __name__ == '__main__':
    main()
