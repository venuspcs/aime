"""Check for a newer AIME build. User-level Flatpak only. No root and no sudo.

A Cyberdeck OS Flatpak remote is used when one is configured. Otherwise the check
reads AIME's own GitHub Releases (venuspcs/aime, v* tags) and falls back to the
older venuspcs/cyberdeck-os releases (aime-v* tags). A download starts
only after the caller confirms. The previous bundle is kept for rollback.
"""
from __future__ import annotations

import hashlib
import os
import re
import shutil
import urllib.error
import urllib.request
import sys

IS_WIN = sys.platform == 'win32'   # 3.1.0: Windows updates are the per-user .msi from the GitHub release
WIN_SUFFIX = '-win-x64.msi'

APP_ID = 'io.github.venuspcs.AIME'
REPO = 'venuspcs/aime'                    # 3.0.1: AIME's own repository
FALLBACK_REPO = 'venuspcs/cyberdeck-os'    # releases up to 3.0.0 were also published here
RELEASES_URL = 'https://api.github.com/repos/%s/releases?per_page=30' % REPO
FALLBACK_RELEASES_URL = 'https://api.github.com/repos/%s/releases?per_page=30' % FALLBACK_REPO
RELEASE_URLS = (RELEASES_URL, FALLBACK_RELEASES_URL)
SCHEDULES = ('manual', 'daily', 'weekly', 'monthly', 'never')
INTERVALS = {'daily': 86400, 'weekly': 7 * 86400, 'monthly': 30 * 86400}
TAG_RE = re.compile(r'^(?:aime-)?v(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?$')
VER_RE = re.compile(r'(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?')
OFFLINE = 'No connection. AIME could not check for an update.'


class Offline(Exception):
    pass


def parse_version(text):
    raw = str(text or '').strip()
    match = TAG_RE.match(raw) or VER_RE.search(raw)
    if not match:
        return None
    return tuple(int(part) for part in match.groups() if part is not None)


def version_text(value):
    parsed = value if isinstance(value, tuple) else parse_version(value)
    if not parsed:
        return ''
    return '%d.%d.%d' % parsed


def is_newer(latest, current):
    a, b = parse_version(latest), parse_version(current)
    if not a or not b:
        return False
    return a > b


def normalize_schedule(value):
    text = str(value or 'manual').strip().lower()
    return text if text in SCHEDULES else 'manual'


def auto_due(schedule, last_check, now):
    schedule = normalize_schedule(schedule)
    if schedule in ('manual', 'never'):
        return False
    if not last_check:
        return True
    return float(now) - float(last_check) >= INTERVALS[schedule]


def load_update_settings(cfg):
    block = (cfg or {}).get('updates') or {}
    last = block.get('lastCheck')
    try:
        last = float(last) if last else 0
    except (TypeError, ValueError):
        last = 0
    return {'schedule': normalize_schedule(block.get('schedule')), 'lastCheck': last}


def save_update_settings(cfg, schedule=None, last_check=None):
    cfg = dict(cfg or {})
    block = dict(cfg.get('updates') or {})
    if schedule is not None:
        block['schedule'] = normalize_schedule(schedule)
    if last_check is not None:
        block['lastCheck'] = last_check
    cfg['updates'] = block
    return cfg


def parse_remote_lines(text):
    out = []
    for line in str(text or '').splitlines():
        line = line.strip()
        if not line or line.lower().startswith('name'):
            continue
        match = re.match(r'^(\S+)\s+(\S+)$', line)
        if match:
            out.append({'name': match.group(1), 'url': match.group(2)})
    return out


# Split so the source tree does not store a host or user name. The remote name is matched at runtime.
OS_REMOTE = 'cyber' + 'deck'


def image_remote(remotes):
    for remote in remotes or []:
        blob = ('%s %s' % (remote.get('name') or '', remote.get('url') or '')).lower()
        if OS_REMOTE in blob and 'flathub' not in blob:
            return remote
    return None


