import {cropPicker} from './crop.mjs'
import {renderResult} from './result.mjs'
import {risk, report, historyOf, validateFile} from './core.mjs'

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
if (window.parent !== window) document.body.classList.add('embedded')
const buttons = all('nav button')
const historyKey = 'stockking.chart.v1'
let activeRow
let records = []
try { records = historyOf(localStorage.getItem(historyKey)) } catch {}
let selected, busy = false
const picker = cropPicker($)

function tab(index) {
  buttons.forEach((b,i)=> b.setAttribute('aria-pressed', String(i===index)))
  all('section').forEach((s,i)=> s.hidden = i!==index)
  window.scrollTo(0,0)
}
buttons.forEach((b,i)=> b.onclick = ()=>tab(i))
$('#candles').innerHTML = [84,75,79,57,39,55,49,68,57,45,28,35,23,13].map((y,i,ys)=>{
  const color = y > ys[i-1] ? '#2685dd' : '#ef586a'
  return '<path transform="translate('+ (16+22*i)+' '+y+')" stroke="'+color+'" d="M0 -13V14 M-4 -6H4V7H-4Z" fill="'+color+'"/>'
}).join('')

function card(parent, title, text) {
  const article = document.createElement('article')
  const heading = document.createElement('b')
  heading.textContent = title
  article.append(heading,text ?? '미확인')
  $(parent).append(article)
}

const prices = all('input[type=number]')
function calculate() {
  const ratio = risk(...prices.map(input=>input.valueAsNumber))
  $('output').textContent = ratio === null ? '손절가 < 진입가 < 목표가 순으로 양수를 입력하세요.' : '위험 대비 기대이익  1 : '+ratio.toFixed(2)
}
prices.forEach(input=>input.oninput=calculate)
calculate()

const chartButton = $('#resultChart')
const chartImage = $('#resultChart img')
const viewer = $('#viewer')
chartButton.onclick = ()=>{
  $('#viewer img').src = chartImage.src
  viewer.showModal()
  $('#viewer div').scrollTo(0,0)
}
viewer.onclose = ()=>$('#viewer img').removeAttribute('src')

const reportSection = chartButton.closest('section')
$('#share').onclick = async ()=>{
  const text=[$('#stockTitle').textContent,activeRow?.report.asof,$('#result').innerText].filter(Boolean).join('\n')
  try {
    if (navigator.share) await navigator.share({text})
    else {
      await navigator.clipboard.writeText(text)
      $('#status').textContent='분석 글을 복사했어요.'
    }
  } catch (e) {
    if (e.name!=='AbortError') $('#status').textContent='이 브라우저에서 공유할 수 없어요.'
  }
}
function reset(clearPrices = true) {
  activeRow=undefined
  reportSection.classList.remove('showing')
  $('#reportBar').hidden=true
  chartButton.hidden = $('#missingChart').hidden = true
  chartImage.removeAttribute('src')
  if (selected) URL.revokeObjectURL(selected.url)
  selected = undefined
  picker.reset()
  $('#file').value = ''
  $('#preview').removeAttribute('src')
  $('#preview').hidden = $('#again').hidden = $('#clear').hidden = $('#analyze').hidden = true
  $('#intro').hidden = $('#upload').hidden = false
  $('#result').replaceChildren()
  $('#levels').replaceChildren()
  $('#status').textContent = ''
  if (clearPrices) prices.forEach(p=>p.value='')
  calculate()
}
function show(row, clearPrices = true) {
  reset(clearPrices)
  const data = row.report
  activeRow=row
  reportSection.classList.add('showing')
  $('#reportBar').hidden=false
  $('#back').onclick=()=>{reset(); if(clearPrices) tab(3)}
  $('#stockTitle').textContent=data.stock||'내가 올린 차트'
  $('#chartTime').textContent=(data.asof ? data.asof+' 기준 · ' : '')+'차트 크게 보기'
  const crop = row.crop
  if (crop) {
    chartImage.src = crop
    chartButton.hidden = false
  } else {
    $('#missingChart').hidden = false
  }
  if (!chartButton.closest('section').hidden) window.scrollTo(0,0)
  $('#intro').hidden = $('#upload').hidden = true
  $('#again').hidden = false
  for (const [label,value] of renderResult($('#result'),data)) card('#levels',label,value)
}
function save() {
  $('#historyStatus').textContent=''
  try { localStorage.setItem(historyKey,JSON.stringify(records)) }
  catch {
    // Preserve the earlier entries if storage is full.
    try {
      const [first,...rest]=records
      if (!first?.crop || first!==activeRow) throw Error()
      localStorage.setItem(historyKey,JSON.stringify([{at:first.at,report:first.report},...rest]))
      $('#status').textContent='저장 공간이 부족해 이번 분석은 글만 저장했어요.'
    } catch {
      const message='이 브라우저에 변경 사항을 저장하지 못했어요.'
      $('#status').textContent=message
      $('#historyStatus').textContent=message
    }
  }
  renderHistory()
}
function renderHistory() {
  $('#history').textContent = records.length ? '' : '아직 분석 기록이 없어요.'
  for (const row of records) {
    const line = document.createElement('div')
    const open = document.createElement('button')
    const name = document.createElement('strong')
    const stock = row.report.stock?.trim()
    const periodOnly = /^(?:일봉|주봉|월봉|년봉|연봉|분봉|시봉|[0-9]+\s*(?:분|시간|초|틱)봉?)$/.test(stock)
    name.textContent = periodOnly ? '종목명 미확인 · '+stock : stock || '종목명 미확인'
    const date = new Date(row.at)
    const time = document.createElement('time')
    time.dateTime = date.toISOString()
    time.textContent = [date.getFullYear(),date.getMonth()+1,date.getDate()]
      .map(n=>String(n).padStart(2,'0')).join('.')
    const summary = document.createElement('span')
    summary.className = 'history-summary'
    summary.textContent = row.report.summary
    open.append(name,time,summary)
    open.disabled = busy
    open.onclick = ()=>{ show(row); tab(0) }
    const remove = document.createElement('button')
    remove.textContent = '삭제'
    remove.onclick = ()=>{
      if (activeRow===row) reset()
      records = records.filter(r=>r!==row)
      save()
    }
    line.append(open, remove)
    $('#history').append(line)
  }
}
renderHistory()
$('#again').onclick = $('#clear').onclick = ()=>reset()
$('#pick').onclick = ()=>$('#file').click()
$('#file').onchange = async e=>{
  const file = e.target.files[0]
  if (!file || busy) return
  reset()
  try {
    validateFile(file)
    selected = {url:URL.createObjectURL(file)}
    const preview = $('#preview')
    preview.src = selected.url
    $('#pick').disabled = true
    await preview.decode()
    $('#intro').hidden = true
    preview.hidden = $('#clear').hidden = false
    await picker.start(selected.url)
  } catch (error) {
    reset()
    $('#status').textContent = error.name==='EncodingError' ? '사진 파일을 읽지 못했어요.' : error.message
  } finally { $('#pick').disabled = false }
}
$('#analyze').onclick = async ()=>{
  const crop = picker.value()
  if (!crop || busy) return
  busy = true
  renderHistory()
  $('#upload').hidden = true
  $('#status').textContent='차트를 읽고 있어요. 이 탭을 열어 두세요.'
  try {
    const {analyze} = await import('./transport.mjs')
    const data = report(await analyze(crop))
    const row = {at:Date.now(),report:data,crop}
    show(row, false)
    records = [row,...records].slice(0,20)
    save()
  } catch (error) {
    $('#status').textContent=error.message
    $('#upload').hidden=false
  } finally { busy=false; renderHistory() }
}
