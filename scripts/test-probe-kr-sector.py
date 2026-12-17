# 국장 업종 PER·PBR 출처 시험(사용자 요청 2026-12-17, TDD): Actions 실행 서버에서 ① 네이버 종목 페이지 '동일업종 PER'
# ② 와이즈리포트(FnGuide) 종목 페이지 업종 PER·PBR ③ 한국거래소(pykrx) 업종지수 PER·PBR이 실제로 받아지는지 본다.
# 여기서는 페이지 글자에서 값을 뽑는 함수만 시험한다(네트워크 없음).
import importlib.util
import sys
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("probe", Path(__file__).with_name("probe-kr-sector.py"))
p = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = p
spec.loader.exec_module(p)


class Probe(unittest.TestCase):
    def test_text_strips_tags_and_spaces(self):
        self.assertEqual(p.text('<th>동일업종 <b>PER</b></th>\n<td><em>13.45</em>배</td>'), '동일업종 PER 13.45배')

    def test_value_after_label(self):
        page = p.text('<tr><th>PER</th><td>10.1</td></tr><tr><th>동일업종 PER</th><td><em>1,013.45</em>배</td></tr>')
        self.assertEqual(p.value_after(page, ['동일업종 PER']), 1013.45)
        self.assertEqual(p.value_after('업종PER 9.8 업종PBR 1.2', ['업종 PER', '업종PER']), 9.8)
        self.assertEqual(p.value_after('업종PER 9.8 업종PBR 1.2', ['업종PBR']), 1.2)

    def test_missing_or_far_value_is_none(self):
        self.assertIsNone(p.value_after('동일업종 PER N/A', ['동일업종 PER']))
        self.assertIsNone(p.value_after('PER 10', ['동일업종 PER']))
        self.assertIsNone(p.value_after('동일업종 PER ' + 'x' * 80 + ' 12.3', ['동일업종 PER']), '라벨에서 멀면 다른 값')

    def test_context_for_report(self):
        self.assertIn('업종PER', p.context('aaa 업종PER 9.8 bbb', '업종PER'))
        self.assertEqual(p.context('없음', '업종PER'), '')

    def test_result_line(self):
        self.assertEqual(p.line('네이버', '005930', {'업종 PER': 13.45}, None), '| 네이버 | 005930 | 업종 PER 13.45 | 성공 |')
        self.assertEqual(p.line('네이버', '005930', {'업종 PER': None}, None), '| 네이버 | 005930 | 업종 PER 없음 | 값 없음 |')
        self.assertEqual(p.line('KRX', '-', {}, 'HTTP 403'), '| KRX | - | - | 실패: HTTP 403 |')

    def test_workflow_is_read_only_and_manual(self):
        wf = (Path(__file__).parent.parent / '.github/workflows/probe-kr-sector.yml').read_text(encoding='utf-8')
        self.assertIn('workflow_dispatch:', wf)
        self.assertNotIn('schedule:', wf, '수동 실행만')
        self.assertIn('contents: read', wf, '커밋 권한 없음')
        self.assertNotIn('git push', wf)
        self.assertIn('github.actor == github.repository_owner', wf)
        self.assertIn('python3 -B scripts/test-probe-kr-sector.py', wf, '함수 시험 먼저')
        self.assertRegex(wf, r'python3 scripts/probe-kr-sector\.py --codes "\$CODES" \| tee -a "\$GITHUB_STEP_SUMMARY"')


if __name__ == "__main__":
    unittest.main()
