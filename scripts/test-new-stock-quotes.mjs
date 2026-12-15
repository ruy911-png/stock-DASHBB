// 새 종목 시세(사용자 요청 2026-12-15, TDD): '오늘자로 업데이트'로 등록한 새 종목(LSCC)이 시세가 없어 '기타' 탭에 가격 없이 나왔다.
// 오늘자 업데이트 끝에 '등록됐지만 시세가 없는' 종목만 골라 시세를 받는다.
// ① 등록 안 된 코드는 빼서 수집기가 '저장소에 등록된 종목을 선택하세요'로 멈추지 않게 ② 이미 시세가 있으면 빼서 실행 시간을 늘리지 않게
// ③ 실패해도 분석 커밋은 유지(continue-on-error) ④ 수동 시세 갱신과 동시에 quotes.json을 고쳐 푸시가 충돌하면 최신 main에서 다시 받는다
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { missingQuotes } from './missing-quotes.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const registry = [{ code: 'AMD', market: 'us' }, { code: 'LSCC', market: 'us' }, { code: '005930', market: 'kr' }];
const quotes = { items: { AMD: { close: 1 } } };
assert.deepEqual(missingQuotes(registry, quotes, 'AMD,LSCC,005930'), ['LSCC', '005930'], '시세 없는 등록 종목만');
assert.deepEqual(missingQuotes(registry, quotes, 'LSCC,NEWX'), ['LSCC'], '등록 안 된 코드는 뺀다');
assert.deepEqual(missingQuotes(registry, quotes, ' LSCC , LSCC '), ['LSCC'], '공백·중복 정리');
assert.deepEqual(missingQuotes(registry, { items: {} }, ''), [], '빈 입력');
assert.deepEqual(missingQuotes(registry, quotes, 'AMD'), [], '이미 있으면 없음');

// CLI: 쉼표로 이어 출력(실제 데이터 파일, 종료 코드 0)
const out = execFileSync('node', [path.join(root, 'scripts/missing-quotes.mjs'), 'NOSUCH'], { encoding: 'utf8' });
assert.equal(out.trim(), '', '등록 안 된 코드만 주면 빈 출력');

// 워크플로
const wf = fs.readFileSync(path.join(root, '.github/workflows/refresh-analyses.yml'), 'utf8');
const at = wf.indexOf('- name: 새 종목 시세 받기');
assert.ok(at > 0, 'refresh-analyses.yml에 새 종목 시세 단계 필요');
assert.ok(at > wf.indexOf('- name: 커밋 (검증 통과 시'), '분석 커밋 뒤에 둔다(등록돼야 받을 수 있음)');
const step = wf.slice(at, wf.indexOf('\n      - name:', at + 1));
assert.match(step, /continue-on-error: true/, '실패해도 분석 커밋 유지');
assert.match(step, /node scripts\/missing-quotes\.mjs "\$\{\{ matrix\.chunk \}\}"/, '시세 없는 종목만 고른다');
assert.match(step, /python3 scripts\/collect-quotes\.py --mode selected --codes "\$CODES"/, '수집기로 받는다');
assert.match(step, /git add data\/quotes\.json/, 'quotes.json만 커밋');
assert.match(step, /git reset --hard "origin\/\$\{GITHUB_REF_NAME\}"/, '푸시 충돌 시 최신 main에서 다시 받는다');

console.log('새 종목 시세 테스트 통과');
