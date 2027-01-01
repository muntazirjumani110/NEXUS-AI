import base from '../vite.config.js'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import {execFile} from 'node:child_process'
const key=process.env.LOCAL_FACE_SESSION
delete process.env.LOCAL_FACE_SESSION
if(!key)throw Error('Launch with Step183/START.cmd')
const origin='http://localhost:5173'
let ticket=randomBytes(32).toString('hex')
const session=randomBytes(32).toString('hex')
const local={
 name:'nexus-local-session',enforce:'pre',
 transform(code,id){
   if(!id.endsWith('/src/FaceAttendance.jsx'))return
   const out=code.replace(/const adminKey=useRef\(null\);[\s\S]*?function selectEnrollment\(/,
    "function authHeaders(){if(!isAdmin)throw Error('Admin required');return {'X-Local-Face':'1'}}\n  function selectEnrollment(")
    .replace(/<label[^>]*>Face admin key[^]*?<\/label>/i,'')
   if(out.includes('adminKey')||!out.includes('X-Local-Face'))throw Error('Requires Step 18 Classic')
   return out
 },
 configureServer(server){
   server.httpServer.once('listening',()=>execFile('rundll32.exe',['url.dll,FileProtocolHandler',origin+'/#unlock-'+ticket],()=>{}))
   server.middlewares.use((req,res,next)=>{
     const h=req.headers
     const deny=()=>{res.statusCode=403;res.end('Restart Step183 and use the browser opened by START.cmd')}
     if(req.url==='/local-session'){
       if(h.host!=='localhost:5173'||h.origin!==origin||req.method!=='POST'||!ticket||h['x-unlock']!==ticket)return deny()
       ticket=null
       res.setHeader('Set-Cookie','nx183='+session+'; HttpOnly; SameSite=Strict; Path=/api')
       res.statusCode=204;return res.end()
     }
     delete h['x-face-admin']
     if(h['x-local-face']){
       if(h.host!=='localhost:5173'||h['sec-fetch-site']!=='same-origin'||(h.origin&&h.origin!==origin)||
          !h.cookie?.split(/; */).includes('nx183='+session)||
          !/^\/api\/(walk\/|face\/enroll)/.test(req.url))return deny()
       h['x-face-admin']=key
       delete h.cookie
     }
     next()
   })
 },
 transformIndexHtml(){
   return [{tag:'script',injectTo:'head-prepend',children:`
    if(location.hash.startsWith('#unlock-')){
      const t=location.hash.slice(8);history.replaceState(null,'','/');
      fetch('/local-session',{method:'POST',headers:{'X-Unlock':t}}).then(r=>{
        if(!r.ok)alert('Restart Step183 to unlock this browser.')
      })
    }`}]
 }
}
export default {...base,plugins:[local,...base.plugins],resolve:{alias:[{find:/^\.\/Walk$/,replacement:fileURLToPath(new URL('./Walk182.jsx',import.meta.url))}]}}
