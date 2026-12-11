import test from 'node:test';
import assert from 'node:assert/strict';
import { straightenLines } from '../curve.mjs';

const width=640, height=800;
function page(amplitude, rows=12){
  const pixels=new Uint8ClampedArray(width*height*4).fill(255);
  for(let x=10;x<width-10;x++){
    if(x%13<3)continue;
    const shift=Math.round(amplitude*(x/width)**2);
    for(let line=0;line<rows;line++){
      for(let y=50+line*57+shift;y<62+line*57+shift;y++){
        const i=(y*width+x)*4;
        pixels.fill(25,i,i+3);
      }
    }
  }
  return pixels;
}
for(const amplitude of [24,-22])test('straighten curved lines '+amplitude,()=>{
  const data=page(amplitude);
  straightenLines(data,width,height);
  for(let line=0;line<12;line++){
    const tops=[];
    for(let x=25;x<610;x+=10){
      if(x%13<3)continue;
      let y=25+line*57;
      while(y<height&&data[(y*width+x)*4]>120)y++;
      tops.push(y);
    }
    assert.ok(Math.max(...tops)-Math.min(...tops)<=4);
    assert.ok(Math.abs(tops[0]-50-line*57)<12);
  }
});
test('leave flat pages and a lone mark untouched',()=>{
  for(const data of [page(0),page(20,1)]){
    const copy=data.slice();straightenLines(data,width,height);assert.deepEqual(data,copy);
  }
});
