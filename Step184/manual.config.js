import base from '../vite.config.js'

import {randomBytes} from 'node:crypto'
import {execFile} from 'node:child_process'
const key=process.env.LOCAL_FACE_SESSION
delete process.env.LOCAL_FACE_SESSION
if(!key)throw Error('Launch with Step184/START.cmd')
const origin='http://localhost:5173'
let ticket=randomBytes(32).toString('hex')
const session=randomBytes(32).toString('hex')
const local={
 name:'nexus-local-session',enforce:'pre',
 configureServer(server){
   server.httpServer.once('listening',()=>console.log(origin+'/#unlock-'+ticket))
   server.middlewares.use((req,res,next)=>{
     const h=req.headers
     const deny=()=>{res.statusCode=403;res.end('Restart Step184 and use the browser opened by START.cmd')}
     if(req.url==='/local-session'){
       if(h.host!=='localhost:5173'||h.origin!==origin||req.method!=='POST'||!ticket||h['x-unlock']!==ticket)return deny()
       ticket=null
       res.setHeader('Set-Cookie','nx184='+session+'; HttpOnly; SameSite=Strict; Path=/api')
       res.statusCode=204;return res.end()
     }
     delete h['x-face-admin']
     if(h['x-local-face']){
       if(h.host!=='localhost:5173'||h['sec-fetch-site']!=='same-origin'||(h.origin&&h.origin!==origin)||
          !h.cookie?.split(/; */).includes('nx184='+session)||
          !/^\/api\/(walk\/|face\/enroll)/.test(req.url))return deny()
       h['x-face-admin']=key
       delete h.cookie
     }
     next()
   })
 },
 transformIndexHtml(){
   return [{tag:'script',injectTo:'head-prepend',children:`
    window.nexus184Launch=true;
    if(location.hash.startsWith('#unlock-')){
      const t=location.hash.slice(8);history.replaceState(null,'','/');
      fetch('/local-session',{method:'POST',headers:{'X-Unlock':t}}).then(r=>{
        if(!r.ok)alert('Restart Step184 to unlock this browser.')
      })
    }`}]
 }
}
export default {...base,resolve:{alias:{'./Walk':process.cwd()+'/Step184/Walk182.jsx'}},plugins:[local,...base.plugins]}

