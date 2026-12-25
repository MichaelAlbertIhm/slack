"""Assemble the private Windows Python the packaged app runs its host with.

Works on any system: nothing here is executed for Windows, only downloaded, checked against
windows-python.lock.json and unpacked. Needs `pip install zstandard`. Run it with Python 3.12
so that the modules can be compiled beforehand, which makes the first start much quicker.

    python3.12 scripts/windows_python.py --output /tmp/windows-python
"""
import argparse
import compileall
import hashlib
import io
import json
from pathlib import Path
import py_compile
import re
import shutil
import sys
import tarfile
import urllib.request
import zipfile

LOCK = Path(__file__).with_name('windows-python.lock.json')
# Parts of the standard library a program without a console or Tk never loads.
UNUSED = {'test', 'idlelib', 'tkinter', 'turtledemo', 'turtle.py', 'lib2to3', 'ensurepip', 'pydoc_data',
          'msilib', 'curses', 'venv', '__pycache__', 'site-packages'}
UNUSED_MODULES = re.compile(r'_test|xxlimited|_tkinter|_msi|.*\.ico$')
# These paths and nothing else: no PYTHONPATH, no registry, no packages of another Python.
PATHS = 'Lib\nDLLs\nLib\\site-packages\n..\\host\n'


def fetch(item, cache):
    file = cache / item['url'].rsplit('/', 1)[1]
    if not file.exists():
        with urllib.request.urlopen(item['url'], timeout=120) as reply:
            data = reply.read()
    else:
        data = file.read_bytes()
    if hashlib.sha256(data).hexdigest() != item['sha256']:
        raise ValueError(f'{file.name} is not the file in the lock')
    file.write_bytes(data)
    return file


def unpack_conda(file, target):
    import zstandard
    with zipfile.ZipFile(file) as outer:
        for name in outer.namelist():
            if name.endswith('.tar.zst'):
                stream = zstandard.ZstdDecompressor().stream_reader(io.BytesIO(outer.read(name)))
                with tarfile.open(fileobj=stream, mode='r|') as inner:
                    inner.extractall(target, filter='data')


def assemble(output, cache):
    cache.mkdir(parents=True, exist_ok=True)
    if output.exists():
        shutil.rmtree(output)
    site = output / 'Lib/site-packages'
    site.mkdir(parents=True)
    notices = output / 'licenses'
    notices.mkdir()
    work = cache / 'unpacked'
    lock = json.loads(LOCK.read_text(encoding='utf-8'))
    for item in lock:
        file = fetch(item, cache)
        if file.suffix == '.whl':
            # Every wheel here is plain packages; their own licences stay in *.dist-info.
            with zipfile.ZipFile(file) as wheel:
                wheel.extractall(site)
            continue
        shutil.rmtree(work, ignore_errors=True)
        work.mkdir()
        unpack_conda(file, work)
        name = file.name.rsplit('-', 2)[0]
        if (work / 'info/licenses').is_dir():  # SQLite is in the public domain and has none.
            shutil.copytree(work / 'info/licenses', notices / name)
        if name == 'python':
            for part in ('python.exe', 'python3.dll', 'python312.dll'):
                shutil.copy2(work / part, output / part)
            (output / 'DLLs').mkdir()
            for part in (work / 'DLLs').iterdir():
                if not UNUSED_MODULES.match(part.name):
                    shutil.copy2(part, output / 'DLLs' / part.name)
            for part in (work / 'Lib').iterdir():
                if part.name in UNUSED:
                    continue
                if part.is_dir():
                    shutil.copytree(part, output / 'Lib' / part.name,
                                    ignore=shutil.ignore_patterns('__pycache__'))
                else:
                    shutil.copy2(part, output / 'Lib' / part.name)
        else:
            for part in (work / 'Library/bin').glob('*.dll'):
                if name != 'vc14_runtime' or part.name.startswith('vcruntime140'):
                    shutil.copy2(part, output / part.name)
    shutil.rmtree(work, ignore_errors=True)
    (output / 'python312._pth').write_text(PATHS, encoding='ascii')
    shutil.copy2(LOCK, output / 'sources.json')
    if sys.version_info[:2] == (3, 12):
        # Unchecked, because unpacking the package changes the times the usual check compares.
        if not compileall.compile_dir(output / 'Lib', quiet=2, stripdir=str(output), workers=0,
                                      invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH):
            print('Some modules were left uncompiled')
    else:
        print('Not Python 3.12: modules are not compiled beforehand')
    size = sum(p.stat().st_size for p in output.rglob('*') if p.is_file())
    print(f'Python for Windows at {output}: {size / 1e6:.0f} MB')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--cache', type=Path, default=Path.home() / '.cache/dorka-windows-python')
    options = parser.parse_args()
    assemble(options.output.resolve(), options.cache.resolve())
