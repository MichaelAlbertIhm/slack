import subprocess
import sys
from pathlib import Path


def test_typescript_controller_through_actual_http_and_sqlite(tmp_path):
    script = Path(__file__).parents[3] / 'dorka-web/tests/real-domain-contract.mjs'
    result = subprocess.run(['node', '--experimental-strip-types', str(script), sys.executable,
                             str(tmp_path)], capture_output=True, text=True, encoding='utf-8', timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr
    assert 'REAL_DOMAIN_CONTROLLER_OK' in result.stdout
