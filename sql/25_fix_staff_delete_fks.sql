-- ============================================================
-- 25_fix_staff_delete_fks.sql
-- Permite eliminar cuentas de personal aunque existan registros
-- que las referencian (posts, grades, incidents, etc.).
-- Las FK anulables pasan a ON DELETE SET NULL y conservan el
-- historial; las columnas NOT NULL ya usan ON DELETE CASCADE.
-- ============================================================

DO $$
DECLARE
  r RECORD;
  v_cols text;
  v_ref_cols text;
  v_has_not_null boolean;
BEGIN
  FOR r IN
    SELECT c.conname,
           c.conrelid,
           c.confrelid,
           c.conkey,
           c.confkey,
           c.conrelid::regclass AS tbl,
           c.confrelid::regclass AS ref_tbl
    FROM pg_constraint c
    WHERE c.contype = 'f'
      AND c.confrelid = 'public.profiles'::regclass
  LOOP
    SELECT string_agg(a.attname, ', ' ORDER BY k.ord),
           bool_or(a.attnotnull)
      INTO v_cols, v_has_not_null
    FROM unnest(r.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = r.conrelid AND a.attnum = k.attnum;

    IF COALESCE(v_has_not_null, false) = false THEN
      SELECT string_agg(a.attname, ', ' ORDER BY k.ord)
        INTO v_ref_cols
      FROM unnest(r.confkey) WITH ORDINALITY AS k(attnum, ord)
      JOIN pg_attribute a ON a.attrelid = r.confrelid AND a.attnum = k.attnum;

      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
      EXECUTE format(
        'ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES %s (%s) ON DELETE SET NULL',
        r.tbl, r.conname, v_cols, r.ref_tbl, v_ref_cols
      );
    END IF;
  END LOOP;
END $$;
