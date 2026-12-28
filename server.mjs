import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const file=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const page=file('./index.html'),rules=file('./prompt.txt');
const max=12_000_000;
const upstream='https://generativelanguage.googleapis.com/v1beta/interactions';
function imageType(b){
 if(b.length<28)return '';
 if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return 'image/png';
 if(b.subarray(0,3).toString('hex')==='ffd8ff')return 'image/jpeg';
 if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return 'image/webp';
 return '';
}
export function application({apiKey=process.env.GEMINI_API_KEY,model=process.env.GEMINI_MODEL||'gemini-helium',request=fetch}={}){
 let busy=false;
 return async function handler(req,res) {
  const send=(code,v,type='application/json')=>{
   if(res.destroyed)return;
   res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
   res.end(type==='text/html'?v:JSON.stringify(v))
  };
  const error=(code,error)=>send(code,{error});
  const path=req.url.split('?')[0];
  if(req.method==='GET'&&(path==='/'||path==='/index.html'))return send(200,page,'text/html');
  if(req.method!=='POST'||path!=='/api/read')return error(404,'Невідомий запит.');
  if(req.headers['x-chytanka']!=='page'||req.headers['sec-fetch-site']==='cross-site')return error(403,'Відкрий свою читанку й повтори спробу.');
  if(!apiKey)return error(503,'Додай GEMINI_API_KEY у Secrets на сервері. Імпорт готових уривків працює без ключа.');
  if(busy)return error(429,'Сторінка ще опрацьовується. Зачекай.');
  if(Number(req.headers['content-length'])>max)return error(413,'Фото завелике. Максимум 12 МБ.');
  busy=true;
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),175_000);
  res.once('close',()=>abort.abort());
  try{
   const parts=[];let n=0;
   for await (const part of req){
    n+=part.length;
    if(n>max)return error(413,'Фото завелике. Максимум 12 МБ.');
    parts.push(part);
   }
   const b=Buffer.concat(parts),mime=imageType(b);
   if(!mime||mime!==req.headers['content-type'])return error(415,'Вибери фото у форматі JPEG, PNG або WebP.');
   const result=await request(upstream,{method:'POST',signal:abort.signal,headers:{
     'x-goog-api-key':apiKey,'Content-Type':'application/json','Api-Revision':'2026-05-20'
   },body:JSON.stringify({
    model,store:false,
    input:[{type:'text',text:rules},{type:'image',mime_type:mime,data:b.toString('base64')}],
    response_format:{type:'text',mime_type:'application/json'}
   })});
   if(!result.ok){
    if(result.status===429)return error(429,'Ліміт Gemini. Спробуй пізніше або перевір квоту.');
    if([401,403].includes(result.status))return error(502,'Перевір доступ до моделі й ключ у Secrets.');
    return error(502,'Gemini відхилив запит ('+result.status+'). Перевір модель GEMINI_MODEL та доступність API.');
   }
   const ans=await result.json();
   if(ans.status&&ans.status!=='completed')return error(422,'Відповідь неповна. Спробуй менший фрагмент.');
   const out=(ans.steps||[]).filter(s=>s.type==='model_output').flatMap(s=>s.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('');
   let data;
   try{data=JSON.parse(out)}catch{return error(422,'Уривок обірвано або формат пошкоджений. Спробуй одну чітку сторінку.')}
   if(data?.error==='language')return error(422,'Для цього режиму потрібен чеський або англійський текст.');
   if(!data||!['cs','en'].includes(data.lang)||!Array.isArray(data.p)||!data.p.length||data.p.length>600||!data.w||typeof data.w!=='object'||Array.isArray(data.w)||Object.hasOwn(data,'fix')||out.length>1500000)return error(422,'Немає повного тексту і словника. Спробуй чіткіше фото однієї сторінки.');
   delete data.photo;
   send(200,data);
  }catch{error(502,abort.signal.aborted?'Час очікування минув. Спробуй менший уривок.':'Не вдалося отримати відповідь від Gemini.')}
  finally{clearTimeout(timer);busy=false}
 }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const port=Number(process.env.PORT||3000);
 createServer(application()).listen(port,process.env.HOST||(process.env.PORT?'0.0.0.0':'127.0.0.1'),()=>console.log('Читанка · http://localhost:'+port));
}
