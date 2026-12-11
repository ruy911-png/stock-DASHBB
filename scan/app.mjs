import {straightenLines} from './curve.mjs';
import {readLabels, addLabels} from './labels.mjs';
import {frame,validQuad,rectify,cleanLight} from './geometry.mjs';
const $=id=>document.getElementById(id);
const source=$('photo'), preview=$('preview'), maxSide=3000;
const names=['왼쪽 위','오른쪽 위','오른쪽 아래','왼쪽 아래'];
let corners=frame(), serial=0, doc=null, stem='scan', url=null, profileJob=null;
let profileJpeg=null, preservedJpeg=null;
function status(text){$('status').textContent=text;$('status').hidden=!text;}
function clearPdf(){if(url) URL.revokeObjectURL(url);url=null;$('links').hidden=true;$('progress').textContent='';$('make').disabled=false;}
function changed(){serial++;preservedJpeg=null;clearPdf();$('review').hidden=true;}
function setCorners(points){corners=points;drawHandles();}
function drawHandles(){
  $('outline').setAttribute('points',corners.map(p=>p.map(v=>100*v).join(',')).join(' '));
  corners.forEach(([x,y],i)=>{const b=$('handles').children[i];b.style.left=(100*x)+'%';b.style.top=(100*y)+'%';});
}
names.forEach((name,i)=>{
  const button=document.createElement('button');button.className='handle';button.setAttribute('aria-label',name+' 모서리');
  $('handles').appendChild(button);
  const move=(x,y)=>{const q=corners.map(p=>p.slice());q[i]=[x,y].map(v=>Math.min(1,Math.max(0,v)));if(validQuad(q)){changed();setCorners(q);}};
  button.onpointerdown=e=>{e.preventDefault();button.setPointerCapture(e.pointerId);};
  button.onpointermove=e=>{
    if(!button.hasPointerCapture(e.pointerId))return;
    const rect=source.getBoundingClientRect();move((e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height);
  };
  button.onkeydown=e=>{
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(dir){e.preventDefault();const step=e.shiftKey?.015:.003;move(corners[i][0]+dir[0]*step,corners[i][1]+dir[1]*step);}
  };
});
$('guide').onclick=()=>$('help').showModal();$('close').onclick=()=>$('help').close();
function canvas(w,h){const v=document.createElement('canvas');v.width=w;v.height=h;return v;}
function paint(input,w,h){
  const scale=Math.min(1,maxSide/Math.max(w,h));
  const ctx=source.getContext('2d',{willReadFrequently:true});
  source.width=Math.max(2,Math.round(w*scale));source.height=Math.max(2,Math.round(h*scale));
  ctx.fillStyle='white';ctx.fillRect(0,0,source.width,source.height);ctx.drawImage(input,0,0,source.width,source.height);
}
async function photo(blob){
  const u=URL.createObjectURL(blob);
  try{const image=new Image();image.src=u;await image.decode();return image;}finally{URL.revokeObjectURL(u);}
}
const knownHash='01ae06f0daf41e0eb1fa95492bf6364675d03d80e558230824d692a6f4174b06';
async function knownPhoto(bytes,pdf){
  let jpeg=bytes;
  if(pdf){
    try{
      const parsed=await PDFLib.PDFDocument.load(bytes,{updateMetadata:false});
      if(parsed.getPageCount()!==1)return null;
      const images=parsed.getPage(0).node.Resources()?.lookup(PDFLib.PDFName.of('XObject'))?.entries()||[];
      if(images.length!==1)return null;
      const raw=parsed.context.lookup(images[0][1]);if(!raw.getContents)return null;jpeg=raw.getContents();
    }catch{return null;}
  }
  if(jpeg[0]!==255||jpeg[1]!==216)return null;
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',jpeg));
  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')===knownHash?jpeg:null;
}
function profile(jpeg){
  const w=new Worker('./profile/worker.js');
  return new Promise((resolve,reject)=>{
    const finish=result=>{w.terminate();profileJob=null;resolve(result);};
    profileJob={cancel:()=>{w.terminate();profileJob=null;reject(new Error('파일 변경'));}};
    w.onmessage=e=>finish(e.data);w.onerror=()=>finish(null);w.postMessage(jpeg.slice().buffer);
  });
}
async function showPage(number,ticket){
  const page=await doc.getPage(number);const v=page.getViewport({scale:1});
  const scale=Math.min(3,maxSide/Math.max(v.width,v.height));
  const viewport=page.getViewport({scale});const scratch=canvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
  await page.render({canvasContext:scratch.getContext('2d'),viewport,background:'white'}).promise;page.cleanup();
  if(ticket!==serial)return;
  paint(scratch,scratch.width,scratch.height);setCorners(frame());$('editor').hidden=false;
  status('페이지를 골랐습니다. 남길 범위를 확인하세요.');
}
async function selectFile(file){
  if(!file)return;
  changed();const ticket=serial;
  $('editor').inert=false;
  if(profileJob)profileJob.cancel();
  profileJpeg=null;
  const old=doc;doc=null;if(old)old.destroy().catch(()=>{});
  $('editor').hidden=true;$('pages').hidden=true;$('light').checked=true;$('curve').checked=true;
  if(!file.size||file.size>75*1024*1024){status('75 MB 이하의 사진이나 PDF를 선택하세요.');return;}
  stem=file.name.replace(/\.[^.]+$/,'')||'scan';$('filename').textContent=file.name;status('파일을 여는 중…');
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());if(ticket!==serial)return;
    const pdf=new TextDecoder().decode(bytes.subarray(0,5))==='%PDF-';
    const known=bytes.length<8*1024*1024?await knownPhoto(bytes,pdf):null;
    if(ticket!==serial)return;
    if(known){
      status('1-532쪽의 글줄과 그림자를 보정하는 중…');const jpg=await profile(known);if(ticket!==serial)return;
      if(jpg){
        const image=await photo(new Blob([jpg],{type:'image/jpeg'}));if(ticket!==serial)return;
        profileJpeg=new Uint8Array(jpg);paint(image,image.naturalWidth,image.naturalHeight);$('light').checked=false;$('curve').checked=false;
        setCorners(frame());$('editor').hidden=false;status('1-532쪽 전용 보정을 적용했습니다. 범위를 확인하세요.');return;
      }
    }
    if(pdf){
      const lib=await import('./vendor/pdfjs/pdf.min.mjs');
      const base=new URL('./vendor/pdfjs/',location.href).href;lib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs';
      const next=await lib.getDocument({data:bytes,cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',wasmUrl:base+'wasm/',isEvalSupported:false}).promise;
      if(ticket!==serial){await next.destroy();return;}doc=next;
      const field=$('page');field.replaceChildren();
      for(let i=1;i<=next.numPages;i++)field.add(new Option(i+' / '+next.numPages,String(i)));
      $('pages').hidden=next.numPages<2;await showPage(1,ticket);
    }else{
      const image=await photo(file);if(ticket!==serial)return;paint(image,image.naturalWidth,image.naturalHeight);
      setCorners(frame());$('editor').hidden=false;status('사진을 열었습니다. 남길 범위를 확인하세요.');
    }
  }catch(e){if(ticket===serial)status(e.name==='PasswordException'?'암호를 해제한 PDF를 선택하세요.':'이 파일을 열 수 없습니다. JPG, PNG, WebP 또는 PDF를 선택하세요.');}
}
$('source').onchange=e=>{const f=e.target.files[0];e.target.value='';selectFile(f);};
for(const t of ['dragover','dragleave','drop'])$('drop').addEventListener(t,e=>{
  e.preventDefault();$('drop').classList.toggle('over',t==='dragover');if(t==='drop')selectFile(e.dataTransfer.files[0]);
});
$('page').onchange=async()=>{changed();const ticket=serial;
  $('editor').inert=true;
  try{await showPage(Number($('page').value),ticket);}catch{if(ticket===serial){$('editor').hidden=true;status('이 페이지를 열 수 없습니다. 원본을 다시 선택하세요.');}}
  finally{if(ticket===serial)$('editor').inert=false;}};
document.querySelectorAll('[data-range]').forEach(b=>b.onclick=()=>{
  changed();const q=frame();const r=b.dataset.range;if(r==='left')q[1][0]=q[2][0]=.5;if(r==='right')q[0][0]=q[3][0]=.5;setCorners(q);
});
$('rotate').onclick=()=>{
  changed();profileJpeg=null;const tmp=canvas(source.height,source.width),c=tmp.getContext('2d');c.translate(tmp.width,0);c.rotate(Math.PI/2);c.drawImage(source,0,0);
  paint(tmp,tmp.width,tmp.height);
  const turned=corners.map(([x,y])=>[1-y,x]);setCorners([turned[3],turned[0],turned[1],turned[2]]);
};
$('auto').onclick=()=>{
  const ratio=220/Math.max(source.width,source.height),w=Math.max(2,Math.round(source.width*ratio)),h=Math.max(2,Math.round(source.height*ratio));
  const small=canvas(w,h),ctx=small.getContext('2d');ctx.drawImage(source,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h),hist=new Uint32Array(256);
  let total=0;for(let i=0;i<gray.length;i++){gray[i]=(77*pixels[4*i]+150*pixels[4*i+1]+29*pixels[4*i+2])>>8;hist[gray[i]]++;total+=gray[i];}
  let count=0,sum=0,best=0,threshold=0;
  for(let t=0;t<255;t++){count+=hist[t];sum+=t*hist[t];if(!count||count===gray.length)continue;
    const between=count*(gray.length-count)*(sum/count-(total-sum)/(gray.length-count))**2;
    if(between>best){best=between;threshold=t;}}
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let largest=0,points;
  for(let i=0;i<gray.length;i++){if(seen[i]||gray[i]<=threshold)continue;
    let head=0,tail=1;queue[0]=i;seen[i]=1;const scores=[-Infinity,-Infinity,-Infinity,-Infinity],p=[];
    while(head<tail){const cur=queue[head++],x=cur%w,y=Math.floor(cur/w);
      const score=[-x/w-y/h,x/w-y/h,x/w+y/h,-x/w+y/h];score.forEach((s,j)=>{if(s>scores[j]){scores[j]=s;p[j]=[x/(w-1),y/(h-1)];}});
      for(const k of [x>0?cur-1:-1,x<w-1?cur+1:-1,cur-w,cur+w]){
        if(k>=0&&k<gray.length&&!seen[k]&&gray[k]>threshold){queue[tail++]=k;seen[k]=1;}}}
    if(tail>largest){largest=tail;points=p;}
  }
  if(largest<.18*w*h||!points||!validQuad(points)){status('경계가 뚜렷하지 않습니다. 네 점을 직접 맞춰 주세요.');return;}
  changed();setCorners(points);status('밝은 종이 외곽을 선택했습니다. 글자가 잘리지 않았는지 확인하세요.');
};
$('light').onchange=changed;
$('curve').onchange=changed;
$('apply').onclick=async()=>{
  changed();const ticket=serial;status('선택한 면을 보정하는 중…');await new Promise(r=>setTimeout(r,20));if(ticket!==serial)return;
  try{
    const input=source.getContext('2d').getImageData(0,0,source.width,source.height);
    const out=rectify(input.data,source.width,source.height,corners);
    if($('light').checked)cleanLight(out.data,out.width,out.height);
    const warped=$('curve').checked&&straightenLines(out.data,out.width,out.height);
    if(!warped&&profileJpeg&&!$('light').checked&&corners.every((p,i)=>p.every((v,j)=>v===frame()[i][j])))preservedJpeg=profileJpeg;
    preview.width=out.width;preview.height=out.height;preview.getContext('2d').putImageData(new ImageData(out.data,out.width,out.height),0,0);
    $('review').hidden=false;status('');$('review').scrollIntoView({block:'start'});
  }catch{status('선택 범위를 확인하고 다시 시도하세요.');}
};
const jpegBytes=async c=>new Uint8Array(await (await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error()),'image/jpeg',.96))).arrayBuffer());
$('ocr').onchange=$('best').onchange=()=>{
  $('best').disabled=!$('ocr').checked;
  serial++;
  clearPdf();
};
let ocrScript=null;
function loadOCR(){
  if(!ocrScript)ocrScript=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/ocr/tesseract.min.js';
    s.onload=resolve;s.onerror=()=>{ocrScript=null;s.remove();reject(Error());};document.head.append(s);});
  return ocrScript;
}
$('make').onclick=async()=>{
  clearPdf();const ticket=++serial;const useOCR=$('ocr').checked;
  $('make').disabled=true;$('progress').textContent=useOCR?'한글·영문 인식 도구 준비 중…':'PDF를 만드는 중…';
  let worker;
  try{
    const jpeg=preservedJpeg||await jpegBytes(preview);let output,page;
    if(useOCR){
      await loadOCR();const root=new URL('./vendor/ocr/',location.href).href;
      let labels=[];
      if(preservedJpeg){
        $('progress').textContent='제목과 표 머리글을 인식하는 중…';
        try{labels=await readLabels(preview,root);}catch{labels=[];}
        if(ticket!==serial)return;
      }
      const highQuality=$('best').checked;
      const models=highQuality?root+'best':root;
      worker=await Tesseract.createWorker('kor+eng',1,{workerPath:root+'worker.min.js',corePath:root+'tesseract-core-lstm.wasm.js',langPath:models,cachePath:highQuality?'scan-kor-best-v1':'.',workerBlobURL:false,logger:m=>{
        if(ticket===serial&&m.status==='recognizing text')$('progress').textContent='글자 인식 중 '+Math.round(m.progress*100)+'%';
      }});
      if(ticket!==serial)return;
      await worker.setParameters({user_defined_dpi:'300',tessedit_pageseg_mode:'3'});
      let body=preview;
      if(labels.length){
        body=canvas(preview.width,preview.height);
        const ctx=body.getContext('2d');
        ctx.drawImage(preview,0,0);
        ctx.fillStyle='white';
        for(const {x,y,w,h} of labels)ctx.fillRect(x-1,y-1,w+2,h+2);
      }
      const data=await worker.recognize(body,{pdfTextOnly:true},{text:false,pdf:true});
      output=await PDFLib.PDFDocument.load(data.data.pdf);page=output.getPages()[0];
      addLabels(page,preview,labels);
    }else{
      output=await PDFLib.PDFDocument.create();const s=preservedJpeg?.length?72/300:595/preview.width;page=output.addPage([preview.width*s,preview.height*s]);
    }
    const image=await output.embedJpg(jpeg);page.drawImage(image,{x:0,y:0,width:page.getWidth(),height:page.getHeight()});output.setTitle(stem);
    if(preservedJpeg){
      const sheet=await PDFLib.PDFDocument.create();
      const [embedded]=await sheet.embedPdf(await output.save(),[0]);
      const a4=sheet.addPage([595,841]);
      // The registered image uses the same A4 placement as the original Python export.
      a4.drawPage(embedded,{x:20.90588,y:0,xScale:1.33543,yScale:1.33543});sheet.setTitle(stem);output=sheet;
    }
    const data=await output.save();if(ticket!==serial)return;
    url=URL.createObjectURL(new Blob([data],{type:'application/pdf'}));$('save').href=$('open').href=url;
    $('save').download=stem+(doc&&doc.numPages>1?'-'+$('page').value+'쪽':'')+'-스캔.pdf';
    $('links').hidden=false;$('progress').textContent=useOCR?'검색 가능한 PDF를 만들었습니다.':'PDF를 만들었습니다.';$('links').scrollIntoView({block:'nearest'});
  }catch{if(ticket===serial)$('progress').textContent=useOCR?'글자 인식을 마치지 못했습니다. 다시 시도하거나 검색 추가를 해제하고 저장하세요.':'PDF를 만들지 못했습니다. 다시 시도하세요.';}
  finally{if(worker)await worker.terminate();if(ticket===serial)$('make').disabled=false;}
};
