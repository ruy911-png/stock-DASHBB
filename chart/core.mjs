export function validateFile(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) ||
      !(file.size > 0 && file.size <= 10 * 1024 ** 2)) {
    throw Error('10MB 이하 PNG, JPEG, WebP 이미지를 선택해 주세요.')
  }
}

export function risk(entry, stop, target) {
  if (![entry, stop, target].every(Number.isFinite) || !(0 < stop && stop < entry && entry < target)) return null
  const ratio = (target - entry) / (entry - stop)
  return Number.isFinite(ratio) ? ratio : null
}

export const labels = {
  summary:'한눈에 요약', support:'지지 구간', resistance:'저항 구간',
  pattern:'감지된 패턴', indicators:'주요 지표', bull:'강세 확인 조건', bear:'약세 확인 조건'
}

export const maxPayloadChars = 65000

function validField(key, text) {
  if (text === null) return key !== 'summary'
  return typeof text === 'string' && text.trim().length > 0 &&
    text.length <= 400 && !/data:image\//i.test(text)
}

const text = value => typeof value === 'string' && validField('summary',value)
const optional = value => value === null || text(value)
const price = value => Number.isFinite(value) && value > 0
const level = value => value === null || (Array.isArray(value) && value.length === 2 &&
  price(value[0]) && text(value[1]))
const schema = {
  stock:optional, asof:optional, price:v=>v===null || price(v),
  currency:v=>[null,'KRW','USD'].includes(v),
  summary:text, focus:optional, detail:optional, support:level, support2:level,
  resistance:level, pattern:optional, reason:optional, bull:optional, bear:optional,
  indicators:v=>v===null || (Array.isArray(v) && v.length<=5 &&
    v.every(row=>Array.isArray(row) && row.length===3 && row.every(text)))
}

export function distance(target,current) {
  if (!price(target) || !price(current)) return ''
  const pct = Math.round((target/current-1)*10000)/100
  if (!Number.isFinite(pct)) return ''
  return (pct>0?'+':pct<0?'−':'')+Math.abs(pct).toFixed(2)+'%'
}

export function report(value) {
  if (value && typeof value==='object' && !Array.isArray(value)) {
    const count=Object.keys(value).length
    if (count===Object.keys(schema).length && Object.entries(schema).every(([k,test])=>test(value[k]))) return value
    const legacy=Object.keys(labels)
    if (count===legacy.length && legacy.every(key=>validField(key,value[key]))) return value
  }
  throw Error('차트나 결과를 확인할 수 없어요. 가격 축과 봉이 선명한 차트로 다시 시도해 주세요.')
}

function validTimestamp(at) {
  return Number.isSafeInteger(at) && at >= 0 && Number.isFinite(new Date(at).getTime())
}

export function historyOf(json) {
  let rows
  try { rows = JSON.parse(json) } catch { return [] }
  if (!Array.isArray(rows)) return []
  const entries = []
  for (const row of rows) {
    if (!validTimestamp(row?.at)) continue
    try {
      const entry={at:row.at, report:report(row.report)}
      if (typeof row.crop==='string' && row.crop.length<=maxPayloadChars &&
          /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(row.crop)) entry.crop=row.crop
      entries.push(entry)
    } catch { continue }
    if (entries.length === 20) break
  }
  return entries
}
