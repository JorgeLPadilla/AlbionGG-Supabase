import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { errorText, supabase } from '../lib/supabase';

export default function Login() {
  const { user } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ email: '', password: '', username: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  if (user) return <Navigate to="/mis-builds" replace />;

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const { email, password, username } = form;
    const { data, error } =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { data: { username: username.trim() }, emailRedirectTo: window.location.origin },
          });
    setBusy(false);
    if (error) return setMessage({ type: 'error', text: errorText(error) });
    if (mode === 'register' && !data.session) {
      setMessage({ type: 'ok', text: 'Cuenta creada. Revisa tu correo y confirma tu cuenta para entrar.' });
    }
  }

  async function discord() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: { redirectTo: window.location.origin },
    });
    if (error) setMessage({ type: 'error', text: errorText(error) });
  }

  return (
    <main className="page narrow">
      <div className="tabs">
        <button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Entrar</button>
        <button className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Crear cuenta</button>
      </div>

      <form className="card form" onSubmit={submit}>
        {mode === 'register' && (
          <label>
            Nombre de usuario
            <input value={form.username} onChange={set('username')} minLength={3} maxLength={32} required />
          </label>
        )}
        <label>
          Correo
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            value={form.password}
            onChange={set('password')}
            minLength={6}
            required
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </label>
        <button className="button" disabled={busy}>
          {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : 'Crear cuenta'}
        </button>
        <button type="button" className="button discord" onClick={discord}>Entrar con Discord</button>
        {message && <p className={message.type === 'error' ? 'error' : 'ok'}>{message.text}</p>}
      </form>
    </main>
  );
}
