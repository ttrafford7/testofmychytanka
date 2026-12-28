import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {EventEmitter} from 'node:events';
import {application} from './server.mjs';
const file=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=','base64');
const sample={id:'cs-010',lang:'cs',p:[[['a{Ahoj}!','a{Привіт}!']]],w:{a:['ahoj','привіт','hi','a1 interjection']}};
async function run({key='mock-key-test',bytes=file,code=200,raw=JSON.stringify(sample),url='/api/read',method='POST',site='same-origin'}={}){
 const req=Object.assign(Readable.from([bytes]),{headers:{'x-chytanka':'page','sec-fetch-site':site,'content-type':'image/png'},url,method});
 const res=Object.assign(new EventEmitter(),{writeHead(n){this.code=n},end(text){this.data=text}});
 const handle=application({apiKey:key,request:async(u,opt)=>{
  const o=JSON.parse(opt.body);assert.equal(opt.headers['x-goog-api-key'],key);assert.equal(o.store,false);assert.equal(o.input[1].data,bytes.toString('base64'));assert(o.input[0].text.includes('sheet'));
  return new Response(JSON.stringify({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:raw}]}]}),{status:code})
 }});
 await handle(req,res);assert(!res.data.includes('mock-key-test'));return res
}
test('image and mock Gemini response',async()=>assert.deepEqual(JSON.parse((await run()).data),sample));
test('no key, wrong file, cross-site, quota, invalid output',async()=>{
 for(const [args,expected] of [[{key:''},503],[{bytes:Buffer.from('x')},415],[{site:'cross-site'},403],[{code:429},429],[{raw:'{"p":'},422],[{raw:'{}'},422]])assert.equal((await run(args)).code,expected)
});
test('private files not served',async()=>{
 assert.equal((await run({method:'GET',url:'/prompt.txt'})).code,404);
 const a=await run({method:'GET',url:'/'});assert(a.data.includes('id="camera"'));assert(a.data.includes('"index":{"cs":{},"en":{}}'));
});
