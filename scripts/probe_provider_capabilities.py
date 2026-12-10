"""Read-only provider/version hints and optional official-document change detection.

Never logs in, sends messages, resumes sessions, changes settings or starts a server.
Help advertisement and documentation changes are evidence for review, not proof of integration.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
from urllib.request import Request, urlopen
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]


def executable(name):
    if name == 'orca':
        installed = Path(os.environ.get('LOCALAPPDATA', '')) / 'Programs/orca/resources/bin/orca.exe'
        if installed.is_file():
            return str(installed)
    return shutil.which(name)


def read_command(name, args):
    binary = executable(name)
    if not binary:
        return {'available': False}, ''
    try:
        proc = subprocess.run([binary, *args], capture_output=True, text=True,
                              encoding='utf-8', errors='replace', timeout=15,
                              shell=False, creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        text = proc.stdout + proc.stderr
        return {'available': True, 'exit_code': proc.returncode}, text
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {'available': True, 'error': type(exc).__name__}, ''


def snapshot(fetch_docs):
    result = {'schema_version': 1, 'observed_at': datetime.now(timezone.utc).isoformat(),
              'providers': {}, 'documents': {}, 'note': 'Read-only hints; no live roundtrip or scheduled monitoring.'}
    for name, commands in {
        'codex': [('app_server', ['app-server', '--help'], ['--listen', '--stdio', '--startup-oauth']),
                  ('queue', ['queue', '--help'], ['--thread', '--resume', '--remote'])],
        'claude': [('cli', ['--help'], ['--input-format', '--output-format', '--resume', '--remote-control', '--channels'])]
    }.items():
        status, text = read_command(name, ['--version'])
        provider = {'version_probe': status, 'version': text.strip()[:120], 'advertisements': {}}
        for key, args, flags in commands:
            state, help_text = read_command(name, args)
            provider['advertisements'][key] = {'probe': state, 'flags': {f: f in help_text for f in flags}}
        result['providers'][name] = provider
    status, text = read_command('orca', ['status', '--environment', 'local', '--json'])
    try:
        envelope = json.loads(text)
        status.update({'runtime_ready': envelope.get('ok') is True,
                       'version': envelope.get('result', {}).get('runtime', {}).get('appVersion'),
                       'error_code': envelope.get('error', {}).get('code')})
    except ValueError:
        status['parse_error'] = True
    result['providers']['orca'] = status
    if fetch_docs:
        catalog = json.loads((ROOT/'docs/provider-capabilities.json').read_text(encoding='utf-8'))
        for url in catalog['watch_sources']:
            try:
                with urlopen(Request(url, headers={'User-Agent': 'Cowork-Capability-Review/0.1'}), timeout=15) as response:
                    content = response.read(2 * 1024 * 1024 + 1)
                    if len(content) > 2 * 1024 * 1024:
                        raise ValueError('Document exceeds snapshot bound')
                    result['documents'][url] = {'status': response.status, 'sha256': hashlib.sha256(content).hexdigest(),
                                                 'bytes': len(content), 'resolved_url': response.url}
            except Exception as exc:
                result['documents'][url] = {'error': type(exc).__name__,
                                           **({'status': exc.code} if isinstance(exc, HTTPError) else {})}
    return result


def changes(before, after, prefix=''):
    differences = []
    for key in sorted(set(before) | set(after)):
        if key == 'observed_at':
            continue
        path = f'{prefix}.{key}' if prefix else key
        old, new = before.get(key), after.get(key)
        if isinstance(old, dict) and isinstance(new, dict):
            differences.extend(changes(old, new, path))
        elif old != new:
            differences.append(path)
    return differences


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--compare', type=Path)
    parser.add_argument('--fetch-docs', action='store_true')
    args = parser.parse_args()
    result = snapshot(args.fetch_docs)
    if args.compare:
        old = json.loads(args.compare.read_text(encoding='utf-8'))
        old.pop('review_required', None)
        old.pop('unavailable_sources', None)
        result['review_required'] = changes(old, result)
    unavailable = [url for url, record in result['documents'].items() if 'error' in record]
    result['unavailable_sources'] = unavailable
    if unavailable:
        result.setdefault('review_required', []).extend('source_unavailable:' + url for url in unavailable)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'output': str(args.output), 'providers': result['providers'],
                      'documents_checked': len(result['documents']),
                      'unavailable_sources': unavailable,
                      'review_required': result.get('review_required', [])}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
