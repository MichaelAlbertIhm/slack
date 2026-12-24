"""Create a fresh combined web/native release; never include user databases or credentials."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]

def build(exe,output):
    output=Path(output).resolve()
    if output.exists() and any(output.iterdir()):
        raise ValueError('Choose a new release directory; existing releases are immutable.')
    web=ROOT/'apps/dorka-web/dist'
    for name in ('index.html','dorka.js','dorka-3d.js','dorka-web-design.css'):
        if not (web/name).is_file():
            raise ValueError('Build the web app and run build-review.py before packaging.')
    subprocess.run([sys.executable,str(ROOT/'scripts/package_cowork.py'),'--exe',str(exe),'--output',str(output)],check=True)
    shutil.copytree(web,output/'web')
    deploy=ROOT/'scripts/dorka-release'
    for file in deploy.iterdir():
        if file.is_file():shutil.copy2(file,output/file.name)
    service=Path.home()/'.codex/skills/local-tailnet-serve/scripts'
    (output/'service').mkdir()
    for name in ('manage_service.ps1','service_runtime.py','verify_service.py','inspect_tailnet.py'):
        shutil.copy2(service/name,output/'service'/name)
    (output/'service/SOURCE.txt').write_text('Copied from the installed local-tailnet-serve skill.\nSource: '+str(service)+'\nHashes are recorded in the release manifest.\n',encoding='utf-8')
    shutil.copy2(ROOT/'docs/DORKA-MVP.md',output/'MVP.md')
    manifest={str(p.relative_to(output)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest()
              for p in output.rglob('*') if p.is_file() and p.name not in ('manifest.json','release.json')}
    digest=hashlib.sha256(json.dumps(manifest,sort_keys=True).encode()).hexdigest()
    revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    dirty=bool(subprocess.check_output(['git','status','--porcelain','--untracked-files=no'],cwd=ROOT,text=True).strip())
    (output/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    (output/'release.json').write_text(json.dumps({'name':'dorka','release':'mvp-'+digest[:12],
        'content_sha256':digest,'sourceRoot':str(ROOT),'source_commit':revision,'source_dirty':dirty,
        'web':'web','native':'cowork-desktop.exe'},indent=2),encoding='utf-8')
    print(json.dumps({'package':str(output),'release':'mvp-'+digest[:12],'files':len(manifest)}))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--exe',type=Path,required=True);parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();build(args.exe,args.output)