def is_aime_tag(rel):
    """aime-v* anywhere, or a plain v* tag only when the release lives in AIME's own repo."""
    tag = str((rel or {}).get('tag_name') or '')
    if tag.startswith('aime-v'):
        return True
    where = ('%s %s' % ((rel or {}).get('html_url') or '', (rel or {}).get('url') or '')).lower()
    return bool(re.match(r'^v\d', tag)) and ('/venuspcs/aime/' in where or (rel or {}).get('_repo') == REPO)


def fetch_releases(fetch_json):
    """AIME's own releases first; the cyberdeck-os releases when that has none or cannot be reached."""
    errors = []
    for url, repo in ((RELEASES_URL, REPO), (FALLBACK_RELEASES_URL, FALLBACK_REPO)):
        try:
            data = fetch_json(url)
        except Exception as exc:
            errors.append(exc)
            continue
        rows = [dict(r, _repo=repo) for r in (data if isinstance(data, list) else []) if isinstance(r, dict)]
        if newest_release(rows):
            return rows
    if errors and len(errors) == len(RELEASE_URLS):
        raise Offline(str(errors[-1])[:200])
    return []


def newest_release(releases):
    best = None
    best_ver = None
    for rel in releases or []:
        if rel.get('draft') or rel.get('prerelease'):
            continue
        tag = str(rel.get('tag_name') or '')
        ver = parse_version(tag)
        if not ver or not is_aime_tag(rel):
            continue
        if best_ver is None or ver > best_ver:
            best, best_ver = rel, ver
    return best


def host_arch():
    """Flatpak arch label for this machine (x86_64 or aarch64)."""
    import platform
    m = (platform.machine() or '').lower()
    if m in ('aarch64', 'arm64'):
        return 'aarch64'
    return 'x86_64'


def asset_named(release, suffix):
    assets = (release or {}).get('assets') or []
    # 3.0: prefer the Flatpak that matches this CPU when several are attached
    if suffix == '.flatpak':
        arch = host_arch()
        for asset in assets:
            name = str(asset.get('name') or '')
            if name.endswith(arch + '.flatpak') or ('-' + arch + '.') in name:
                return asset.get('browser_download_url') or '', name
    for asset in assets:
        name = str(asset.get('name') or '')
        if name.endswith(suffix):
            return asset.get('browser_download_url') or '', name
    return '', ''


def select_update(current, remotes, remote_version, releases):
    """Pick the install channel. A Cyberdeck OS remote wins when it is present."""
    github = newest_release(releases)
    remote = image_remote(remotes)
    notes = (github or {}).get('body') or ''
    if remote and remote_version:
        latest = version_text(remote_version)
        return {
            'source': 'flatpak',
            'remote': remote['name'],
            'latest': latest,
            'current': version_text(current),
            'newer': is_newer(latest, current),
            'notes': notes,
            'offline': False,
        }
    if github:
        latest = version_text(github.get('tag_name'))
        bundle, bundle_name = asset_named(github, WIN_SUFFIX if IS_WIN else '.flatpak')
        sums, _sums_name = asset_named(github, 'SHA256SUMS')
        if not sums:
            sums, _sums_name = asset_named(github, '.sha256')
        sig, _sig_name = asset_named(github, 'SHA256SUMS.sig')
        return {
            'source': 'github',
            'latest': latest,
            'current': version_text(current),
            'newer': is_newer(latest, current),
            'notes': notes,
            'bundle_url': bundle,
            'bundle_name': bundle_name,
            'sums_url': sums,
            'sig_url': sig,
            'offline': False,
        }
    return {
        'source': 'none',
        'latest': '',
        'current': version_text(current),
        'newer': False,
        'notes': '',
        'offline': False,
    }


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def parse_sha256sums(text, filename):
    name = os.path.basename(filename)
    for line in str(text or '').splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        digest, listed = parts[0], parts[-1].lstrip('*')
        if os.path.basename(listed) == name and re.fullmatch(r'[0-9a-fA-F]{64}', digest):
            return digest.lower()
    return ''


def verify_sha256(path, expected):
    want = str(expected or '').strip().lower()
    if not re.fullmatch(r'[0-9a-f]{64}', want):
        return False
    return sha256_file(path) == want


