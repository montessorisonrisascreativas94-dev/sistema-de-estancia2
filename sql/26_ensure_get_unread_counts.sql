-- ============================================================
-- 26_ensure_get_unread_counts.sql
-- Asegura que la RPC get_unread_counts() exista en la BD desplegada.
-- Sin esta función, los paneles consultan
-- /rest/v1/rpc/get_unread_counts y reciben 404 (PGRST116).
-- Devuelve {"total": n, "<sender_id>": n, ...}.
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_unread_counts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_result  jsonb := '{}'::jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN '{"total": 0}'::jsonb;
  END IF;

  SELECT jsonb_object_agg(m.sender_id, m.count)
  INTO v_result
  FROM (
    SELECT m.sender_id, count(*) AS count
    FROM public.messages m
    JOIN public.conversation_participants cp
      ON cp.conversation_id = m.conversation_id
     AND cp.user_id = v_user_id
    WHERE m.sender_id <> v_user_id
      AND (m.is_read IS NULL OR m.is_read = false)
    GROUP BY m.sender_id
  ) m;

  v_result := COALESCE(v_result, '{}'::jsonb);
  v_result := jsonb_set(
    v_result,
    '{total}',
    to_jsonb(COALESCE((
      SELECT sum(value::bigint)
      FROM jsonb_each_text(v_result)
      WHERE key <> 'total'
    ), 0))
  );
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_unread_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_unread_counts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_unread_counts() TO anon;

NOTIFY pgrst, 'reload schema';
