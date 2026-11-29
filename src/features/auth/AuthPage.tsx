import { useState, type FormEvent } from 'react';
import { authRepo } from '@/data/repositories/auth.repo';
import { Button, Icon, Input, useToast } from '@/shared/ui';
import { toAppError } from '@/core/errors/app-error';

type Mode = 'signin' | 'signup' | 'reset';

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const toast = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Escribe un correo válido.');
    if (mode !== 'reset' && password.length < 6) return setError('La contraseña debe tener al menos 6 caracteres.');
    setLoading(true);
    try {
      if (mode === 'signin') {
        await authRepo.signIn(email, password);
      } else if (mode === 'signup') {
        const active = await authRepo.signUp(email, password, name || email.split('@')[0] || '');
        if (!active) setInfo('Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego inicia sesión aquí.');
        else toast.success('¡Cuenta creada!');
      } else {
        await authRepo.resetPassword(email);
        setInfo('Si el correo existe, recibirás un enlace para cambiar la contraseña.');
      }
    } catch (err) {
      setError(toAppError(err).userMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="safe-top safe-bottom mx-auto flex min-h-full max-w-md flex-col justify-center gap-8 px-6 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-accent text-black">
          <Icon name="dumbbell" size={44} strokeWidth={2.5} />
        </div>
        <h1 className="text-3xl font-black">Gym Recomp</h1>
        <p className="text-muted">Entrena con método. Progresa cada semana.</p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-4">
        {mode === 'signup' && <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
        <Input label="Correo" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode !== 'reset' && (
          <Input
            label="Contraseña"
            type="password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        {error && <p className="rounded-2xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
        {info && <p className="rounded-2xl bg-accent/10 p-3 text-sm text-accent">{info}</p>}
        <Button type="submit" size="lg" block loading={loading}>
          {mode === 'signin' ? 'Entrar' : mode === 'signup' ? 'Crear cuenta' : 'Enviar enlace'}
        </Button>
      </form>

      <div className="flex flex-col items-center gap-2 text-sm">
        {mode === 'signin' ? (
          <>
            <button type="button" className="text-accent" onClick={() => setMode('signup')}>¿No tienes cuenta? Regístrate</button>
            <button type="button" className="text-muted" onClick={() => setMode('reset')}>Olvidé mi contraseña</button>
          </>
        ) : (
          <button type="button" className="text-accent" onClick={() => setMode('signin')}>Ya tengo cuenta</button>
        )}
      </div>
    </main>
  );
}
