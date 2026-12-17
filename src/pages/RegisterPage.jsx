import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2, MailCheck } from 'lucide-react';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { errorText, supabase } from '@/lib/supabase';
import { DiscordButton, OrDivider } from './LoginPage';

export default function RegisterPage() {
  const [form, setForm] = useState({ username: '', email: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (form.password !== form.confirm) return toast.error('Las contraseñas no coinciden');
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: { data: { username: form.username.trim() }, emailRedirectTo: `${window.location.origin}/mis-builds` },
    });
    setBusy(false);
    if (error) return toast.error(errorText(error));
    if (!data.session) setSent(true);
  }

  return (
    <AuthLayout>
      <Card className="!bg-card/50 backdrop-blur-md border-white/[0.08] shadow-2xl">
        {sent ? (
          <CardContent className="p-6 space-y-3 text-center">
            <MailCheck className="h-10 w-10 text-primary mx-auto" />
            <p className="font-semibold">Revisa tu correo</p>
            <p className="text-sm text-muted-foreground">
              Te enviamos un enlace a <span className="text-foreground">{form.email}</span> para confirmar tu cuenta.
            </p>
            <Button variant="outline" asChild className="w-full">
              <Link to="/login">Volver a iniciar sesión</Link>
            </Button>
          </CardContent>
        ) : (
          <>
            <CardHeader>
              <CardTitle>Crear cuenta</CardTitle>
              <CardDescription>Regístrate para guardar tus builds</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="username">Nombre de usuario</Label>
                  <Input id="username" required minLength={3} maxLength={32} value={form.username} onChange={set('username')} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email">Correo</Label>
                  <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Contraseña</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={set('password')}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm">Confirmar contraseña</Label>
                  <Input
                    id="confirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={form.confirm}
                    onChange={set('confirm')}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Crear cuenta
                </Button>
              </form>

              <OrDivider />
              <DiscordButton />

              <p className="mt-4 text-center text-sm text-muted-foreground">
                ¿Ya tienes cuenta?{' '}
                <Link to="/login" className="text-primary hover:underline font-medium">Inicia sesión</Link>
              </p>
            </CardContent>
          </>
        )}
      </Card>
    </AuthLayout>
  );
}
