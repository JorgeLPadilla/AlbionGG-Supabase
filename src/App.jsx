import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { supabase } from './lib/supabase';
import BuildList from './pages/BuildList';
import BuildEditor from './pages/BuildEditor';
import Login from './pages/Login';

function Header() {
  const { user } = useAuth();
  return (
    <header className="topbar">
      <Link to="/" className="brand">AlbionGG <span>Builds</span></Link>
      <nav>
        <NavLink to="/" end>Públicas</NavLink>
        {user && <NavLink to="/mis-builds">Mis builds</NavLink>}
        {user && <NavLink to="/builds/nueva" className="button small">+ Nueva build</NavLink>}
        {user ? (
          <button className="link" onClick={() => supabase.auth.signOut()}>Salir</button>
        ) : (
          <NavLink to="/login">Entrar</NavLink>
        )}
      </nav>
    </header>
  );
}

function RequireUser({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="page muted">Cargando…</p>;
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Header />
      <Routes>
        <Route path="/" element={<BuildList mode="public" />} />
        <Route path="/mis-builds" element={<RequireUser><BuildList mode="mine" /></RequireUser>} />
        <Route path="/builds/nueva" element={<RequireUser><BuildEditor /></RequireUser>} />
        <Route path="/builds/:id" element={<BuildEditor />} />
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