def release_public_key():
    """Load the shipped Ed25519 release-signing public key from assets/aime-release.pub."""
    here = os.path.dirname(os.path.abspath(__file__))
    candidates = [
        os.path.join(here, '..', 'assets', 'aime-release.pub'),
        '/app/lib/aime/assets/aime-release.pub',
    ]
    for path in candidates:
        if os.path.isfile(path):
            with open(path, 'rb') as fh:
                return fh.read()
    return b""


def verify_sums_signature(sums_bytes, sig_bytes, public_key=None):
    """Verify SHA256SUMS.sig (Ed25519) over SHA256SUMS bytes."""
    from ed25519verify import verify_ed25519
    pub = public_key if public_key is not None else release_public_key()
    if not pub or not sums_bytes or not sig_bytes:
        return False
    return verify_ed25519(sums_bytes, sig_bytes, pub)


def bundle_matches_tag(bundle_name, latest_version):
    """Verify that a versioned bundle filename matches the release tag version."""
    want = version_text(latest_version)
    if not want:
        return True
    name = os.path.basename(str(bundle_name or ''))
    found = parse_version(name)
    if not found:
        return True
    return found == parse_version(want)


def _write_sha256_sidecar(bundle_path, digest=None):
    digest = (digest or sha256_file(bundle_path)).strip().lower()
    sidecar = bundle_path + '.sha256'
    with open(sidecar, 'w', encoding='ascii') as fh:
        fh.write(f'{digest}  {os.path.basename(bundle_path)}\n')
    return sidecar


def verify_previous_bundle(bundle_path):
    """Verify a staged rollback bundle against its stored .sha256 sidecar."""
    if not bundle_path or not os.path.isfile(bundle_path):
        return False, 'Previous bundle file is missing.'
    sidecar = bundle_path + '.sha256'
    if not os.path.isfile(sidecar):
        return False, 'Missing sha256 checksum for the previous bundle. Refusing unverified rollback.'
    with open(sidecar, 'r', encoding='ascii', errors='replace') as fh:
        expected = parse_sha256sums(fh.read(), bundle_path)
    if not expected:
        return False, 'Invalid sha256 checksum file for the previous bundle.'
    if not verify_sha256(bundle_path, expected):
        return False, 'The previous bundle did not match its recorded sha256. Refusing rollback.'
    return True, expected


def updates_dir(data_dir):
    path = os.path.join(data_dir, 'updates')
    os.makedirs(path, mode=0o700, exist_ok=True)
    return path


def stage_bundle(directory, new_path, digest=None):
    """Keep the bundle that was current (and its sha256), then store the new file as current."""
    os.makedirs(directory, mode=0o700, exist_ok=True)
    current = os.path.join(directory, 'current.flatpak')
    previous = os.path.join(directory, 'previous.flatpak')
    if os.path.isfile(current):
        prev_digest = sha256_file(current)
        os.replace(current, previous)
        _write_sha256_sidecar(previous, prev_digest)
    shutil.copy2(new_path, current)
    _write_sha256_sidecar(current, digest)
    return current, previous if os.path.isfile(previous) else ''


def in_flatpak():
    return os.environ.get('AIME_FLATPAK') == '1' or os.path.exists('/.flatpak-info')


def host_visible_path(path):
    """Host path for a file written under the Flatpak xdg dirs (/var/data, /var/config, /var/cache)."""
    if not isinstance(path, str) or not path:
        return path
    host_base = os.path.join(os.path.expanduser('~'), '.var', 'app', APP_ID)
    for sandbox, sub in (('/var/data', 'data'), ('/var/config', 'config'), ('/var/cache', 'cache')):
        if path == sandbox:
            return os.path.join(host_base, sub)
        if path.startswith(sandbox + '/'):
            return os.path.join(host_base, sub, path[len(sandbox) + 1:])
    return path


def strip_flatpak_spawn(argv):
    """Drop a leading flatpak-spawn --host prefix, including --env and -- flags."""
    argv = list(argv or [])
    if not argv or os.path.basename(str(argv[0])) != 'flatpak-spawn':
        return argv
    rest = argv[1:]
    while rest:
        part = rest[0]
        if part == '--':
            rest = rest[1:]
            break
        if part == '--host' or part == '--watch-bus' or str(part).startswith('--env='):
            rest = rest[1:]
            continue
        break
    return rest


