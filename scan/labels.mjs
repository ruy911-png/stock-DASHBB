// Normalized regions of the registered photograph, before any manual cropping.
const boxes = [[96,53,212,81],[78,678,149,701],[509,677,580,700],
               [77,796,149,819],[509,796,580,820]];

export async function readLabels(image, root) {
  const worker = await Tesseract.createWorker('kor', 1, {
    workerPath:root+'worker.min.js', corePath:root+'tesseract-core-lstm.wasm.js',
    langPath:root+'best', cachePath:'scan-kor-best-v1', workerBlobURL:false
  });
  const labels=[];
  try {
    await worker.setParameters({tessedit_pageseg_mode:'7',user_defined_dpi:'300'});
    for(const box of boxes){
      const [x,y,right,bottom]=box.map((n,i)=>Math.floor(n*(i%2?image.height/950:image.width/625)));
      const crop=document.createElement('canvas');
      crop.width=right-x+32;crop.height=bottom-y+32;
      const ctx=crop.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,crop.width,crop.height);
      ctx.filter='grayscale(1)';
      ctx.drawImage(image,x,y,right-x,bottom-y,16,16,right-x,bottom-y);
      const {data}=await worker.recognize(crop,{}, {text:true,blocks:true});
      const lines=data.blocks.flatMap(b=>b.paragraphs.flatMap(p=>p.lines));
      const text=data.text.replace(/\s/g,'');
      if(!text||lines.length!==1||data.confidence<30)continue;
      const {x0,y0,x1,y1}=lines[0].bbox;
      labels.push({text,x:x+x0-16,y:y+y0-16,w:x1-x0,h:y1-y0});
    }
  }finally{await worker.terminate();}
  return labels;
}

export function addLabels(page, image, labels){
  if(!labels.length)return;
  const pdf=PDFLib;
  // Tesseract embeds an Identity-H font with 500-unit glyphs and a Unicode map.
  const font=page.node.Resources().lookup(pdf.PDFName.of('Font')).entries().find(
    ([,ref])=>page.doc.context.lookup(ref).get(pdf.PDFName.of('BaseFont'))?.toString()==='/GlyphLessFont');
  if(!font)return;
  const scaleX=page.getWidth()/image.width,scaleY=page.getHeight()/image.height;
  for(const {text,x,y,w,h} of labels){
    const hex=text.split('').map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
    page.pushOperators(pdf.beginText(),pdf.setTextRenderingMode(3),
      pdf.setFontAndSize(font[0],1),
      pdf.setTextMatrix(2*w*scaleX/text.length,0,0,h*scaleY,x*scaleX,page.getHeight()-(y+h)*scaleY),
      pdf.showText(pdf.PDFHexString.of(hex)),pdf.endText());
  }
}
