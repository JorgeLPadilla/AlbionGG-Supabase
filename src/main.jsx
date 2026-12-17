import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { isConfigured } from './lib/supabase';
import './styles.css';

function MissingConfig() {
  return (
    <main className="page narrow">
      <h1>Falta configurar Supabase</h1>
      <p>
        Copia <code>.env.example</code> como <code>.env</code>, pon la URL y la llave pública de tu
        proyecto y reinicia <code>npm run dev</code>.
      </p>
    </main>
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