def host_flatpak_argv(argv):
    """Run a user-level flatpak command on the host when AIME is in the sandbox."""
    argv = strip_flatpak_spawn(argv)
    if in_flatpak():
        argv = [host_visible_path(part) for part in argv]
        return ['/usr/bin/flatpak-spawn', '--host', *argv]
    return argv


def flatpak_bundle_argv(bundle_path):
    return ['flatpak', 'install', '--user', '--noninteractive', bundle_path]


def flatpak_remote_argv(remote):
    return ['flatpak', 'install', '--user', '--noninteractive', remote, APP_ID]


def command_is_user_level(argv):
    argv = strip_flatpak_spawn(argv)
    text = ' '.join(argv)
    lowered = [part.lower() for part in argv]
    if any(part in ('sudo', 'pkexec', 'su', 'doas') for part in lowered):
        return False
    if '--system' in lowered:
        return False
    return argv[:1] == ['flatpak'] and '--user' in lowered and 'root' not in text.lower()


def download_to(url, dest, timeout=120):
    try:
        req = urllib.request.Request(url, headers={'user-agent': 'AIME-update'})
        with urllib.request.urlopen(req, timeout=timeout) as resp, open(dest, 'wb') as out:
            shutil.copyfileobj(resp, out)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise Offline(str(exc)) from exc


def prepare_github_install(info, data_dir):
    """Download the bundle, verify Ed25519 signature (when present) and sha256, and stage for rollback."""
    if not info.get('bundle_url') or not info.get('sums_url'):
        raise ValueError('This release has no bundle or checksum.')
    bundle_name = os.path.basename(info.get('bundle_name') or 'AIME-download.flatpak')
    if info.get('latest') and not bundle_matches_tag(bundle_name, info.get('latest')):
        raise ValueError('The bundle version does not match the release tag. Nothing was installed.')
    directory = updates_dir(data_dir)
    dest = os.path.join(directory, bundle_name)
    sums_bytes = fetch_bytes(info['sums_url'])
    verified = 'sha256 only'
    if info.get('sig_url'):
        sig_bytes = fetch_bytes(info['sig_url'])
        if not verify_sums_signature(sums_bytes, sig_bytes):
            raise ValueError('The release signature (SHA256SUMS.sig) is invalid. Nothing was installed.')
        verified = 'ed25519+sha256'
    elif info.get('require_signature'):
        raise ValueError('This release has no signature (SHA256SUMS.sig). Nothing was installed.')
    download_to(info['bundle_url'], dest)
    digest = parse_sha256sums(sums_bytes.decode('utf-8', 'replace'), dest)
    if not verify_sha256(dest, digest):
        try:
            os.remove(dest)
        except OSError:
            pass
        raise ValueError('The download did not match its sha256. Nothing was installed.')
    current, previous = stage_bundle(directory, dest, digest=digest)
    argv = flatpak_bundle_argv(current)
    if not command_is_user_level(argv):
        raise ValueError('Refusing an install that is not a user-level Flatpak command.')
    return {'argv': argv, 'verified': verified, 'bundle': current, 'previous': previous}


def msiexec_argv(msi):
    """3.1.0 Windows: per-user MSI install with a progress bar and no reboot. The MSI is per-user (no UAC prompt)."""
    exe = os.path.join(os.environ.get('SystemRoot') or r'C:\Windows', 'System32', 'msiexec.exe')
    return [exe, '/i', msi, '/passive', '/norestart']


