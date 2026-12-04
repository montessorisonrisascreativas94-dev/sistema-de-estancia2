-- FIX_quitar_maestra_aula_rls.sql
-- Corrige el caso: "quitar maestra del aula" no se aplica (RLS/rol) y la maestra reaparece.
-- Causa típica: política de classrooms no permite UPDATE al rol actual, o get_my_role()
-- no devuelve 'directora'/'asistente' para el usuario.
-- Seguro de ejecutar varias veces.

BEGIN;

-- 1) Asegurar que get_my_role() lea el rol real del perfil
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(role, '')
  FROM public.profiles
  WHERE id = auth.uid()
  LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated, anon;

-- 2) Re-crear política de gestión de aulas (incluye encargada por consistencia)
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "classrooms_read"         ON public.classrooms;
DROP POLICY IF EXISTS "classrooms_select"       ON public.classrooms;
DROP POLICY IF EXISTS "classrooms_staff_manage" ON public.classrooms;
DROP POLICY IF EXISTS "classrooms_all"          ON public.classrooms;

CREATE POLICY "classrooms_read" ON public.classrooms
  FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "classrooms_staff_manage" ON public.classrooms
  FOR ALL
  USING (COALESCE(public.get_my_role(), '') IN ('directora','asistente','admin','encargada'))
  WITH CHECK (COALESCE(public.get_my_role(), '') IN ('directora','asistente','admin','encargada'));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.classrooms TO authenticated;

-- 3) Diagnóstico (ejecuta esto y verifica tu rol)
-- SELECT auth.uid() AS mi_uid, public.get_my_role() AS mi_rol;
-- SELECT id, name, level, teacher_id FROM public.classrooms WHERE deleted_at IS NULL ORDER BY name;

COMMIT;
