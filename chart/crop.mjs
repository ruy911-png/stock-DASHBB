import {maxPayloadChars} from './core.mjs'

// Copy the exact source rectangle first so downsampling cannot blend outside pixels.
function encode(img, {x,y,w,h}) {
  const region=document.createElement('canvas')
  region.width=w
  region.height=h
  region.getContext('2d').drawImage(img,x,y,w,h,0,0,w,h)
  const scaled=document.createElement('canvas')
  for (const bound of [1600,1280,1024,900]) {
    const scale=Math.min(1,bound/Math.max(w,h))
    scaled.width=Math.round(w*scale)
    scaled.height=Math.round(h*scale)
    if (Math.min(scaled.width,scaled.height)<160) break
    scaled.getContext('2d').drawImage(region,0,0,scaled.width,scaled.height)
    for (const quality of [.86,.72,.6]) {
      let data=scaled.toDataURL('image/webp',quality)
      if (!data.startsWith('data:image/webp;')) data=scaled.toDataURL('image/jpeg',quality)
      if (data.startsWith('data:image/') && data.length<=maxPayloadChars) return data
    }
  }
  throw Error('영역 크기를 바꾸거나 더 선명한 차트를 선택해 주세요.')
}

export function cropPicker($) {
  const img=$('#preview'), frame=$('#frame'), selection=$('#selection'), crop=$('#crop')
  let original, startPoint, rect, confirmed
  function reset() {
    original=startPoint=rect=confirmed=null
    frame.hidden=selection.hidden=crop.hidden=crop.disabled=true
    frame.classList.remove('editing')
    $('#guide').hidden=$('#warning').hidden=$('#retry').hidden=$('#analyze').hidden=true
    $('#pick').hidden=$('#notice').hidden=false
  }
  function start(url) {
    reset()
    original=url
    if (img.src!==url) img.src=url
    frame.hidden=crop.hidden=$('#guide').hidden=false
    frame.classList.add('editing')
    $('#pick').hidden=$('#notice').hidden=true
    $('#status').textContent=''
  }
  function position(e) {
    const b=img.getBoundingClientRect()
    const clamp=v=>Math.min(1,Math.max(0,v))
    return {x:clamp((e.clientX-b.left)/b.width), y:clamp((e.clientY-b.top)/b.height)}
  }
  img.draggable=false
  img.onpointerdown=e=>{
    if (!original || confirmed || !img.naturalWidth || !e.isPrimary || e.button!==0) return
    img.setPointerCapture(e.pointerId)
    startPoint=position(e)
    selection.hidden=crop.disabled=true
    $('#status').textContent=''
  }
  img.onpointermove=e=>{
    if (!startPoint || !e.isPrimary) return
    const end=position(e)
    const left=Math.min(startPoint.x,end.x), top=Math.min(startPoint.y,end.y)
    const width=Math.abs(end.x-startPoint.x), height=Math.abs(end.y-startPoint.y)
    selection.hidden=false
    Object.assign(selection.style,{left:left*100+'%',top:top*100+'%',width:width*100+'%',height:height*100+'%'})
    const x=Math.ceil(left*img.naturalWidth),y=Math.ceil(top*img.naturalHeight)
    rect={x,y,w:Math.floor((left+width)*img.naturalWidth)-x,h:Math.floor((top+height)*img.naturalHeight)-y}
  }
  img.onpointerup=e=>{
    if (!startPoint || !e.isPrimary) return
    img.onpointermove(e)
    startPoint=null
    crop.disabled=Math.min(rect.w,rect.h)<160
    if (crop.disabled) $('#status').textContent='가로·세로 각각 160픽셀 이상 선택해 주세요.'
  }
  img.onpointercancel=()=>{startPoint=null; selection.hidden=crop.disabled=true}
  crop.onclick=async()=>{
    if (!rect || crop.disabled) return
    try {
      confirmed=encode(img,rect)
      img.src=confirmed
      frame.classList.remove('editing')
      selection.hidden=crop.hidden=$('#guide').hidden=true
      $('#retry').hidden=false
      await img.decode()
      if (confirmed && img.src===confirmed) $('#warning').hidden=$('#analyze').hidden=false
    } catch {
      $('#status').textContent='선택 영역을 읽지 못했어요. 영역 크기를 조정하거나 다른 사진을 선택하세요.'
    }
  }
  $('#retry').onclick=()=>start(original)
  return {start, reset, value:()=>confirmed}
}
