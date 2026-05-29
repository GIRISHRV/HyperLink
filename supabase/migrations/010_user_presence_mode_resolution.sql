-- 010_user_presence_mode_resolution.sql
-- Add user-based presence tracking and secure peer presence resolution helpers.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS presence_mode TEXT NOT NULL DEFAULT 'idle'
    CHECK (presence_mode IN ('idle', 'send', 'receive', 'busy')),
  ADD COLUMN IF NOT EXISTS presence_updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS presence_session_id UUID;

CREATE INDEX IF NOT EXISTS user_profiles_presence_mode_idx
  ON public.user_profiles(presence_mode);

CREATE INDEX IF NOT EXISTS user_profiles_presence_updated_at_idx
  ON public.user_profiles(presence_updated_at DESC);

CREATE INDEX IF NOT EXISTS user_profiles_presence_session_id_idx
  ON public.user_profiles(presence_session_id);

REVOKE UPDATE ON public.user_profiles FROM authenticated;
GRANT UPDATE (
  display_name,
  avatar_icon,
  avatar_color,
  active_peer_id,
  presence_mode,
  presence_updated_at,
  presence_session_id
) ON public.user_profiles TO authenticated;

CREATE OR REPLACE VIEW public.peer_discovery AS
SELECT
  user_id,
  active_peer_id,
  presence_mode,
  presence_updated_at,
  presence_session_id
FROM public.user_profiles
WHERE active_peer_id IS NOT NULL;

GRANT SELECT ON public.peer_discovery TO authenticated;

CREATE OR REPLACE FUNCTION public.get_peer_presence(p_user_id UUID)
RETURNS TABLE(
  user_id UUID,
  active_peer_id TEXT,
  presence_mode TEXT,
  presence_updated_at TIMESTAMPTZ,
  presence_session_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    up.user_id,
    up.active_peer_id,
    up.presence_mode,
    up.presence_updated_at,
    up.presence_session_id
  FROM public.user_profiles up
  WHERE up.user_id = p_user_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_peer_presence(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_peer_presence(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.resolve_peer_presence_by_peer_id(p_peer_id TEXT)
RETURNS TABLE(
  user_id UUID,
  active_peer_id TEXT,
  presence_mode TEXT,
  presence_updated_at TIMESTAMPTZ,
  presence_session_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    up.user_id,
    up.active_peer_id,
    up.presence_mode,
    up.presence_updated_at,
    up.presence_session_id
  FROM public.user_profiles up
  WHERE up.active_peer_id = p_peer_id
  ORDER BY up.presence_updated_at DESC NULLS LAST
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_peer_presence_by_peer_id(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_peer_presence_by_peer_id(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_presence_if_session(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  UPDATE public.user_profiles
  SET
    active_peer_id = NULL,
    presence_mode = 'idle',
    presence_updated_at = NOW(),
    presence_session_id = NULL
  WHERE user_id = auth.uid()
    AND presence_session_id = p_session_id;

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  RETURN updated_rows > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_presence_if_session(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_presence_if_session(UUID) TO authenticated;
