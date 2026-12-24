// '미확인' 검사기(사용자 요청 2026-10-29: 실행할 때 미확인이 너무 많다).
// 새 분석은 ① 미확인마다 바로 붙은 괄호로 이유를 적고(예: 미확인(공개 자료 없음)) ② 한 분석에 MAX_UNCONFIRMED개를 넘지 않는다.
// refresh-analyses 스킬이 분석을 쓴 뒤 `node scripts/unconfirmed.mjs <코드,코드>`로 돌려, 걸린 항목만 다시 찾아본다.
// 예전 분석은 검사하지 않는다 — 지정한 종목의 최신 분석(ais[0])만 본다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SECTIONS = ['overview', 'moat', 'fundamental', 'technical', 'valuation'];
export const MAX_UNCONFIRMED = 3;
const SECTION_NAMES = { overview: '기업개요', moat: '경제적해자', fundamental: '기본적분석', technical: '기술적분석', valuation: '밸류에이션' };

// 분석 하나에서 '미확인'의 위치와 이유를 찾는다. 이유 = '미확인' 바로 뒤에 붙은 괄호의 내용(띄어 쓴 괄호는 출처로 본다)
export function findUnconfirmed(analysis) {
  const out = [];
  for (const section of SECTIONS) {
    const text = analysis?.[section];
    if (typeof text !== 'string') continue;
    for (const bullet of text.split('\n')) {
      for (const m of bullet.matchAll(/미확인(?:\(([^()]*)\))?/g)) {
        const reason = m[1] && m[1].trim() ? m[1].trim() : null;
        out.push({ section, bullet: bullet.trim(), reason });
      }
    }
  }
  return out;
}

// 기본적분석 첫 bullet(최근 실적)의 증감률(사용자 지적 2026-10-30: ① MS '203억 달러(전년 182억)' — 증감률이 안 보임
// ② '매출 증감만 있다' — 이익·EPS엔 증감률이 없음). 매출·이익 항목을 각각 보고, 전년 값만 쓴 항목도 잡는다.
const PCT = /[+\-−]\s?\d+(?:\.\d+)?%/;
const TURN = /(흑자|적자)\s?(전환|축소|확대|지속)/;
const REVENUE = /매출|순매출|총거래액|revenue/i;
const PROFIT = /이익|EPS|손실/;
const PRIOR = /전년\s?(?:동기\s?)?[\d$]/;
export function growthProblems(fundamental) {
  const first = String(fundamental || '').split('\n')[0];
  if (/증감률[^.]*미확인\([^()]+\)/.test(first)) return [];
  // 끝의 출처 괄호(예: (SEC 8-K, 2026-10-22))는 빼고 쉼표·문장 단위로 나눈다 — 단 '(+11.6%)'처럼 증감률이 든 괄호는 남긴다
  const tail = first.match(/\s*\(([^()]*)\)\s*$/);
  const body = tail && !PCT.test(tail[1]) && !TURN.test(tail[1]) ? first.slice(0, tail.index) : first;
  const clauses = body.split(/,\s|\.\s|·/);
  const grown = c => PCT.test(c) || TURN.test(c);
  const rev = clauses.filter(c => REVENUE.test(c));
  const prof = clauses.filter(c => PROFIT.test(c));
  const out = [];
  if (rev.length && !rev.some(grown)) out.push({ kind: 'no-revenue-growth', detail: '매출 증감률 없음' });
  if (prof.length && !prof.some(grown)) out.push({ kind: 'no-profit-growth', detail: '이익(영업이익·순이익·EPS) 증감률 없음' });
  if (clauses.some(c => PRIOR.test(c) && !grown(c))) out.push({ kind: 'prior-without-growth', detail: "전년 값만 쓰고 증감률이 없는 항목 있음" });
  if (!rev.length && !prof.length && !/발표 예정|발표 전/.test(first)) out.push({ kind: 'no-growth', detail: '최근 실적 숫자·증감률 없음' });
  return out;
}
export function hasGrowth(fundamental) {
  return growthProblems(fundamental).length === 0;
}

// 해자 섹션 빈약(사용자 지적 2026-11-24 포티넷·2026-11-27 모건스탠리): 강점 2개 이상 + 그중 숫자 근거 1개 이상 + 리스크 1개
export const MIN_MOAT_STRENGTHS = 2;
const stripSource = b => b.replace(/\s*\([^()]*\)\s*$/, ''); // 끝의 출처 괄호
const evidenceNumber = b => /\d/.test(stripSource(b).replace(/\b[1-4]Q\d{2}\b|20\d{2}년?/g, ''));
export function moatProblems(moat) {
  const bullets = String(moat || '').split('\n').map(b => b.replace(/^•\s*/, '').trim()).filter(Boolean);
  const risks = bullets.filter(b => /^리스크\s*[:：]/.test(b));
  const strengths = bullets.filter(b => !/^리스크\s*[:：]/.test(b));
  const out = [];
  if (strengths.length < MIN_MOAT_STRENGTHS) out.push({ kind: 'few-strengths', detail: `강점 ${strengths.length}개(최소 ${MIN_MOAT_STRENGTHS}개)` });
  if (!strengths.some(evidenceNumber)) out.push({ kind: 'no-number', detail: '강점에 점유율·고객 수·마진 같은 숫자 근거 없음' });
  if (!risks.length) out.push({ kind: 'no-risk', detail: "'리스크:' bullet 없음" });
  return out;
}

