"""Package observed browser screenshots without modifying their pixels."""
from pathlib import Path
from base64 import b64encode

repo = Path(__file__).resolve().parents[2]
source = repo / 'evidence/style-comparison/browser'
output = repo / 'output/dorka-ui-comparison'
output.mkdir(parents=True, exist_ok=True)
def shot(name, title):
    data = b64encode((source / name).read_bytes()).decode()
    return f'<figure><figcaption>{title}</figcaption><img alt="{title}" src="data:image/png;base64,{data}"></figure>'

html = '''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dorka UI 비교</title><style>
*{box-sizing:border-box}body{margin:0;background:#f8f9fa;color:#212529;font:15px/1.6 "Segoe UI","Malgun Gothic",sans-serif}main{max-width:1800px;margin:auto;padding:32px}h1{font-size:26px;margin:0}p{max-width:800px;color:#495057}.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:28px 0}figure{margin:0;min-width:0}figcaption{font-weight:600;margin-bottom:10px}img{display:block;width:100%;height:auto;border:1px solid #dee2e6;border-radius:8px}.mobile img{width:390px;max-width:100%}a{color:#1971c2}a.open{display:inline-block;background:#228be6;color:white;padding:8px 16px;border-radius:6px;text-decoration:none}details{margin-top:24px}summary{cursor:pointer}@media(max-width:900px){main{padding:20px}.pair{grid-template-columns:1fr}}
</style><main><h1>Dorka · T3 / Mantine</h1>
<p>같은 대화, 같은 기능을 두 스타일로 비교합니다. T3 방향은 대화 밀도와 조용한 화면에, Mantine 방향은 큰 본문과 명확한 선택 상태에 무게를 뒀습니다.</p>
<a class="open" href="index.html">직접 조작해서 비교하기</a>
<p>디자인 데모입니다. 실제 계정 연결·파일 가져오기·LLM 실행은 하지 않습니다. 초안은 이 브라우저에만 저장합니다.</p>
<div class="pair">'''
html += shot('t3-wide.png','T3 방향 · 1360 × 900') + shot('mantine-wide.png','Mantine 방향 · 1360 × 900') + '</div>'
html += '<p>후속 방향: 사용자가 선호한 Mantine을 기반으로 우주선 도트 컨셉과 유리 효과를 적용했습니다. 직접 조작 화면은 이제 함선 테마로 열리며 밝은 비교안은 설정에 남아 있습니다.</p>'
html += '<details><summary>1024px 화면 비교</summary><div class="pair">' + shot('t3-1024.png','T3 · 1024 × 768') + shot('mantine-1024.png','Mantine · 1024 × 768') + '</div></details>'
html += '<details><summary>390px 화면 비교</summary><div class="pair mobile">' + shot('t3-mobile.png','T3 · 390 × 844') + shot('mantine-mobile.png','Mantine · 390 × 844') + '</div></details>'
html += '<p>확인: 초안 보존, 여러 줄 입력, 가져온 기록에서 요청 작성, 초안 충돌 보존, 개입 확인, 6개 화면의 가로 넘침과 입력창 노출. 미확인: 실제 로그인·실행의 웹 통합, 한국어 IME 실사용, 보조기기 접근성.</p></main></html>'
(output / 'compare.html').write_text(html,encoding='utf-8')
print(output / 'compare.html')
