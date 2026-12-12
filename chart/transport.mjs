import {seal} from './crypto.mjs'
import {maxPayloadChars, report} from './core.mjs'
import {publicKey} from './public-key.mjs'

const endpoint='https://api.github.com/repos/ruy911-png/stock-DASHBB'
const workflow='/actions/workflows/chart-analysis.yml'
const delay=()=>new Promise(resolve=>setTimeout(resolve,5000))

function prepare(img) {
  const canvas=document.createElement('canvas')
  for (const bound of [1600,1280,1024,900]) {
    const scale=Math.min(1,bound/Math.max(img.naturalWidth,img.naturalHeight))
    canvas.width=Math.round(img.naturalWidth*scale)
    canvas.height=Math.round(img.naturalHeight*scale)
    if (Math.min(canvas.width,canvas.height)<200) break
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
    for (const quality of [.86,.72,.6]) {
      let data=canvas.toDataURL('image/webp',quality)
      if (!data.startsWith('data:image/webp;')) data=canvas.toDataURL('image/jpeg',quality)
      if (data.length<48000) return data
    }
  }
  throw Error('가격 축과 봉이 보이도록 차트 영역만 잘라 다시 올려 주세요.')
}

export async function send(image,pub,api,wait=delay) {
  const id=crypto.randomUUID().replaceAll('-','')
  const title='chart-'+id
  const {payload,decode}=await seal(image,pub)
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
    if (check) return report(JSON.parse(await decode(check.output.summary)))
  }
  throw Error('응답 대기 시간이 지났어요. GitHub 실행 상태를 확인해 주세요.')
}

export async function analyze(img) {
  if (!publicKey) throw Error('사진 전송이 꺼져 있어요. 이 사진은 기기에만 있습니다.')
  const token=localStorage.getItem('stockking_gh_token')
  if (!token) throw Error('주식킹 종목분석에서 GitHub 토큰을 먼저 설정해 주세요.')
  return send(prepare(img),publicKey,async arg=>{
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
