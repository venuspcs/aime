#!/usr/bin/env python3
"""Voice components: detect, plan and install (user-level only: a private venv + model files under ~/.local/share/aime). No root, ever.
CLI:  deps.py status | plan | install [--yes] [--voice NAME] [--stt NAME]...   (install refuses to run without --yes: the GUI asks the user first)"""
import hashlib, json, os, shutil, subprocess, sys, urllib.request

IS_WIN = sys.platform == 'win32'
# 3.1.0 Windows: per-user data in %LOCALAPPDATA%\AIME\voice. The bundled embeddable Python has no venv module, so the voice
# libraries go into a private folder (pip --target) that only the voice worker adds to its sys.path.
_WIN_DATA = os.path.join(os.environ.get('LOCALAPPDATA') or os.path.expanduser('~'), 'AIME') if IS_WIN else ''
DATA = os.environ.get('AIME_VOICE_DIR') or (_WIN_DATA if IS_WIN else os.path.join(os.environ.get('XDG_DATA_HOME') or os.path.expanduser('~/.local/share'), 'aime'))
ROOT = os.path.join(DATA, 'voice'); VENV = os.path.join(ROOT, 'venv'); PY = os.path.join(VENV, 'bin', 'python'); WHISPER = os.path.join(ROOT, 'whisper')
LIBS = os.path.join(ROOT, 'libs')
if IS_WIN:
    PY = os.path.join(os.path.dirname(os.path.abspath(sys.executable)), 'python.exe')   # the bundled interpreter (QProcess starts it with no console)
    PIP_PYZ = os.path.join(os.path.dirname(PY), 'pip.pyz')


def _py_code(code):
    # Windows: the ._pth file ignores PYTHONPATH, so the private library folder is added in code.
    return ('import sys; sys.path.insert(0, %r); ' % LIBS + code) if IS_WIN else code

def voices_dir():
    """Piper voices follow Local AI storage when that folder has .onnx files, even if AIME_VOICE_DIR is set."""
    fallback = os.path.join(DATA, 'voices')
    try:
        from local_ai.storage import source_map
        chosen = source_map().get('voices') or ''
        if chosen and os.path.isdir(chosen) and any(name.endswith('.onnx') for name in os.listdir(chosen)):
            return chosen
    except Exception:
        pass
    return fallback

VOICES = voices_dir()
HF = 'https://huggingface.co'
PIP = ['piper-tts', 'pywhispercpp', 'numpy', 'tqdm', 'requests', 'scipy', 'scikit-learn']
if IS_WIN: PIP = PIP + ['sounddevice']   # 3.1.0: mic and speaker through PortAudio (WASAPI/MME) instead of parecord/paplay
STT = {'tiny.en': dict(url=f'{HF}/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin', sha1='c78c86eb1a8faa21b369bcd33207cc90d64ae9df', mb=75),
       'base.en': dict(url=f'{HF}/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin', sha1='137c40403d78fd54d454da0f9bd998f78703390c', mb=142)}
VOICE_CATALOG = {n: dict(mb=63, base=f'{HF}/rhasspy/piper-voices/resolve/main/en/en_US/{who}/medium/{n}') for n, who in
                 (('en_US-lessac-medium', 'lessac'), ('en_US-amy-medium', 'amy'), ('en_US-ryan-medium', 'ryan'))}
DEFAULT_VOICE = 'en_US-lessac-medium'; DEFAULT_STT = ['tiny.en', 'base.en']


def libs_ok():
    if not os.path.exists(PY): return False
    try: return subprocess.run([PY, '-c', _py_code('import piper, pywhispercpp, numpy, openwakeword.vad' + (', sounddevice' if IS_WIN else ''))], capture_output=True, timeout=60).returncode == 0
    except Exception: return False


def installed_stt(): return [n for n in STT if os.path.exists(os.path.join(WHISPER, f'ggml-{n}.bin'))]
def installed_voices():
    folder = voices_dir()
    return sorted(f[:-5] for f in os.listdir(folder) if f.endswith('.onnx')) if os.path.isdir(folder) else []


def status():
    if IS_WIN:
        ok = libs_ok(); return dict(libs=ok, stt=installed_stt(), voices=installed_voices(), recorder=ok, player=ok)
    return dict(libs=libs_ok(), stt=installed_stt(), voices=installed_voices(), recorder=bool(shutil.which('parecord') or shutil.which('pw-record')), player=bool(shutil.which('paplay')))


