import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig(({mode}) => {
  const env=loadEnv(mode,process.cwd(),'');
  const target=env.BRIEFREADY_API_PROXY || 'https://briefready-backend-ten.vercel.app';
  return {plugins:[react()],resolve:{alias:{'@':path.resolve(process.cwd(),'src')}},server:{port:5173,proxy:{'/api':{target,changeOrigin:true},'/health':{target,changeOrigin:true}}}};
});
