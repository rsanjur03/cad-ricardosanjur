import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';

const emptyPluginStub = path.resolve(__dirname, './src/shims/empty-plugin.ts');
const emptyCssStub = path.resolve(__dirname, './src/shims/empty.css');

export default defineConfig({
  base: './',
  plugins: [vue()],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      // Stub optional MLightCAD plugins that are not installed in this build
      { find: /^@mlightcad\/cad-(script|agent|onedrive|google-drive)-plugin\/.*\.css$/, replacement: emptyCssStub },
      { find: /^@mlightcad\/cad-(script|agent|onedrive|google-drive)-plugin(\/.*)?$/, replacement: emptyPluginStub }
    ]
  },
  server: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: true
  },
  preview: {
    host: '127.0.0.1',
    port: 5175
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
    chunkSizeWarningLimit: 4000
  }
});
