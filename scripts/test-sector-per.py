# 국장 업종 PER(사용자 요청 2026-12-18, TDD): 시험 워크플로(probe-kr-sector, 12/17)에서 와이즈리포트 종목 페이지의
# 'PER 26.51 업종PER 21.10'이 실행 서버에서 3종목 모두 받아졌다(네이버·KRX는 실패, 업종 PBR은 없음).
# 통일(사용자 결정 2026-12-18 코스맥스: PER이 StockAnalysis 18.1배·와이즈리포트 32.51배로 한 분석에 둘): 현재 PER·PBR·BPS도 와이즈리포트 값.
# 오늘자 업데이트 때 코드가 국장 종목의 PER·업종PER을 받아 data/technical/sector.json에 저장한다(숫자는 코드만).
import importlib.util
import sys
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("sector", Path(__file__).with_name("sector-per.py"))
s = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = s
spec.loader.exec_module(s)

# 12/17 시험 로그의 실제 글자(태그 제거 뒤)
SAMSUNG = '삼성전자 005930 홈페이지 대표전화 주소 EPS 6,564 BPS 63,997 PER 26.51 업종PER 21.10 PBR 2.72 현금배당수익률 0.96% 전일종가 174,000'
NAVER = 'NAVER 035420 홈페이지 대표전화 주소 EPS 12,376 BPS 184,396 PER 11.93 업종PER 23.56 PBR 0.80 현금배당수익률 1.78%'


class SectorPer(unittest.TestCase):
    def test_parse_per_and_sector_per(self):
        self.assertEqual(s.parse(SAMSUNG), {'per': 26.51, 'sector_per': 21.10, 'pbr': 2.72, 'bps': 63997.0})
        self.assertEqual(s.parse(NAVER), {'per': 11.93, 'sector_per': 23.56, 'pbr': 0.80, 'bps': 184396.0})

    def test_per_is_not_taken_from_sector_label(self):
        self.assertEqual(s.parse('EPS -1,200 PER N/A 업종PER 18.2 PBR 1.1'), {'per': None, 'sector_per': 18.2, 'pbr': 1.1, 'bps': None})

    def test_missing_page_values(self):
        self.assertEqual(s.parse('접속 오류'), {'per': None, 'sector_per': None, 'pbr': None, 'bps': None})

    def test_only_korean_codes(self):
        self.assertEqual(s.korean_codes(['005930', 'JKHY', '240810', 'N001']), ['005930', '240810'])

    def test_merge_keeps_other_codes_and_old_value_on_failure(self):
        old = {'items': {'035420': {'per': 11.0, 'sector_per': 20.0, 'as_of': '2026-12-10'},
                         '005930': {'per': 25.0, 'sector_per': 21.0, 'as_of': '2026-12-10'}}}
        fetched = {'005930': {'per': 26.51, 'sector_per': 21.10, 'pbr': 2.72, 'bps': 63997.0}, '035420': None}
        out = s.merge(old, fetched, '2026-12-18')
        self.assertEqual(out['items']['005930'], {'per': 26.51, 'sector_per': 21.10, 'pbr': 2.72, 'bps': 63997.0, 'as_of': '2026-12-18', 'source': '와이즈리포트'})
        self.assertEqual(out['items']['035420']['as_of'], '2026-12-10', '실패하면 이전 값 유지')
        self.assertEqual(out['source_note'], '업종PER은 와이즈리포트(FnGuide) 종목 페이지 값. 업종 분류 기준은 미확인')

    def test_value_without_sector_per_is_not_saved(self):
        out = s.merge({'items': {}}, {'005930': {'per': 26.51, 'sector_per': None}}, '2026-12-18')
        self.assertNotIn('005930', out['items'])


if __name__ == "__main__":
    unittest.main()
