// Vite development/build configuration: React JSX support aur root URL set karta hai.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// npm run dev aur npm run build dono ye configuration use karte hain.
export default defineConfig({
  plugins: [react()],
  base: '/',
  // Roman Urdu: React /api calls local Python AI server ko forward karega.
  // This proxy is LOCAL DEVELOPMENT ONLY, not a production API.
  server: {fs:{deny:['.env','.env.*','**/*.pem','**/*.crt','**/.git/**','**/private_demo/**','**/*.sqlite*','**/*.enc','**/*.onnx','**/.venv/**']},allowedHosts: ['.trycloudflare.com'], proxy: {'/studio/': {target:'http://127.0.0.1:8017',changeOrigin:true,proxyTimeout:900000,
    bypass(req,res){
      // Only allow Studio from the desktop browser, never through the camera tunnel.
      if(!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin||'') ||
         !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||'')) return false;
    }}, '/api': {target: 'http://127.0.0.1:8000', changeOrigin: true, ws: true}}}
});
