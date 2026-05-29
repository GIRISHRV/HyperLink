-- Receive requests allow a sender to nudge a saved peer to open Receive mode.

CREATE TABLE IF NOT EXISTS public.receive_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  message TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes'),
  CONSTRAINT receive_requests_not_self CHECK (requester_user_id <> target_user_id)
);

CREATE INDEX IF NOT EXISTS receive_requests_target_pending_idx
  ON public.receive_requests(target_user_id, requested_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS receive_requests_requester_idx
  ON public.receive_requests(requester_user_id, requested_at DESC);

ALTER TABLE public.receive_requests ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'receive_requests' AND policyname = 'Users can view related receive requests'
  ) THEN
    CREATE POLICY "Users can view related receive requests"
      ON public.receive_requests FOR SELECT
      USING (auth.uid() = requester_user_id OR auth.uid() = target_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'receive_requests' AND policyname = 'Users can insert receive requests as requester'
  ) THEN
    CREATE POLICY "Users can insert receive requests as requester"
      ON public.receive_requests FOR INSERT
      WITH CHECK (auth.uid() = requester_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'receive_requests' AND policyname = 'Targets can update pending receive requests'
  ) THEN
    CREATE POLICY "Targets can update pending receive requests"
      ON public.receive_requests FOR UPDATE
      USING (auth.uid() = target_user_id)
      WITH CHECK (auth.uid() = target_user_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_receive_request(
  p_target_user_id UUID,
  p_message TEXT DEFAULT NULL
)
RETURNS TABLE(
  request_id UUID,
  target_user_id UUID,
  requested_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_request_id UUID;
  existing_requested_at TIMESTAMPTZ;
  existing_expires_at TIMESTAMPTZ;
BEGIN
  SELECT rr.id, rr.requested_at, rr.expires_at
  INTO existing_request_id, existing_requested_at, existing_expires_at
  FROM public.receive_requests rr
  WHERE rr.requester_user_id = auth.uid()
    AND rr.target_user_id = p_target_user_id
    AND rr.status = 'pending'
    AND rr.expires_at > NOW()
  ORDER BY rr.requested_at DESC
  LIMIT 1;

  IF existing_request_id IS NOT NULL THEN
    RETURN QUERY
    SELECT existing_request_id, p_target_user_id, existing_requested_at, existing_expires_at;
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO public.receive_requests (
    requester_user_id,
    target_user_id,
    status,
    message,
    requested_at,
    expires_at
  )
  VALUES (
    auth.uid(),
    p_target_user_id,
    'pending',
    NULLIF(TRIM(p_message), ''),
    NOW(),
    NOW() + INTERVAL '10 minutes'
  )
  RETURNING
    public.receive_requests.id AS request_id,
    public.receive_requests.target_user_id AS target_user_id,
    public.receive_requests.requested_at AS requested_at,
    public.receive_requests.expires_at AS expires_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_receive_request(
  p_request_id UUID,
  p_accept BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  UPDATE public.receive_requests
  SET
    status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
    responded_at = NOW()
  WHERE id = p_request_id
    AND target_user_id = auth.uid()
    AND status = 'pending'
    AND expires_at > NOW();

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  RETURN updated_rows > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pending_receive_requests()
RETURNS TABLE(
  id UUID,
  requester_user_id UUID,
  requester_display_name TEXT,
  message TEXT,
  requested_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    rr.id,
    rr.requester_user_id,
    COALESCE(NULLIF(TRIM(up.display_name), ''), 'Unknown sender') AS requester_display_name,
    rr.message,
    rr.requested_at,
    rr.expires_at
  FROM public.receive_requests rr
  LEFT JOIN public.user_profiles up ON up.user_id = rr.requester_user_id
  WHERE rr.target_user_id = auth.uid()
    AND rr.status = 'pending'
    AND rr.expires_at > NOW()
  ORDER BY rr.requested_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_receive_requests()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  UPDATE public.receive_requests
  SET status = 'expired', responded_at = NOW()
  WHERE status = 'pending'
    AND expires_at <= NOW();

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  RETURN updated_rows;
END;
$$;

REVOKE ALL ON TABLE public.receive_requests FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.receive_requests TO authenticated;

REVOKE ALL ON FUNCTION public.create_receive_request(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.respond_receive_request(UUID, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_pending_receive_requests() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_expired_receive_requests() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_receive_request(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_receive_request(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_receive_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_receive_requests() TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'receive_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.receive_requests;
  END IF;
END $$;
