// 오늘자 업데이트 실행 여유(사용자 요청 2026-10-30, TDD): 8종목 묶음이 대화 57/60턴을 써 '다시 찾기'를 건너뛰고,
// 거부되는 명령(python·awk 등 11번)에 턴을 낭비했다.
// ① 묶음 기본 4종목 ② 대화 한도 100턴 ③ 분석 항목을 꺼내 보는 허용 스크립트(show-analysis.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { showAnalysis } from './show-analysis.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wf = fs.readFileSync(path.join(root, '.github/workflows/refresh-analyses.yml'), 'utf8');
const skill = fs.readFileSync(path.join(root, '.claude/skills/refresh-analyses/SKILL.md'), 'utf8');
const plan = fs.readFileSync(path.join(root, 'scripts/plan-refresh.mjs'), 'utf8');

// ① 묶음 크기 기본 4 (워크플로 입력 기본값과 plan-refresh 기본값 둘 다)
assert.match(wf, /chunk_size:\n(?:.*\n){0,2}?\s+default: "4"/, 'refresh-analyses.yml chunk_size 기본값 "4" 필요');
assert.match(plan, /arg\('--chunk-size', '4'\)\) \|\| 4/, 'plan-refresh.mjs 기본 묶음 4 필요');

// ② 대화 한도 100
assert.match(wf, /--max-turns 100\b/, '--max-turns 100 필요');

// ③ show-analysis: 코드의 기본 정보 + 최신 분석(또는 n개)을 보여 준다. 없는 코드는 '없음'
const entries = [
  { code: 'MS', name: '모건스탠리 (MS)', market: 'us', tags: ['IB'], ais: [
    { ai: 'claude', date: '10.30', summary: '요약', overview: '• 개요', moat: '• 해자', fundamental: '• 매출 203억(+11.6%)', technical: '• 종가', valuation: '• PBR' },
    { ai: 'claude', date: '10.20', overview: '• 옛 개요', moat: '', fundamental: '', technical: '', valuation: '' },
  ] },
];
const one = showAnalysis(entries, 'MS');
assert.match(one, /MS 모건스탠리 \(MS\) us/);
assert.match(one, /\[10\.30\]/);
assert.match(one, /fundamental: • 매출 203억\(\+11\.6%\)/);
assert.doesNotMatch(one, /\[10\.20\]/); // 기본은 최신 1개의 본문만(머리줄의 날짜 목록은 전부)
assert.match(showAnalysis(entries, 'MS', 2), /\[10\.20\]/);
assert.match(showAnalysis(entries, 'X'), /X: 목록에 없음/);
// CLI로 실제 데이터 파일을 읽는다(종료 코드 0)
execFileSync('node', [path.join(root, 'scripts/show-analysis.mjs'), 'BE'], { stdio: 'pipe' });
// 워크플로·스킬에서 허용
assert.ok(wf.includes('Bash(node scripts/show-analysis.mjs *)'), 'allowedTools에 show-analysis 필요');
assert.ok(skill.includes('Bash(node scripts/show-analysis.mjs *)'), '스킬 allowed-tools에 show-analysis 필요');
assert.ok(skill.includes('node scripts/show-analysis.mjs <코드>'), '스킬 본문에 사용법 필요');

// ④ 기본적분석·해자 신호 달 점수(사용자 결정 2026-10-30): 오늘자 업데이트와 토요일 갱신 둘 다 fin-score.py를 돌려 fin.json을 커밋
const prof = fs.readFileSync(path.join(root, '.github/workflows/stock-profiles.yml'), 'utf8');
for (const [name, text] of [['refresh-analyses.yml', wf], ['stock-profiles.yml', prof]]) {
  assert.ok(text.includes('python3 scripts/fin-score.py --selftest'), `${name}: fin-score selftest 필요`);
  assert.match(text, /python3 scripts\/fin-score\.py --tickers /, `${name}: fin-score 실행 필요`);
  assert.match(text, /git add [^\n]*data\/technical\/fin\.json/, `${name}: fin.json 커밋 필요`);
}

// ⑤ 잭헨리 지적(사용자 결정 2026-12-17): 동종 비교 필수, 밸류에이션 3줄 배분, 낯선 용어 풀이
const claudeMd = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
const val = fs.readFileSync(path.join(root, '.claude/agents/valuation-analyst.md'), 'utf8');
for (const [name, text] of [['CLAUDE.md', claudeMd], ['SKILL.md', skill], ['valuation-analyst.md', val]]) {
  assert.match(text, /자체 과거평균\s*(과|와|and)\s*동종/i, `${name}: 자체 과거와 동종 둘 다`);
  assert.match(text, /① 현재 PER·PBR\(BPS\)\s*\+\s*자체 과거 ② 동종 2~3곳 ③ 목표주가/, `${name}: 밸류에이션 3줄 배분`);
}
assert.ok(!/자체 과거평균 또는 동종/.test(claudeMd), "CLAUDE.md: '또는' 문구 제거");
for (const [name, text] of [['CLAUDE.md', claudeMd], ['SKILL.md', skill], ['valuation-analyst.md', val]]) {
  assert.match(text, /국장(은|:)[^\n]*동종[^\n]*(제외|빼)/, `${name}: 국장은 동종 비교 제외`);
}
for (const [name, text] of [['CLAUDE.md', claudeMd], ['SKILL.md', skill]]) {
  assert.match(text, /신협\(신용협동조합\)/, `${name}: 낯선 용어 풀이 규칙`);
  assert.match(text, /\[동종 비교\]/, `${name}: 검사기 표시 안내`);
}

// ⑥ 국장 업종 PER(사용자 요청 2026-12-18): 코드가 와이즈리포트 업종PER을 받아 sector.json에 두고, 분석은 그 값을 쓴다
assert.match(wf, /python3 scripts\/sector-per\.py --tickers "\$\{\{ matrix\.chunk \}\}" \|\| echo "::warning::/, 'refresh-analyses: 업종 PER 수집(실패해도 진행)');
assert.equal((wf.match(/git add [^\n]*data\/technical\/sector\.json/g) || []).length, 2, '두 커밋 단계 모두 sector.json');
assert.ok(fs.existsSync(path.join(root, 'data/technical/sector.json')), 'sector.json 초기 파일(git add가 실패하지 않게)');
for (const [name, text] of [['CLAUDE.md', claudeMd], ['SKILL.md', skill], ['valuation-analyst.md', val]]) {
  assert.match(text, /data\/technical\/sector\.json/, `${name}: 국장 업종 PER 출처`);
  assert.match(text, /업종 PER/, `${name}: 업종 PER 비교`);
}
assert.match(skill, /\[업종 PER\]/, 'SKILL: 검사기 표시 안내');

// ⑦ 국장 현재 값 와이즈리포트로 통일(사용자 결정 2026-12-18 코스맥스 PER 18.1배 vs 32.51배)
for (const [name, text] of [['CLAUDE.md', claudeMd], ['SKILL.md', skill], ['valuation-analyst.md', val]]) {
  assert.ok(text.includes("PER A배·PBR B배(BPS C원), 업종 PER D배"), `${name}: 국장 첫 줄 형식`);
}
assert.match(skill, /\[국장 현재 값\]/, 'SKILL: 검사기 표시 안내');

console.log('오늘자 업데이트 실행 여유 테스트 통과');
