import {distance,labels} from './core.mjs'

function el(tag,cls='',text='') {
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  return node
}

function money(n,currency) {
  const value=n.toLocaleString('ko-KR',{maximumFractionDigits:8,minimumFractionDigits:currency==='USD'?2:0})
  return currency==='USD'?'$'+value:currency==='KRW'?value+'원':value
}

export function renderResult(parent,data) {
  function panel(title) {
    const box=el('article')
    box.append(el('h2','',title))
    parent.append(box)
    return box
  }
  const summary=panel('한눈에 요약')
  summary.className='lead'
  summary.append(el('strong','',data.summary))
  if (data.focus) summary.append(el('strong','focus',data.focus))
  if (data.detail) summary.append(el('p','',data.detail))

  const levels=panel('주요 가격 구간')
  const strategy={}
  for (const [key,label] of [['resistance','저항 후보'],['support',data.support2?'1차 지지 후보':'지지 후보'],['support2','2차 지지 후보']]) {
    const item=data[key]
    if (!item) continue
    const row=el('div','reading')
    if (Array.isArray(item)) {
      const [value,reason]=item
      const amount=money(value,data.currency)
      const diff=distance(value,data.price)
      const line=el('div','price')
      line.append(el('span','tag',label),el('strong','',amount))
      if (diff) line.append(el('small','', '현재가 대비 '+diff))
      row.append(line,el('p','',reason))
      strategy[key]=amount+' · '+reason
    } else {
      row.append(el('strong','',label),el('p','',item))
      strategy[key]=item
    }
    levels.append(row)
  }
  if (levels.childElementCount===1) levels.append(el('p','','확인 가능한 가격 구간이 없어요.'))
  const pattern=panel('감지된 패턴')
  pattern.append(el('strong','',data.pattern||'뚜렷한 패턴을 확인하기 어려워요.'))
  if (data.reason) pattern.append(el('p','',data.reason))
  const indicators=panel('주요 지표')
  if (Array.isArray(data.indicators) && data.indicators.length) {
    for (const [name,value,note] of data.indicators) {
      const row=el('div','reading')
      const line=el('div','metric')
      line.append(el('strong','',name),el('strong','',value))
      row.append(line,el('p','',note))
      indicators.append(row)
    }
  } else indicators.append(el('p','',typeof data.indicators==='string'?data.indicators:'판독 가능한 지표가 없어요.'))
  const signals=el('div','signals')
  for (const key of ['bear','bull']) {
    const cell=el('div',key)
    cell.append(el('strong','',key==='bear'?'약세 신호':'강세 신호'),el('p','',data[key]||'미확인'))
    signals.append(cell)
  }
  panel('추가 확인 신호').append(signals)
  return ['support','support2','resistance','bull','bear'].filter(k=>k!=='support2'||strategy[k])
    .map(k=>[labels[k]||'2차 지지 구간',strategy[k]||data[k]])
}
