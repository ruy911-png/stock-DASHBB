import {maxPayloadChars, report} from './core.mjs'

const endpoint='https://api.github.com/repos/ruy911-png/stock-DASHBB'
const workflow='/actions/workflows/chart-analysis.yml'
const delay=()=>new Promise(resolve=>setTimeout(resolve,5000))

export async function send(payload,api,wait=delay) {
  const id=crypto.randomUUID().replaceAll('-','')
  const title='chart-'+id
  if (payload.length > maxPayloadChars) throw Error('차트 영역만 잘라 다시 올려 주세요.')
  await api({id,payload})
  for (let i=0;i<84;i++) {
    await wait()
    const list=await api(workflow+'/runs?event=workflow_dispatch&per_page=30')
    const run=list.workflow_runs.find(r=>r.display_title===title)
    if (!run || run.status!=='completed') continue
    if (run.conclusion!=='success') throw Error('차트 분석에 실패했어요. 선명한 차트인지 확인해 주세요.')
    const results=await api('/commits/'+run.head_sha+'/check-runs?check_name='+title)
    const check=results.check_runs.find(c=>c.name===title)
    if (check) return report(JSON.parse(check.output.summary))
  }
  throw Error('응답 대기 시간이 지났어요. GitHub 실행 상태를 확인해 주세요.')
}

export async function analyze(crop) {
  const token=localStorage.getItem('stockking_gh_token')
  if (!token) throw Error('주식킹 종목분석에서 GitHub 토큰을 먼저 설정해 주세요.')
  return send(crop,async arg=>{
    const post=typeof arg!=='string'
    const res=await fetch(endpoint+(post?workflow+'/dispatches':arg),{
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      method:post?'POST':'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000),
      body:post?JSON.stringify({ref:'main',inputs:arg}):undefined
    })
    if (!res.ok) throw Error('GitHub 연결 실패 ('+res.status+'). 워크플로와 토큰 권한을 확인해 주세요.')
    if (!post) return res.json()
  })
}