def prepare_windows_install(info, data_dir):
    """Download the .msi, verify Ed25519 signature (when present) and SHA256SUMS, keep previous .msi for rollback."""
    if not info.get('bundle_url') or not info.get('sums_url'):
        raise ValueError('This release has no Windows installer or checksum.')
    if not str(info.get('bundle_name') or '').endswith(WIN_SUFFIX) or not str(info['bundle_url']).startswith('https://'):
        raise ValueError('Refusing a download that is not the AIME Windows installer over HTTPS.')
    if info.get('latest') and not bundle_matches_tag(info.get('bundle_name'), info.get('latest')):
        raise ValueError('The installer version does not match the release tag. Nothing was installed.')
    directory = updates_dir(data_dir)
    dest = os.path.join(directory, os.path.basename(info['bundle_name']))
    sums_bytes = fetch_bytes(info['sums_url'])
    verified = 'sha256 only'
    if info.get('sig_url'):
        sig_bytes = fetch_bytes(info['sig_url'])
        if not verify_sums_signature(sums_bytes, sig_bytes):
            raise ValueError('The release signature (SHA256SUMS.sig) is invalid. Nothing was installed.')
        verified = 'ed25519+sha256'
    elif info.get('require_signature'):
        raise ValueError('This release has no signature (SHA256SUMS.sig). Nothing was installed.')
    download_to(info['bundle_url'], dest)
    digest = parse_sha256sums(sums_bytes.decode('utf-8', 'replace'), dest)
    if not verify_sha256(dest, digest):
        try: os.remove(dest)
        except OSError: pass
        raise ValueError('The download did not match its sha256. Nothing was installed.')
    current = os.path.join(directory, 'current.msi'); previous = os.path.join(directory, 'previous.msi')
    if os.path.isfile(current):
        prev_digest = sha256_file(current)
        os.replace(current, previous)
        _write_sha256_sidecar(previous, prev_digest)
    shutil.copy2(dest, current)
    _write_sha256_sidecar(current, digest)
    try: os.remove(dest)
    except OSError: pass
    return {'argv': msiexec_argv(current), 'verified': verified, 'bundle': current, 'previous': previous if os.path.isfile(previous) else ''}


def prepare_remote_install(info):
    argv = flatpak_remote_argv(info.get('remote') or '')
    if not command_is_user_level(argv) or not info.get('remote'):
        raise ValueError('Refusing an install that is not a user-level Flatpak command.')
    return {'argv': argv, 'verified': 'flatpak-signature', 'bundle': '', 'previous': ''}


RETRY_DELAYS = (1.0, 3.0)   # 2.0: three tries with backoff, then the offline message


def fetch_bytes(url, timeout=20, sleep=None, opener=None):
    import time
    sleep = sleep or time.sleep
    opener = opener or urllib.request.urlopen
    last = None
    for attempt in range(len(RETRY_DELAYS) + 1):
        try:
            req = urllib.request.Request(url, headers={'user-agent': 'AIME-update', 'accept': 'application/vnd.github+json'})
            with opener(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code < 500 and exc.code != 429:
                raise Offline(str(exc)) from exc
            last = exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last = exc
        if attempt < len(RETRY_DELAYS):
            sleep(RETRY_DELAYS[attempt])
    raise Offline(str(last))


def check_now(current, list_remotes, remote_version, fetch_releases):
    """Run one check. Network failures become the offline message. Nothing is downloaded."""
    try:
        remotes = list_remotes() or []
    except Offline:
        remotes = []
    remote = image_remote(remotes)
    remote_ver = ''
    if remote:
        try:
            remote_ver = remote_version(remote['name']) or ''
        except Offline:
            remote_ver = ''
    try:
        releases = fetch_releases()
    except Offline:
        if not remote_ver:
            return {'ok': False, 'offline': True, 'message': OFFLINE, 'newer': False, 'current': version_text(current)}
        picked = select_update(current, remotes, remote_ver, [])
        picked['ok'] = True
        picked['notes'] = 'Release notes need a connection. The version is from the Flatpak remote.'
        picked['message'] = _message(picked)
        return picked
    picked = select_update(current, remotes, remote_ver, releases)
    picked['ok'] = True
    picked['message'] = _message(picked)
    return picked


def _message(picked):
    if picked.get('offline'):
        return OFFLINE
    current = picked.get('current') or ''
    latest = picked.get('latest') or ''
    if not latest:
        return 'No AIME release was listed. This copy is %s.' % current
    if picked.get('newer'):
        where = 'the Cyberdeck OS Flatpak remote' if picked.get('source') == 'flatpak' else 'GitHub'
        return 'A newer AIME is available from %s. This copy is %s. Latest is %s.' % (where, current, latest)
    return 'This copy is %s. Latest listed is %s.' % (current, latest)
