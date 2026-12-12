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

export function report(value) {
  const fields = Object.keys(labels)
  if (!value || Object.keys(value).length !== fields.length ||
      fields.some(k => !(k !== 'summary' && value[k] === null) &&
        !(typeof value[k] === 'string' && value[k].trim() && value[k].length <= 400 && !/data:image\//i.test(value[k])))) {
    throw Error('차트나 결과를 확인할 수 없어요. 가격 축과 봉이 선명한 차트로 다시 시도해 주세요.')
  }
  return value
}

export function historyOf(json) {
  try {
    return JSON.parse(json).flatMap(row => {
      try {
        return Number.isSafeInteger(row.at) && row.at >= 0 && row.at <= 8640000000000000 ? [{at:row.at, report:report(row.report)}] : []
      } catch { return [] }
    }).slice(0,20)
  } catch { return [] }
}
