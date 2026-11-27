CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(role, '') FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated, anon;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_authenticated_read" ON public.profiles;
CREATE POLICY "profiles_authenticated_read" ON public.profiles
  FOR SELECT TO authenticated USING (auth.role() = 'authenticated');
DROP POLICY IF EXISTS "profiles_self" ON public.profiles;
CREATE POLICY "profiles_self" ON public.profiles
  FOR ALL TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_staff_manage" ON public.profiles;
CREATE POLICY "profiles_staff_manage" ON public.profiles
  FOR ALL TO authenticated
  USING      (COALESCE(public.get_my_role(),'') IN ('directora','asistente','admin'))
  WITH CHECK (COALESCE(public.get_my_role(),'') IN ('directora','asistente','admin'));
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "students_staff_all" ON public.students;
CREATE POLICY "students_staff_all" ON public.students
  FOR ALL TO authenticated
  USING      (COALESCE(public.get_my_role(),'') IN ('directora','asistente','maestra','encargada','admin'))
  WITH CHECK (COALESCE(public.get_my_role(),'') IN ('directora','asistente','maestra','encargada','admin'));
DROP POLICY IF EXISTS "students_padre_select" ON public.students;
CREATE POLICY "students_padre_select" ON public.students
  FOR SELECT TO authenticated
  USING (COALESCE(public.get_my_role(),'') = 'padre' AND parent_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.students TO authenticated;

ALTER TABLE public.student_preregistrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "preregistrations_select_auth" ON public.student_preregistrations;
CREATE POLICY "preregistrations_select_auth" ON public.student_preregistrations
  FOR SELECT TO authenticated USING (true);
GRANT SELECT ON TABLE public.student_preregistrations TO authenticated;

ALTER TABLE public.school_years ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "school_years_read" ON public.school_years;
CREATE POLICY "school_years_read" ON public.school_years
  FOR SELECT TO authenticated USING (true);
GRANT SELECT ON TABLE public.school_years TO authenticated;

NOTIFY pgrst, 'reload schema';
