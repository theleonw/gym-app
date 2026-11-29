import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/shared/ui';

interface State {
  error: Error | null;
}

/** Último recurso: si una pantalla falla, el entreno en curso sigue a salvo en IndexedDB. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="safe-top flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">Algo salió mal</h1>
        <p className="text-muted">Tus datos están guardados en el teléfono. Vuelve a intentarlo.</p>
        <pre className="max-w-full overflow-auto rounded-xl bg-surface p-3 text-left text-xs text-muted">{this.state.error.message}</pre>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => this.setState({ error: null })}>
            Reintentar
          </Button>
          <Button
            onClick={() => {
              window.location.hash = '#/';
              window.location.reload();
            }}
          >
            Ir al inicio
          </Button>
        </div>
      </div>
    );
  }
}
