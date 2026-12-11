import test from 'node:test';
import assert from 'node:assert/strict';
import { frame, validQuad, rectify, cleanLight } from '../geometry.mjs';

test('four corners preserve the whole pixel grid, including the edges', () => {
  const pixels=Uint8ClampedArray.from({length:8*5*4},(_,i)=>i%4===3?255:i);
  const out=rectify(pixels,8,5,frame());
  assert.deepEqual([out.width,out.height],[8,5]);
  assert.deepEqual(out.data,pixels);
});
test('a folded or tiny selection is rejected', () => {
  assert.equal(validQuad([[0,0],[1,1],[1,0],[0,1]]),false);
  assert.equal(validQuad([[0,0],[.001,0],[.001,.001],[0,.001]]),false);
  assert.equal(validQuad([[.1,.1],[.9,.06],[.99,.8],[.14,1]]),true);
});
test('shade correction brightens paper while preserving dark ink and yellow', () => {
  const width=160,height=96,data=new Uint8ClampedArray(width*height*4);
  for (let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const g=140+Math.round(90*x/(width-1));
    data.set(y===45&&x%3===0?[25,25,25,255]:[g,g,g,255],(y*width+x)*4);
  }
  data.set([200,190,70,255],(40*width+80)*4);
  cleanLight(data,width,height);
  assert.ok(data[(25*width+10)*4]>220);
  assert.ok(data[(45*width+9)*4]<70);
  const i=(40*width+80)*4;assert.ok(data[i]-data[i+2]>65);
});
test('narrow binding shadow is removed without erasing the text',()=>{
  const width=640,height=800,data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const shade=Math.min(245,105+x*5);
    const v=y%40<3&&x>7?30:shade;
    data.fill(v,(y*width+x)*4,(y*width+x)*4+3);
  }
  cleanLight(data,width,height);
  assert.ok(data[(20*width+8)*4]>220);
  assert.ok(data[(40*width+10)*4]<75);
});
