// Compare bands of ink across the page. Only apply a displacement supported
// by multiple rows, with a small change between neighbouring columns.
function rowProfile(data,width,height,x0,x1){
  const rows=new Float32Array(height);
  for(let y=0;y<height;y++){
    for(let x=x0;x<x1;x++){
      const i=(y*width+x)*4;
      if(data[i]+data[i+1]+data[i+2]<405)rows[y]++;
    }
    if(rows[y]<(x1-x0)*.08)rows[y]=0;
  }
  return rows;
}

function motion(a,b,limit){
  let best=-1,shift=0;
  for(let offset=-limit;offset<=limit;offset++){
    let aa=0,bb=0,ab=0,runs=0,inside=false;
    for(let y=limit;y<a.length-limit;y++){
      const left=a[y],right=b[y+offset];
      aa+=left*left;bb+=right*right;ab+=left*right;
      if(left && right){if(!inside)runs++;inside=true;}else inside=false;
    }
    if(runs<4)continue;
    const score=ab/Math.sqrt(aa*bb)-.003*Math.abs(offset);
    if(score>best){best=score;shift=offset;}
  }
  return best>.57?shift:null;
}

export function straightenLines(data,width,height){
  if(width<240||height<240)return false;
  const count=12, step=width/count, limit=Math.ceil(Math.min(width,height)/65);
  const profiles=Array.from({length:count},(_,i)=>rowProfile(data,width,height,Math.floor(i*step),Math.floor((i+1)*step)));
  const offsets=[0];
  // Printed text often stops before the two outer margins.
  const first=profiles.findIndex(rows=>rows.some(Boolean));
  const last=profiles.findLastIndex(rows=>rows.some(Boolean));
  if(first<0||last-first<7)return false;
  for(let i=1;i<count;i++){
    if(i<=first||i>last){offsets.push(offsets[i-1]);continue;}
    const delta=motion(profiles[i-1],profiles[i],limit);
    if(delta===null)return false;
    offsets.push(offsets[i-1]+delta);
  }
  const middle=offsets[Math.floor(count/2)];
  const span=Math.max(...offsets)-Math.min(...offsets);
  if(span<3||span>height*.075)return false;
  const column=new Uint8ClampedArray(height*4);
  for(let x=0;x<width;x++){
    const u=(x+.5)/step-.5;
    const i=Math.max(0,Math.min(count-2,Math.floor(u)));
    const shift=offsets[i]+(u-i)*(offsets[i+1]-offsets[i])-middle;
    const margin=Math.max(height*.04,Math.abs(shift)*1.5);
    for(let y=0;y<height;y++){
      // Keep both page edges fixed so strokes cannot slide outside the image.
      const fade=Math.min(1,y/margin,(height-1-y)/margin);
      const sy=y+fade*shift, iy=Math.floor(sy), fraction=sy-iy;
      const start=(iy*width+x)*4,end=iy===height-1?start:start+width*4;
      for(let k=0;k<4;k++)column[4*y+k]=data[start+k]*(1-fraction)+data[end+k]*fraction;
    }
    for(let y=0;y<height;y++){
      const dest=4*(y*width+x);
      for(let k=0;k<4;k++)data[dest+k]=column[y*4+k];
    }
  }
  return true;
}
