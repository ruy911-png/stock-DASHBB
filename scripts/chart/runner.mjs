import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {maxPayloadChars, report} from '../../chart/core.mjs'

const prompt=readFileSync(new URL('../../.claude/skills/chart-analysis/SKILL.md',import.meta.url),'utf8')
export async function processChart(image,invoke) {
  const match=/^data:(image\/(?:webp|jpeg));base64,([A-Za-z0-9+/]+=*)$/.exec(image)
  if (!match) throw Error('Invalid input')
  const source={type:'base64',media_type:match[1],data:match[2]}
  const content=[{type:'image',source},{type:'text',text:prompt}]
  const reply=await invoke({type:'user',message:{role:'user',content}})
  const data=report(JSON.parse(reply))
  return JSON.stringify(data)
}

function invoke(message) {
  const {PATH,CLAUDE_CODE_OAUTH_TOKEN}=process.env
  const cwd=mkdtempSync(join(tmpdir(),'chart-'))
  try {
    const proc=spawnSync('claude',['-p','--input-format','stream-json','--output-format','stream-json',
      '--verbose','--tools','','--max-turns','1','--no-session-persistence'],{
      cwd,env:{PATH,HOME:cwd,CLAUDE_CODE_OAUTH_TOKEN},timeout:120000,
      input:JSON.stringify(message)+'\n',encoding:'utf8'
    })
    if (proc.status!==0) throw Error('Claude unavailable')
    const result=proc.stdout.trim().split('\n').map(line=>JSON.parse(line)).find(e=>e.type==='result')
    if (!result || result.is_error) throw Error('Analysis failed')
    return result.result
  } finally { rmSync(cwd,{recursive:true,force:true}) }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const {GITHUB_EVENT_PATH,GITHUB_REPOSITORY,GITHUB_SHA,GH_TOKEN}=process.env
    const {payload,id}=JSON.parse(readFileSync(GITHUB_EVENT_PATH,'utf8')).inputs
    if (!/^[a-f0-9]{32}$/.test(id) || payload.length > maxPayloadChars) throw Error()
    const text=await processChart(payload,invoke)
    const response=await fetch('https://api.github.com/repos/'+GITHUB_REPOSITORY+'/check-runs',{
      method:'POST',headers:{Authorization:'Bearer '+GH_TOKEN,'Content-Type':'application/json'},
      body:JSON.stringify({name:'chart-'+id,head_sha:GITHUB_SHA,status:'completed',conclusion:'success',
        output:{title:'Chart report',summary:text}})
    })
    if (!response.ok) throw Error()
  } catch {
    // Never print parser exceptions, the input, or the model's reply in a public log.
    console.error('Chart processing failed. Check chart readability and authentication.')
    process.exitCode=1
  }
}
