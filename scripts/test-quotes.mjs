import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const read = path => readFileSync(path, 'utf8')
const src = read('src/dashboard.template.html')
test('quote collector', () => execFileSync('python3',['-B','scripts/test-quotes.py'],{stdio:'inherit'}))
test('manual workflow only writes quotes', () => {
  const workflow = read('.github/workflows/refresh-quotes.yml')
  assert.match(workflow,/workflow_dispatch:/)
  assert.doesNotMatch(workflow,/schedule:|claude|anthropic|analyses-backup/i)
  assert.deepEqual(workflow.match(/git add .+/g),['git add data/quotes.json'])
})
function dashboard(fetch) {
  const methods = src.slice(src.indexOf('  async loadQuotes('),src.indexOf('  // 시세 갱신 끝'))
  assert.ok(methods.startsWith('  async loadQuotes('))
  const Dashboard = Function('fetch','setTimeout','return class {' + methods + '}')(fetch, resolve=>resolve())
  return Object.assign(new Dashboard(), {state:{}, ghToken:()=> 'test', GH_REPO:'example/test',
    setState(patch){Object.assign(this.state,patch)}})
}
test('empty selection and double tap do not dispatch extra jobs, no AI',async()=>{
  const calls=[]
  const d=dashboard(async (url,opts)=>{
    calls.push([url,JSON.parse(opts.body)])
    return {status:403,ok:false}
  })
  await d.refreshQuotes('selected',[])
  assert.equal(calls.length,0)
  const codes=['005930','NVDA','AMD']
  await Promise.all([d.refreshQuotes('selected',codes),d.refreshQuotes('selected',codes)])
  assert.equal(calls.length,1)
  assert.match(calls[0][0],/refresh-quotes.yml\/dispatches$/)
  assert.equal(calls[0][1].inputs.codes,codes.join(','))
  assert.equal(d.state.quoteBusy,false)
  assert.match(d.state.quoteMsg,/403/)
})
test('price, signed percentage and trading day stay together',()=>{
  const d=dashboard()
  assert.equal(d.quoteView('AMD').quotePrice,'—')
  d.state.quotes = {AMD:{as_of:'2026-12-11',close:420.28,change_pct:3.15,currency:'USD'}}
  const row=d.quoteView('AMD')
  assert.equal(row.quotePrice,'$420.28')
  assert.equal(row.quotePct,'+3.15%')
  assert.match(row.quoteDay,/12\/11/)
})
test('a completed request only reads matching results and reports partial failure',async()=>{
  let id
  const mock = async (url,opts)=>{
    if(opts.method==='POST'){
      id=JSON.parse(opts.body).inputs.request_id
      return {ok:true,status:204}
    }
    if(url.includes('/runs?')) return {ok:true,json:async()=>({workflow_runs:[
      {display_title:'quotes-other', status:'completed',conclusion:'failure'},
      {display_title:'quotes-'+id, status:'completed',conclusion:'success'}]})}
    return {ok:true,json:async()=>({request_id:id,requested:2,errors:{AMD:'TimeoutError'},
      items:{'005930':{as_of:'2026-12-11',currency:'KRW',close:175900,change_pct:-5.89}}})}
  }
  const d=dashboard(mock)
  d.state.quotes={AMD:{as_of:'2026-12-10',currency:'USD',close:407.45,change_pct:1}}
  await d.refreshQuotes('selected',['AMD','005930'])
  assert.equal(d.quoteView('AMD').quotePrice,'$407.45')
  assert.equal(d.quoteView('005930').quotePrice,'175,900원')
  assert.match(d.state.quoteMsg,/1종목 갱신 완료.*실패 1건.*AMD/)
  assert.equal(d.state.quoteBusy,false)
})
test('missing GitHub token pauses without dispatching or losing scope', async()=>{
  const d=dashboard(()=>assert.fail('unexpected dispatch'))
  d.ghToken=()=>''
  let pending
  d.openGhTokenPanel=opts=>{pending=opts}
  await d.refreshQuotes('one',['NVDA'])
  assert.deepEqual(pending,{quoteMode:'one',codes:['NVDA']})
})
test('headlines show their actual publication date within three calendar days of the close',()=>{
  const d=dashboard()
  const headline={date:'2026-12-11', title:'엔비디아, 신제품 출시', source:'언론사',
    url:'https://n.news.naver.com/mnews/article/123/0000000001'}
  d.state.quotes={NVDA:{as_of:'2026-12-11',close:127.53,change_pct:1.56,currency:'USD',headline}}
  assert.equal(d.quoteView('NVDA').newsTitle,headline.title)
  assert.equal(d.quoteView('NVDA').newsUrl,headline.url)
  assert.equal(d.quoteView('NVDA').newsDate,'')
  for (const date of ['2026-12-10','2026-12-09']) {
    headline.date=date
    const row=d.quoteView('NVDA')
    assert.equal(row.newsTitle,headline.title)
    assert.equal(row.newsDate,date.slice(5).replace('-','/')+' 뉴스 ')
    assert.equal(row.quoteDay,'12/11 마감')
    assert.ok(row.newsTip.includes(date))
  }
  const articleUrl=headline.url
  for (const url of ['https://m.stock.naver.com/domestic/stock/005930/disclosure/123',
                     'https://finance.yahoo.com/sec-filing/NVDA/123']) {
    headline.url=url
    assert.ok(!d.quoteView('NVDA').newsTitle)
    assert.ok(!d.quoteView('NVDA').newsUrl)
  }
  headline.url=articleUrl
  headline.source='SEC 공시'
  assert.ok(!d.quoteView('NVDA').newsTitle)
  headline.source='언론사'
  for (const date of ['2026-12-08','2026-12-12','',undefined]) {
    headline.date=date
    assert.ok(!d.quoteView('NVDA').newsTitle)
  }
  headline.date='2026-12-11'
  headline.url='javascript:alert(1)'
  assert.ok(!d.quoteView('NVDA').newsUrl)
  assert.ok(!d.quoteView('AMD').newsTitle)
  const row=src.slice(src.indexOf('<div class="stock-core">'),src.indexOf('<div class="stock-actions">'))
  assert.ok(row.includes('a.newsTitle') && row.includes('a.newsUrl') && row.includes('a.newsDate'))
  assert.doesNotMatch(row,/listSummary|listMeta/)
  assert.ok(row.includes('stockManage'))
})
test('missing news shows movement from the two actual closes, with the right currency',()=>{
  const d=dashboard()
  const kr={as_of:'2026-12-11',close:175900,previous_close:186900,change_pct:-5.89,currency:'KRW'}
  const us={as_of:'2026-12-11',close:420.28,previous_close:407.45,change_pct:3.15,currency:'USD'}
  d.state.quotes={'005930':kr, AMD:us}
  assert.equal(d.quoteView('005930').quoteMove,'전일 대비 11,000원 하락')
  assert.equal(d.quoteView('AMD').quoteMove,'전일 대비 $12.83 상승')
  assert.ok(!d.quoteView('NONE').quoteMove)
  Object.assign(us,{previous_close:420.28,change_pct:0})
  assert.equal(d.quoteView('AMD').quoteMove,'전일 대비 보합')
  delete kr.previous_close
  assert.equal(d.quoteView('005930').quoteMove,'전일 대비 5.89% 하락')
})
test('a valid article takes precedence, stale headlines and disclosures fall back to price',()=>{
  const d=dashboard()
  const headline={date:'2026-12-09',title:'신제품 출시',source:'언론사',
    url:'https://n.news.naver.com/mnews/article/123/0000000001'}
  d.state.quotes={AMD:{as_of:'2026-12-11',close:105,previous_close:100,change_pct:5,currency:'USD',headline}}
  assert.equal(d.quoteView('AMD').quoteMove,'')
  headline.date='2026-12-08'
  assert.equal(d.quoteView('AMD').quoteMove,'전일 대비 $5.00 상승')
  Object.assign(headline,{date:'2026-12-11',source:'SEC 공시'})
  assert.equal(d.quoteView('AMD').quoteMove,'전일 대비 $5.00 상승')
  assert.ok(!d.quoteView('AMD').newsUrl)
})

test('stock exchange filters keep domestic stocks and unknown US listings separate',()=>{
  const d=dashboard()
  d.state.quotes={AMD:{exchange:'NASDAQ'},KO:{exchange:'NYSE'}}
  for(const [code,market,key] of [['AMD','us','nasdaq'],['KO','us','nyse'],['XYZ','us','etc'],['005930','kospi','kospi'],['036930','kosdaq','kosdaq']]){
    assert.equal(d.stockExchange({code,market}),key)
  }
})

test('new US tickers use analysis metadata before first quote, then follow confirmed quotes',()=>{
  const d=dashboard()
  d.state.techItems={AAPL:{exchange:'NASDAQ'},IBM:{exchange:'NYSE'},XYZ:{}}
  assert.equal(d.stockExchange({code:'AAPL',market:'us'}),'nasdaq')
  assert.equal(d.stockExchange({code:'IBM',market:'us'}),'nyse')
  assert.equal(d.stockExchange({code:'XYZ',market:'us'}),'etc')
  d.state.quotes={IBM:{exchange:'NASDAQ'}}
  assert.equal(d.stockExchange({code:'IBM',market:'us'}),'nasdaq')
})
