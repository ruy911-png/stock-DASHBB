const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const dir = path.resolve(__dirname,'../../chart')
const server = http.createServer((req,res)=>{
  const file = path.join(dir,path.basename(req.url))
  if (!fs.statSync(file,{throwIfNoEntry:false})?.isFile()) return res.writeHead(404).end()
  res.setHeader('Content-Type',file.endsWith('mjs')?'text/javascript':file.endsWith('css')?'text/css':'text/html')
  fs.createReadStream(file).pipe(res)
})
server.listen(0,'127.0.0.1',async()=>{
  let browser
  try {
    browser=await chromium.launch({executablePath:process.env.CHROME})
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto('http://127.0.0.1:'+server.address().port+'/index.html')
    assert.equal(await page.locator('nav button').count(),4)
    fs.mkdirSync('.cache',{recursive:true})
    for(const width of [390,600,940,1180]) {
      await page.setViewportSize({width,height:830})
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
      await page.screenshot({path:'.cache/chart-'+width+'.png',fullPage:true})
    }
    await page.getByText('매매 전략',{exact:true}).click()
    for(const [idx,n] of ['100','90','120'].entries()) await page.locator('input[type=number]').nth(idx).fill(n)
    assert.match(await page.locator('output').innerText(),/2.00/)
    await page.getByText('차트 사전',{exact:true}).click()
    assert.ok(await page.locator('details').count()>=4)
    await page.getByText('분석 기록',{exact:true}).click()
    assert.match(await page.locator('#history').innerText(),/없어요/)
    await page.getByText('차트 분석',{exact:true}).last().click()
    const file=page.locator('#file')
    await file.setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from('broken')})
    await page.getByText('사진 파일을 읽지 못했어요.').waitFor()
    await file.setInputFiles('.cache/chart-390.png')
    await page.locator('#preview').waitFor()
    await page.locator('#analyze').click()
    await page.getByText(/사진 전송이 꺼져/).waitFor()
    await page.locator('#clear').click()
    assert.equal(await page.locator('#preview').getAttribute('src'),null)
    // Exercise the browser transport with a local runner, never contact GitHub.
    const {processChart}=await import('../../scripts/chart/runner.mjs')
    const keys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey'])
    const pub=await crypto.subtle.exportKey('jwk',keys.publicKey)
    const priv=await crypto.subtle.exportKey('jwk',keys.privateKey)
    const demo={summary:'저점이 높아져요.',support:null,resistance:null,pattern:null,indicators:null,bull:'직전 고점 돌파',bear:'직전 저점 이탈'}
    await page.route('**/public-key.mjs',route=>route.fulfill({contentType:'text/javascript',body:'export const publicKey='+JSON.stringify(pub)}))
    let calls=0, title, summary
    await page.route('https://api.github.com/**',async route=>{
      const request=route.request()
      if(request.method()==='POST') {
        const {inputs}=request.postDataJSON()
        calls++
        title='chart-'+inputs.id
        summary=await processChart(inputs.payload,priv,async()=>JSON.stringify(demo))
        return route.fulfill({status:204})
      }
      const json=request.url().includes('/runs?') ?
        {workflow_runs:[{display_title:title,status:'completed',conclusion:'success',head_sha:'abc'}]} :
        {check_runs:[{name:title,output:{summary}}]}
      return route.fulfill({json})
    })
    await page.evaluate(()=>localStorage.setItem('stockking_gh_token','test-only'))
    await page.reload()
    await page.setViewportSize({width:390,height:830})
    await file.setInputFiles('.cache/chart-390.png')
    await page.locator('#analyze').click()
    await page.locator('#result article').first().waitFor({timeout:12000})
    assert.equal(await page.locator('#result article').count(),7)
    assert.equal(calls,1)
    assert.ok(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('data:image'))
    await page.reload()
    await page.getByText('분석 기록',{exact:true}).click()
    await page.getByText(/저점이 높아져요/).click()
    assert.equal(await page.locator('#result article').count(),7)
    assert.ok(await page.locator('#preview').isHidden())
    await page.getByText('분석 기록',{exact:true}).click()
    await page.getByText('삭제',{exact:true}).click()
    assert.match(await page.locator('#history').innerText(),/없어요/)
    assert.deepEqual(errors,[])
    console.log('Chart navigation, responsive layout, calculator, glossary and history OK')
  } finally {await browser?.close(); server.close()}
})
