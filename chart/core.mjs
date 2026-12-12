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

export function report(value) {
  const fields = Object.keys(labels)
  if (!value || Object.keys(value).length !== fields.length ||
      !fields.every(key => validField(key, value[key]))) {
    throw Error('차트나 결과를 확인할 수 없어요. 가격 축과 봉이 선명한 차트로 다시 시도해 주세요.')
  }
  return value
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
      entries.push({at:row.at, report:report(row.report)})
    } catch { continue }
    if (entries.length === 20) break
  }
  return entries
}
