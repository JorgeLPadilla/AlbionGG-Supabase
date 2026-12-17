import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CONTENT_LABEL, CONTENT_TYPES, SLOT_LABEL, itemImage } from '../lib/albion';
import { useAuth } from '../lib/auth';
import { errorText, supabase } from '../lib/supabase';

const PREVIEW_SLOTS = ['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape'];

export default function BuildList({ mode }) {
  const { user } = useAuth();
  const [builds, setBuilds] = useState(null);
  const [error, setError] = useState('');
  const [content, setContent] = useState('');

  useEffect(() => {
    let cancelled = false;
    setBuilds(null);
    let query = supabase
      .from('builds')
      // "!build_items_build_id_fkey": hay dos caminos de builds a build_items (directo y vía
      // build_spells) y PostgREST necesita saber cuál usar.
      .select(
        'id, name, content_type, is_public, updated_at, profiles (username), ' +
          'build_items!build_items_build_id_fkey (slot, item_id, enchantment)',
      )
      .order('updated_at', { ascending: false })
      .limit(100);
    query = mode === 'mine' ? query.eq('owner_id', user.id) : query.eq('is_public', true);
    if (content) query = query.eq('content_type', content);
    query.then(({ data, error: err }) => {
      if (cancelled) return;
      if (err) setError(errorText(err));
      else setBuilds(data);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, user, content]);

  return (
    <main className="page">
      <div className="page-head">
        <h1>{mode === 'mine' ? 'Mis builds' : 'Builds públicas'}</h1>
        <select value={content} onChange={(e) => setContent(e.target.value)}>
          <option value="">Todo el contenido</option>
          {CONTENT_TYPES.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </div>

      {error && <p className="error">{error}</p>}
      {!builds && !error && <p className="muted">Cargando…</p>}
      {builds?.length === 0 && (
        <p className="muted">
          {mode === 'mine' ? (
            <>Aún no tienes builds. <Link to="/builds/nueva">Crea la primera</Link>.</>
          ) : (
            'Todavía nadie ha publicado builds.'
          )}
        </p>
      )}

      <div className="build-grid">
        {builds?.map((b) => {
          const bySlot = Object.fromEntries(b.build_items.map((i) => [i.slot, i]));
          return (
            <Link key={b.id} to={`/builds/${b.id}`} className="card build-card">
              <div className="build-card-icons">
                {PREVIEW_SLOTS.map((slot) =>
                  bySlot[slot] ? (
                    <img
                      key={slot}
                      src={itemImage(bySlot[slot].item_id, bySlot[slot].enchantment, 64)}
                      alt={SLOT_LABEL[slot]}
                      loading="lazy"
                    />
                  ) : (
                    <span key={slot} className="empty-icon" />
                  ),
                )}
              </div>
              <strong>{b.name}</strong>
              <span className="muted small">
                {CONTENT_LABEL[b.content_type]}
                {mode === 'public' && b.profiles?.username && ` · ${b.profiles.username}`}
                {mode === 'mine' && (b.is_public ? ' · pública' : ' · privada')}
              </span>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
