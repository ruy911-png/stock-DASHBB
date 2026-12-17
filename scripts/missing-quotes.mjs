// 오늘자 업데이트 대상 중 '종목분석에 등록됐지만 data/quotes.json에 시세가 없는' 코드만 쉼표로 출력한다(2026-12-15).
// 사용: node scripts/missing-quotes.mjs "LSCC,AMD"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function missingQuotes(registry, quotes, codes) {
  const known = new Set(registry.map(a => a.code));
  const have = quotes?.items || {};
  const want = [...new Set(String(codes).split(',').map(s => s.trim()).filter(Boolean))];
  return want.filter(c => known.has(c) && !have[c]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const registry = JSON.parse(fs.readFileSync(path.join(data, 'analyses-backup.json'), 'utf8'));
  const file = path.join(data, 'quotes.json');
  const quotes = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { items: {} };
  console.log(missingQuotes(registry, quotes, process.argv[2] || '').join(','));
}
