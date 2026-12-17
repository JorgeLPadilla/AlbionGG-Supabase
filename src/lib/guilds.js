// Gremios: lectura, administración (funciones de la BD) y un hook con los gremios del usuario.
import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export const GUILD_ROLE_LABEL = { leader: 'Líder', officer: 'Oficial', member: 'Miembro' };
export const GUILD_ROLE_ORDER = { leader: 0, officer: 1, member: 2 };

// Líderes y oficiales crean y editan builds y composiciones del gremio.
export const canManageGuild = (role) => role === 'leader' || role === 'officer';

export const guildLabel = (g) => (g ? (g.tag ? `[${g.tag}] ${g.name}` : g.name) : '');

export const inviteLink = (code) => `${window.location.origin}/unirse/${code}`;

// Gremios del usuario con su rango: [{ id, name, tag, invite_code, my_role }]
export async function fetchMyGuilds(userId) {
  const { data, error } = await supabase
    .from('guild_members')
    .select('role, guilds (id, name, tag, invite_code, owner_id, created_at)')
    .eq('user_id', userId);
  if (error) throw error;
  return data
    .filter((m) => m.guilds)
    .map((m) => ({ ...m.guilds, my_role: m.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Gremio con sus miembros (solo lo ven sus miembros).
export async function fetchGuild(id) {
  const { data, error } = await supabase
    .from('guilds')
    .select('id, name, tag, invite_code, owner_id, created_at, guild_members (user_id, role, joined_at, profiles (username))')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export const createGuild = (name, tag) => rpc('create_guild', { p_name: name, p_tag: tag || null });
export const joinGuild = (code) => rpc('join_guild', { p_code: code });
export const leaveGuild = (guildId) => rpc('leave_guild', { p_guild: guildId });
export const updateGuild = (guildId, name, tag) => rpc('update_guild', { p_guild: guildId, p_name: name, p_tag: tag || null });
export const deleteGuild = (guildId) => rpc('delete_guild', { p_guild: guildId });
export const regenerateCode = (guildId) => rpc('regenerate_guild_code', { p_guild: guildId });
export const setMemberRole = (guildId, userId, role) =>
  rpc('set_guild_member_role', { p_guild: guildId, p_user: userId, p_role: role });
export const removeMember = (guildId, userId) => rpc('remove_guild_member', { p_guild: guildId, p_user: userId });

// Gremios del usuario actual. managed = los que puede administrar (líder u oficial).
export function useMyGuilds() {
  const { user } = useAuth();
  const [guilds, setGuilds] = useState(null);
  useEffect(() => {
    if (!user) return setGuilds([]);
    let cancelled = false;
    fetchMyGuilds(user.id)
      .then((g) => !cancelled && setGuilds(g))
      .catch(() => !cancelled && setGuilds([]));
    return () => {
      cancelled = true;
    };
  }, [user]);
  const list = guilds ?? [];
  return {
    loading: guilds === null,
    guilds: list,
    managed: list.filter((g) => canManageGuild(g.my_role)),
    roleIn: (guildId) => list.find((g) => g.id === guildId)?.my_role ?? null,
  };
}
