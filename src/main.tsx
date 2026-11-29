import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { bootstrapNative } from '@/native/bootstrap';
import '@/shared/styles/index.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('No se encontró #root');

void bootstrapNative().finally(() => {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
