import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);

// Si falta el .env, la app muestra un aviso en lugar de romperse.
export const supabase = isConfigured ? createClient(url, key) : null;

// Convierte los errores de Supabase/PostgREST en un texto para mostrar.
export function errorText(error) {
  if (!error) return '';
  return error.message || String(error);
}