def plan(stt=None, voice=None):
    """What is missing, as human-readable steps with sizes (shown to the user before anything is downloaded)."""
    st = status(); steps = []
    if not st['libs']: steps.append(dict(id='libs', text='Private Python environment with Piper (speech), whisper.cpp bindings (hearing), openWakeWord + Silero VAD', mb=170))
    for n in (stt or DEFAULT_STT):
        if n not in st['stt']: steps.append(dict(id=f'stt:{n}', text=f'Whisper speech-recognition model {n}', mb=STT[n]['mb']))
    v = voice or DEFAULT_VOICE
    if v not in st['voices']: steps.append(dict(id=f'voice:{v}', text=f'Piper voice {v}', mb=VOICE_CATALOG[v]['mb']))
    return steps


def _download(url, dest, log, sha1=None):
    os.makedirs(os.path.dirname(dest), exist_ok=True); tmp = dest + '.part'; h = hashlib.sha1()
    with urllib.request.urlopen(url, timeout=60) as r, open(tmp, 'wb') as f:
        total = int(r.headers.get('content-length') or 0); got = 0; last = 0
        while True:
            b = r.read(1 << 20)
            if not b: break
            f.write(b); h.update(b); got += len(b)
            if total and got - last > 8 << 20: log(f'  {os.path.basename(dest)}: {got >> 20} / {total >> 20} MB'); last = got
    if sha1 and h.hexdigest() != sha1: os.unlink(tmp); raise RuntimeError(f'checksum mismatch for {os.path.basename(dest)}')
    os.replace(tmp, dest)


def install(steps, log=print):
    if IS_WIN:
        import ctypes
        if ctypes.windll.shell32.IsUserAnAdmin(): raise RuntimeError('refusing to install as administrator')
    elif os.geteuid() == 0: raise RuntimeError('refusing to install as root')
    for s in steps:
        log(f'• {s["text"]} (~{s["mb"]} MB)'); k = s['id']
        if k == 'libs':
            os.makedirs(ROOT, exist_ok=True)
            if IS_WIN:
                pip = [PY, PIP_PYZ]; tgt = ['--target', LIBS, '--only-binary=:all:', '--no-warn-script-location']   # wheels only: no compilers, no setup.py runs
                if not os.path.exists(PIP_PYZ): raise RuntimeError('pip.pyz is missing from this AIME install; reinstall AIME')
            else:
                if not os.path.exists(PY): subprocess.run([sys.executable, '-m', 'venv', VENV], check=True)
                pip = [PY, '-m', 'pip']; tgt = []
            for args in (['install', '-q', '--disable-pip-version-check', *tgt, *PIP], ['install', '-q', '--disable-pip-version-check', *tgt, '--no-deps', 'openwakeword==0.6.0']):
                p = subprocess.run([*pip, *args], capture_output=True, text=True)
                if p.returncode: raise RuntimeError('pip failed: ' + (p.stderr or p.stdout)[-400:])
            log('  downloading the small wake-word / VAD models (~8 MB)')
            p = subprocess.run([PY, '-c', _py_code("from openwakeword.utils import download_models; download_models(model_names=['hey_jarvis_v0.1'])")], capture_output=True, text=True)
            if p.returncode: raise RuntimeError('wake-word model download failed: ' + p.stderr[-300:])
        elif k.startswith('stt:'):
            n = k[4:]; _download(STT[n]['url'], os.path.join(WHISPER, f'ggml-{n}.bin'), log, STT[n]['sha1'])
        elif k.startswith('voice:'):
            n = k[6:]; b = VOICE_CATALOG[n]['base']; folder = voices_dir(); os.makedirs(folder, exist_ok=True); _download(b + '.onnx.json', os.path.join(folder, n + '.onnx.json'), log); _download(b + '.onnx', os.path.join(folder, n + '.onnx'), log)
        log('  done')


if __name__ == '__main__':
    a = sys.argv[1:]
    opt = lambda f: [a[i + 1] for i, x in enumerate(a) if x == f and i + 1 < len(a)]
    if not a or a[0] == 'status': print(json.dumps(status(), indent=1))
    elif a[0] == 'plan': print(json.dumps(plan(opt('--stt') or None, (opt('--voice') or [None])[0]), indent=1))
    elif a[0] == 'install':
        if '--yes' not in a: sys.exit('install needs --yes (the app asks you first)')
        install(plan(opt('--stt') or None, (opt('--voice') or [None])[0]))
