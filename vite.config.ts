import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Capacitor sirve la app desde https://localhost dentro del WebView: rutas relativas.
  base: './',
  server: {
    host: true, // accesible desde el teléfono en la misma red (live reload)
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    target: 'es2022', // Android System WebView moderno (Chrome 110+)
    sourcemap: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('recharts') || id.includes('d3-')) return 'charts';
          if (id.includes('@supabase')) return 'supabase';
          if (id.includes('@capacitor')) return 'capacitor';
          if (id.includes('react')) return 'react';
          return 'vendor';
        },
      },
    },
  },
});
