export const frame = () => [[0,0],[1,0],[1,1],[0,1]];
const clamp = (x,a,b) => Math.max(a, Math.min(b,x));

export function validQuad(points) {
  if (points.length !== 4 || points.some(p => p.length !== 2 || p.some(v => !Number.isFinite(v) || v < 0 || v > 1))) return false;
  return points.every((a,i) => {
    const b=points[(i+1)%4], c=points[(i+2)%4];
    return (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]) > .0008;
  });
}

export function rectify(pixels, sourceWidth, sourceHeight, quad) {
  if (!validQuad(quad)) throw new Error('네 모서리가 겹치지 않도록 맞춰 주세요.');
  const p=quad.map(([x,y])=>[x*(sourceWidth-1),y*(sourceHeight-1)]);
  const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=p;
  const length=(a,b)=>Math.hypot(p[a][0]-p[b][0],p[a][1]-p[b][1]);
  const width=Math.max(2,Math.round(Math.max(length(1,0),length(2,3)))+1);
  const height=Math.max(2,Math.round(Math.max(length(3,0),length(2,1)))+1);
  // Inverse projective map from the unit rectangle to the selected source plane.
  const dx1=x1-x2, dx2=x3-x2, dy1=y1-y2, dy2=y3-y2;
  const sx=x0-x1+x2-x3, sy=y0-y1+y2-y3, det=dx1*dy2-dx2*dy1;
  const g=(sx*dy2-dx2*sy)/det, h=(dx1*sy-sx*dy1)/det;
  const a=x1-x0+g*x1,b=x3-x0+h*x3,c=y1-y0+g*y1,d=y3-y0+h*y3;
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) {
    const v=y/(height-1), baseX=b*v+x0,baseY=d*v+y0,baseD=h*v+1;
    for(let x=0;x<width;x++){
      const u=x/(width-1),den=g*u+baseD;
      const px=clamp((a*u+baseX)/den,0,sourceWidth-1),py=clamp((c*u+baseY)/den,0,sourceHeight-1);
      const ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy;
      const tl=4*(iy*sourceWidth+ix),tr=ix+1<sourceWidth?tl+4:tl;
      const bl=iy+1<sourceHeight?tl+4*sourceWidth:tl,br=bl+(tr-tl),out=4*(y*width+x);
      for(let k=0;k<3;k++) data[out+k]=(1-fy)*((1-fx)*pixels[tl+k]+fx*pixels[tr+k])+fy*((1-fx)*pixels[bl+k]+fx*pixels[br+k]);
      data[out+3]=255;
    }
  }
  return {data,width,height};
}

function bindingProfile(data,width,height){
  const edge=Math.floor(width*.14);
  const light=new Float32Array(width).fill(255);
  const bins=new Uint32Array(256);
  for(let x=0;x<edge;x++)for(const col of [x,width-1-x]){
    bins.fill(0);
    for(let y=0;y<height;y+=3){
      const i=4*(y*width+col);
      bins[(77*data[i]+150*data[i+1]+29*data[i+2])>>8]++;
    }
    let n=0,value=0;
    while(value<255&&(n+=bins[value])<height*.86/3)value++;
    light[col]=Math.max(90,value);
  }
  // Smooth away narrow vertical ink strokes before estimating the paper.
  const smooth=light.slice();
  const radius=Math.max(2,Math.round(width/640));
  for(let x=0;x<edge;x++)for(const col of [x,width-1-x]){
    let sum=0;
    for(let k=-radius;k<=radius;k++)sum+=light[clamp(col+k,0,width-1)];
    smooth[col]=sum/(2*radius+1);
  }
  return smooth;
}

// Estimate paper brightness from the upper quantile in surrounding tiles.
// A single luminance gain keeps marker and pen colours distinct.
export function cleanLight(data,width,height) {
  const binding=bindingProfile(data,width,height);
  const side=clamp(Math.round(Math.min(width,height)/10),24,110);
  const nx=Math.ceil(width/side),ny=Math.ceil(height/side);
  const light=new Float32Array(nx*ny),bins=new Uint32Array(256);
  for(let ty=0;ty<ny;ty++) for(let tx=0;tx<nx;tx++){
    bins.fill(0); let n=0;
    for(let y=ty*side;y<Math.min(height,(ty+1)*side);y+=2)
      for(let x=tx*side;x<Math.min(width,(tx+1)*side);x+=2){
        const i=4*(y*width+x);bins[(77*data[i]+150*data[i+1]+29*data[i+2])>>8]++;n++;
      }
    let accum=0, value=0;
    for(;value<255;value++) {accum+=bins[value];if(accum>=n*.86)break;}
    light[ty*nx+tx]=Math.max(75,value);
  }
  for(let y=0;y<height;y++){
    const sy=clamp((y+.5)/side-.5,0,ny-1),iy=Math.floor(sy),fy=sy-iy,jy=Math.min(iy+1,ny-1);
    for(let x=0;x<width;x++){
      const sx=clamp((x+.5)/side-.5,0,nx-1),ix=Math.floor(sx),fx=sx-ix,jx=Math.min(ix+1,nx-1);
      const bg=(1-fy)*((1-fx)*light[iy*nx+ix]+fx*light[iy*nx+jx])+fy*((1-fx)*light[jy*nx+ix]+fx*light[jy*nx+jx]);
      const i=4*(y*width+x),gain=247/Math.min(bg,binding[x]+3);
      for(let k=0;k<3;k++) data[i+k]=(data[i+k]*gain-128)*1.08+128;
    }
  }
}
