import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { isConfigured } from './lib/supabase';
import { AuthLayout } from './components/layout/AuthLayout';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { startPwa } from './lib/pwa';
import './index.css';

startPwa();

function MissingConfig() {
  return (
    <AuthLayout>
      <Card className="!bg-card/50 backdrop-blur-md border-white/[0.08] shadow-2xl">
        <CardHeader>
          <CardTitle>Falta configurar Supabase</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Copia <code className="text-foreground">.env.example</code> como{' '}
          <code className="text-foreground">.env</code>, pon la URL y la llave pública de tu proyecto y
          reinicia <code className="text-foreground">npm run dev</code>.
        </CardContent>
      </Card>
    </AuthLayout>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isConfigured ? (
      <BrowserRouter>
        <App />
      </BrowserRouter>
    ) : (
      <MissingConfig />
    )}
  </StrictMode>,
);