// 동종 비교 필수(사용자 결정 2026-12-17 잭헨리): 밸류에이션에 '동종' 경쟁사 숫자가 있는 bullet이 있어야 한다
export function peerProblems(valuation) {
  const bullets = String(valuation || '').split('\n').map(b => stripSource(b.replace(/^•\s*/, '').trim())).filter(Boolean);
  if (!bullets.length) return [];
  const ok = bullets.some(b => /동종/.test(b) && !/동종[^.]*미확인/.test(b) && /\d/.test(b.slice(b.indexOf('동종'))));
  return ok ? [] : [{ kind: 'no-peer', detail: '동종 경쟁사 2~3곳의 PER·PBR 값 없음' }];
}

// 국장 업종 PER 비교(사용자 요청 2026-12-18): 코드가 받은 업종PER(data/technical/sector.json)과 나란히 쓴 bullet이 있어야 한다
export function sectorProblems(valuation) {
  const bullets = String(valuation || '').split('\n').map(b => stripSource(b.replace(/^•\s*/, '').trim())).filter(Boolean);
  const ok = bullets.some(b => /업종\s*PER[^\n]*?\d/.test(b) && !/업종\s*PER[^.]*미확인/.test(b));
  return ok ? [] : [{ kind: 'no-sector', detail: '업종 PER 비교 없음 — data/technical/sector.json 값을 쓴다' }];
}

// 국장 현재 값 통일(사용자 결정 2026-12-18 코스맥스): 첫 bullet의 현재 PER·PBR·업종 PER = sector.json(와이즈리포트) 값
const firstNum = (re, text) => { const m = text.match(re); return m ? m[1] : null; }; // 글자 그대로(표시용), 비교는 숫자로
export function krCurrentProblems(valuation, s) {
  const first = stripSource(String(valuation || '').split('\n')[0].replace(/^•\s*/, '').trim());
  if (!first || !s) return [];
  const out = [];
  const checks = [
    ['PER', s.per, /(?<!업종\s*)(?<!선행\s*)(?<!평균\s*)PER\s*([\d,]+(?:\.\d+)?)\s*배/],
    ['PBR', s.pbr, /(?<!평균\s*)PBR\s*([\d,]+(?:\.\d+)?)\s*배/],
  ];
  for (const [name, want, re] of checks) {
    if (want == null) continue;
    const got = firstNum(re, first);
    if (got == null) out.push({ kind: 'kr-current', detail: `첫 줄에 현재 ${name} 없음` });
    else if (Math.abs(Number(got.replace(/,/g, '')) - want) > 0.005) out.push({ kind: 'kr-current', detail: `첫 줄 현재 ${name} ${got}배 ≠ 와이즈리포트 ${want}배` });
  }
  if (s.sector_per != null && !/업종\s*PER\s*[\d,.]+\s*배/.test(first)) out.push({ kind: 'kr-current', detail: '첫 줄에 업종 PER 없음' });
  return out;
}

// 낯선 약어 풀이(사용자 지적 2026-12-17 "신협이 머야?"): 용어집 단어가 나오면 같은 분석 어딘가에 풀이가 있어야 한다
export const GLOSSARY = { '신협': '신용협동조합' };
export function termProblems(analysis) {
  const text = SECTIONS.concat('summary').map(k => analysis?.[k] || '').join('\n');
  return Object.entries(GLOSSARY).filter(([t, full]) => text.includes(t) && !text.includes(full)).map(([term, full]) => ({ term, full }));
}

const PRIORITY = { 'no-growth': 0, 'no-peer': 1, 'no-sector': 1, 'kr-current': 1, 'thin-moat': 2, 'no-reason': 3, 'too-many': 4, 'term': 5 };

