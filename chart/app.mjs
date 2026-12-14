import {cropPicker} from './crop.mjs'
import {risk, report, historyOf, labels, validateFile} from './core.mjs'

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
if (window.parent !== window) document.body.classList.add('embedded')
const buttons = all('nav button')
const historyKey = 'stockking.chart.v1'
// Only keep confirmed crops while this page is open. Never serialize them.
const crops = new WeakMap()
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

function reset(clearPrices = true) {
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
  const crop = crops.get(row)
  if (crop) {
    chartImage.src = crop
    chartButton.hidden = false
  } else {
    $('#missingChart').hidden = false
  }
  if (!chartButton.closest('section').hidden) window.scrollTo(0,0)
  $('#intro').hidden = $('#upload').hidden = true
  $('#again').hidden = false
  for (const [key,label] of Object.entries(labels)) card('#result',label,data[key])
  for (const key of ['support','resistance','bull','bear']) card('#levels',labels[key],data[key])
}
function save() {
  try { localStorage.setItem(historyKey,JSON.stringify(records)) }
  catch { $('#status').textContent='이 브라우저에 변경 사항을 저장하지 못했어요.' }
  renderHistory()
}
function renderHistory() {
  $('#history').textContent = records.length ? '' : '아직 분석 기록이 없어요.'
  for (const row of records) {
    const line = document.createElement('div')
    const open = document.createElement('button')
    open.textContent = new Date(row.at).toLocaleDateString('ko-KR')+' · '+row.report.summary.slice(0,40)
    open.disabled = busy
    open.onclick = ()=>{ show(row); tab(0) }
    const remove = document.createElement('button')
    remove.textContent = '삭제'
    remove.onclick = ()=>{ records = records.filter(r=>r!==row); save() }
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
    picker.start(selected.url)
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
    const row = {at:Date.now(),report:data}
    crops.set(row,crop)
    show(row, false)
    records = [row,...records].slice(0,20)
    save()
  } catch (error) {
    $('#status').textContent=error.message
    $('#upload').hidden=false
  } finally { busy=false; renderHistory() }
}
