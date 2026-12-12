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
    assert.deepEqual(errors,[])
    console.log('Chart navigation, responsive layout, calculator, glossary and history OK')
  } finally {await browser?.close(); server.close()}
})