export function checkUnconfirmed(analysis, max = MAX_UNCONFIRMED, { market, sectorPer, sector } = {}) {
  if (sectorPer == null && sector) sectorPer = sector.sector_per;
  const found = findUnconfirmed(analysis);
  const problems = found.filter(f => f.reason === null).map(f => ({ kind: 'no-reason', ...f }));
  if (found.length > max) problems.push({ kind: 'too-many', count: found.length, max });
  if (typeof analysis?.fundamental === 'string' && analysis.fundamental.trim()) {
    const bullet = analysis.fundamental.split('\n')[0].trim();
    for (const g of growthProblems(analysis.fundamental)) problems.push({ kind: 'no-growth', section: 'fundamental', bullet, detail: g.detail });
  }
  if (typeof analysis?.moat === 'string') {
    for (const m of moatProblems(analysis.moat)) problems.push({ kind: 'thin-moat', section: 'moat', detail: m.detail });
  }
  // 국장은 동종 비교 제외(사용자 결정 2026-12-17: 네이버 접속이 자주 막힘)
  if (!['kr', 'kospi', 'kosdaq'].includes(market) && typeof analysis?.valuation === 'string') {
    for (const m of peerProblems(analysis.valuation)) problems.push({ kind: 'no-peer', section: 'valuation', detail: m.detail });
  }
  // 국장: 코드가 업종PER을 받은 종목만 검사(받기 실패한 종목은 다시 찾아도 못 구함)
  if (['kr', 'kospi', 'kosdaq'].includes(market) && sectorPer != null && typeof analysis?.valuation === 'string') {
    for (const m of sectorProblems(analysis.valuation)) problems.push({ kind: 'no-sector', section: 'valuation', detail: m.detail });
  }
  if (['kr', 'kospi', 'kosdaq'].includes(market) && sector && typeof analysis?.valuation === 'string') {
    for (const m of krCurrentProblems(analysis.valuation, sector)) problems.push({ kind: 'kr-current', section: 'valuation', detail: m.detail });
  }
  for (const t of termProblems(analysis)) problems.push({ kind: 'term', ...t });
  // 다시 찾기는 종목당 3항목(SKILL 6단계) — 앞 3개 안에 실적 증감률·동종 비교가 들도록 우선순위 순으로(2026-12-17, 같은 순위는 원래 순서)
  problems.sort((a, b) => (PRIORITY[a.kind] ?? 9) - (PRIORITY[b.kind] ?? 9));
  return { ok: problems.length === 0, found, problems };
}

function main(argv) {
  const codes = (argv[0] || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!codes.length) {
    console.log('사용: node scripts/unconfirmed.mjs <코드,코드> — 지정한 종목의 최신 분석에서 미확인을 검사');
    process.exit(2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const entries = JSON.parse(fs.readFileSync(path.join(root, 'data', 'analyses-backup.json'), 'utf8'));
  const sectorFile = path.join(root, 'data', 'technical', 'sector.json');
  const sector = fs.existsSync(sectorFile) ? JSON.parse(fs.readFileSync(sectorFile, 'utf8')).items || {} : {};
  let failed = false;
  for (const code of codes) {
    const entry = entries.find(e => e.code === code);
    const latest = entry?.ais?.[0];
    if (!latest) { console.log(`${code}: 분석 없음`); failed = true; continue; }
    const r = checkUnconfirmed(latest, MAX_UNCONFIRMED, { market: entry.market, sector: sector[code] });
    console.log(`${code} ${latest.date}: 미확인 ${r.found.length}개(한도 ${MAX_UNCONFIRMED}) — ${r.ok ? '통과' : '다시 찾기'}`);
    for (const p of r.problems) {
      if (p.kind === 'no-reason') console.log(`  - [이유 없음] ${SECTION_NAMES[p.section]}: ${p.bullet}`);
      else if (p.kind === 'thin-moat') console.log(`  - [해자 빈약] ${p.detail} — 강점 2개(점유율·고객 수·전환비용·마진 등 숫자 근거) + 리스크 1개로 다시 쓴다`);
      else if (p.kind === 'no-peer') console.log(`  - [동종 비교] ${p.detail} — StockAnalysis statistics에서 찾아 밸류에이션 둘째 bullet에 넣는다`);
      else if (p.kind === 'no-sector') console.log(`  - [업종 PER] ${p.detail} — 밸류에이션 둘째 bullet에 'PER A배, 업종 PER B배(와이즈리포트, 기준일)'로 넣는다(업종 분류 기준은 미확인)`);
      else if (p.kind === 'kr-current') console.log(`  - [국장 현재 값] ${p.detail} — 첫 줄을 data/technical/sector.json 값으로 'PER A배·PBR B배(BPS C원), 업종 PER D배 (와이즈리포트, as_of)'로 쓴다`);
      else if (p.kind === 'term') console.log(`  - [용어] '${p.term}'를 처음 나올 때 '${p.term}(${p.full})'로 풀어 쓴다`);
      else if (p.kind === 'no-growth') console.log(`  - [증감률] ${p.detail} — 매출·이익 각각 전년 대비 증감률(+X%)을 넣는다: ${p.bullet}`);
      else console.log(`  - [너무 많음] ${p.count}개 > ${p.max}개: 찾을 수 있는 값을 다시 찾고, 끝내 없는 것만 미확인(이유)로 남긴다`);
    }
    if (!r.ok) failed = true;
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
