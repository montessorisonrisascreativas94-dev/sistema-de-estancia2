-- NOTA: este archivo contiene ademas bloques CONSOLIDADOS de los antiguos sql/11-30 (buscar "BLOQUE CONSOLIDADO" al final).
-- ============================================================
-- 01_base.sql — Colegio Montessori Sonrisas Creativas
-- Contenido: sección 1 (LIMPIEZA DE FUNCIONES ANTIGUAS (para evitar conflictos)) + sección 2 (EXTENSIONES REQUERIDAS) + sección 3 (TIPOS PERSONALIZADOS (ENUMs)) + sección 4 (TABLAS (orden por dependencia))
-- ============================================================
-- ============================================================
-- 1. LIMPIEZA DE FUNCIONES ANTIGUAS (para evitar conflictos)
-- ============================================================
DO $$
DECLARE fn record;
BEGIN
  FOR fn IN
    SELECT p.oid, p.proname, n.nspname
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
    AND p.proname IN (
      'financial_summary_month','generate_report_card','close_period',
      'mark_conversation_read','user_is_participant','generate_monthly_charges',
      'get_current_period','get_tasks_for_period','get_posts_for_period',
      'activate_period','get_student_history','is_period_open','get_active_period',
      'get_student_total_debt','is_teacher_of_classroom','is_parent_of_student',
      'is_parent_of_classroom','is_teacher_of_student','get_my_classroom_ids',
      'run_payment_cycle','get_unread_counts','get_dashboard_kpis',
      'get_monthly_financial_report_by_classroom','attendance_last_7_days',
      'find_or_create_private_conversation','get_direct_messages',
      'send_notification','get_my_role','can_access_app','handle_new_user',
      'handle_new_post_teacher_info','update_post_comments_count',
      'update_post_likes_count','handle_student_chat_creation',
      'notify_parent_on_new_charge','create_students_snapshot',
      'create_payments_snapshot','cleanup_old_login_attempts',
      'assign_student_to_classroom','assign_students_bulk','set_updated_at',
      'upload_payment_proof','generate_monthly_charges','calculate_mora',
      'preview_payment_cycle','check_payment_cycle_health',
      'process_door_punch','process_student_punch','approve_payment',
      'delete_payment','waive_payment_mora','reset_payment_to_pending',
      'calc_mora','is_email_under_attack','activate_period',
      'get_posts_for_parent','get_posts_for_period','mark_messages_read',
      'search_students','update_staff_permits_timestamp',
      'update_updated_at_column','convert_preregistration',
      'set_event_time','calculate_nap_duration',
      'generate_invoice_hash','mark_invoice_email_sent',
      'generate_receipt_number','generate_ascii_receipt',
      'trigger_update_ascii_receipt','create_school_year_with_periods',
      'generate_invoice_number','generate_invoice',
      'get_invoice','get_invoices_by_payment','get_invoices_by_student',
      'cancel_invoice','update_product_stock','calculate_order_item_subtotal'
    )
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %I.%I(%s) CASCADE',
      fn.nspname, fn.proname,
      pg_get_function_identity_arguments(fn.oid));
  END LOOP;
END $$;


-- ============================================================
-- 2. EXTENSIONES REQUERIDAS
-- ============================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";


-- ============================================================
-- 3. TIPOS PERSONALIZADOS (ENUMs)
-- ============================================================
DO $$ BEGIN
  CREATE TYPE permit_status AS ENUM ('pending','approved','rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE permit_type AS ENUM ('permission','absence','medical','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE student_status AS ENUM ('preinscrito','admitido','inscrito','activo','retirado','graduado','egresado','reinscrito');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE charge_status AS ENUM ('pending','overdue','paid','cancelled','waived','partial_scholarship','full_scholarship');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE charge_type AS ENUM ('inscripcion','colegiatura','reinscripcion','materiales','uniformes','otro');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payment_plan_type AS ENUM ('monthly', 'semestral', 'anual', 'two_installments');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE product_category AS ENUM ('uniforme', 'libro', 'material', 'otro');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE order_status AS ENUM ('pending', 'paid', 'approved', 'ready', 'delivered', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE event_type AS ENUM (
    'desayuno', 'merienda', 'almuerzo', 'biberon', 'dormir', 'despertar',
    'panal', 'bano', 'temperatura', 'medicamento', 'foto', 'nota'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE diaper_type AS ENUM ('liquido', 'solido', 'ambos');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ============================================================
-- 4. TABLAS (orden por dependencia)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id                  uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email               text UNIQUE,
  name                text,
  matricula           text UNIQUE,
  role                text CHECK (role IN ('directora','maestra','padre','asistente','admin','education_coordinator','encargada')),
  avatar_url          text,
  phone               text,
  bio                 text,
  notes               text,
  access_code         text UNIQUE,
  onesignal_player_id text,
  qr_code             text,
  deleted_at          timestamp with time zone,
  accepted_terms      boolean DEFAULT false,
  accepted_terms_at   timestamp with time zone,
  last_sign_in_at     timestamp with time zone,
  is_active           boolean DEFAULT true,
  salary              numeric DEFAULT 0,
  fiscal_rnc          text,
  fiscal_company_name text,
  fiscal_address      text,
  search_vector       tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(email,'') || ' ' || coalesce(phone,''))
  ) STORED,
  created_at          timestamp with time zone DEFAULT now() NOT NULL
);

-- Defensive: add columns that may have been added by migrations to existing tables
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS access_code text UNIQUE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS onesignal_player_id text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_sign_in_at timestamp with time zone;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS salary numeric DEFAULT 0;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS fiscal_rnc text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS fiscal_company_name text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS fiscal_address text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_temporary_password boolean DEFAULT false;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notification_email text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.classrooms (
  id                bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name              text NOT NULL,
  level             text,
  capacity          integer DEFAULT 20,
  teacher_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_live           boolean DEFAULT false,
  active_period_id  bigint,
  deleted_at        timestamp with time zone,
  created_at        timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.students (
  id                      bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name                    text NOT NULL,
  classroom_id            bigint REFERENCES public.classrooms(id) ON DELETE SET NULL,
  parent_id               uuid REFERENCES public.profiles(id),
  is_active               boolean DEFAULT true,
  avatar_url              text,
  matricula               text,
  age                     integer,
  age_type                text DEFAULT 'anos' CHECK (age_type IN ('anos','meses')),
  schedule                text,
  start_date              date,
  blood_type              text,
  allergies               text,
  authorized_pickup       text,
  authorized_pickup_phone text,
  p1_name                 text, p1_phone text, p1_email text,
  p1_job                  text, p1_address text, p1_emergency_contact text,
  p2_name                 text, p2_phone text, p2_email text,
  p2_job                  text, p2_address text, p2_emergency_contact text,
  monthly_fee             numeric DEFAULT 0,
  prolongado_fee          numeric DEFAULT 0,
  due_day                 integer DEFAULT 5,
  payment_plan            payment_plan_type DEFAULT 'monthly',
  qr_code                 text,
  data_confirmed_at       timestamp with time zone,
  next_data_confirmation_due date,
  deleted_at              timestamp with time zone,
  search_vector           tsvector GENERATED ALWAYS AS (
    to_tsvector('simple',
      coalesce(name,'') || ' ' || coalesce(matricula,'') || ' ' ||
      coalesce(p1_name,'') || ' ' || coalesce(p1_phone,''))
  ) STORED,
  created_at              timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_matricula ON public.students(matricula) WHERE matricula IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.school_years (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name          text NOT NULL UNIQUE,
  start_date    date NOT NULL,
  end_date      date NOT NULL,
  status        text DEFAULT 'active' CHECK (status IN ('active','closed','upcoming')),
  is_current    boolean DEFAULT false,
  deleted_at    timestamp with time zone,
  created_at    timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payment_plans (
  id                  bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  school_year_id      bigint NOT NULL REFERENCES public.school_years(id) ON DELETE CASCADE,
  level               text NOT NULL,
  schedule            text NOT NULL,
  name                text NOT NULL,
  registration_fee    numeric(10,2) NOT NULL DEFAULT 0,
  description         text,
  is_active           boolean DEFAULT true,
  deleted_at          timestamp with time zone,
  created_at          timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.plan_installments (
  id                  bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  payment_plan_id     bigint NOT NULL REFERENCES public.payment_plans(id) ON DELETE CASCADE,
  type                charge_type NOT NULL DEFAULT 'colegiatura',
  month_number        int NOT NULL,
  month_name          text NOT NULL,
  amount              numeric(10,2) NOT NULL,
  due_day             int NOT NULL DEFAULT 5,
  due_month_offset    int NOT NULL DEFAULT 0,
  is_registration     boolean DEFAULT false,
  UNIQUE(payment_plan_id, type, month_number)
);

CREATE TABLE IF NOT EXISTS public.student_enrollments (
  id                    bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id            bigint NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  school_year_id        bigint NOT NULL REFERENCES public.school_years(id) ON DELETE CASCADE,
  classroom_id          bigint REFERENCES public.classrooms(id) ON DELETE SET NULL,
  payment_plan_id       bigint REFERENCES public.payment_plans(id) ON DELETE SET NULL,
  status                student_status NOT NULL DEFAULT 'preinscrito',
  preinscription_date   timestamp with time zone,
  admission_date        timestamp with time zone,
  registration_date     timestamp with time zone,
  notes                 text,
  deleted_at            timestamp with time zone,
  created_at            timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(student_id, school_year_id)
);

CREATE TABLE IF NOT EXISTS public.student_charges (
  id                      bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_enrollment_id   bigint NOT NULL REFERENCES public.student_enrollments(id) ON DELETE CASCADE,
  plan_installment_id     bigint REFERENCES public.plan_installments(id) ON DELETE SET NULL,
  type                    charge_type NOT NULL,
  concept                 text,
  amount                  numeric(10,2) NOT NULL,
  status                  charge_status NOT NULL DEFAULT 'pending',
  due_date                date,
  paid_date               timestamp with time zone,
  notes                   text,
  scholarship_amount      numeric(10,2) DEFAULT 0,
  late_fee_amount         numeric(10,2) DEFAULT 0,
  generated_by            uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  deleted_at              timestamp with time zone,
  created_at              timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.periods (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name            text NOT NULL,
  start_date      date NOT NULL,
  end_date        date NOT NULL,
  status          text DEFAULT 'open' CHECK (status IN ('open','closed')),
  is_active       boolean DEFAULT false,
  classroom_id    bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  school_year_id  bigint REFERENCES public.school_years(id) ON DELETE SET NULL,
  deleted_at      timestamp with time zone,
  created_at      timestamp with time zone DEFAULT now() NOT NULL
);

-- Defensive: add school_year_id to periods if missing (added by migration)
DO $$ BEGIN
  ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_classrooms_active_period'
  ) THEN
    ALTER TABLE public.classrooms
      ADD CONSTRAINT fk_classrooms_active_period
      FOREIGN KEY (active_period_id) REFERENCES public.periods(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.attendance (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id   bigint REFERENCES public.students(id) ON DELETE CASCADE,
  classroom_id bigint REFERENCES public.classrooms(id),
  date         date DEFAULT current_date,
  status       text CHECK (status IN ('present','absent','late','retirado')),
  check_in     timestamp with time zone,
  check_out    timestamp with time zone,
  created_at   timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(student_id, date)
);

CREATE TABLE IF NOT EXISTS public.attendance_requests (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id bigint REFERENCES public.students(id) ON DELETE CASCADE,
  date       date NOT NULL,
  reason     text NOT NULL,
  note       text,
  status     text DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.tasks (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id    bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  teacher_id      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  period_id       bigint REFERENCES public.periods(id) ON DELETE SET NULL,
  title           text NOT NULL,
  description     text,
  due_date        timestamp with time zone,
  file_url        text,
  grading_system  text DEFAULT 'numeric',
  created_at      timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.task_evidences (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  task_id       bigint REFERENCES public.tasks(id) ON DELETE CASCADE,
  student_id    bigint REFERENCES public.students(id) ON DELETE CASCADE,
  parent_id     uuid REFERENCES public.profiles(id),
  file_url      text,
  comment       text,
  status        text DEFAULT 'submitted',
  grade_letter  text CHECK (grade_letter IN ('A','B','C','D')),
  stars         integer CHECK (stars >= 1 AND stars <= 5),
  numeric_score numeric(5,2) CHECK (numeric_score >= 0 AND numeric_score <= 100),
  created_at    timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(task_id, student_id)
);

-- Defensive: add numeric_score to task_evidences if missing (added by migration)
DO $$ BEGIN
  ALTER TABLE public.task_evidences ADD COLUMN IF NOT EXISTS numeric_score numeric(5,2) CHECK (numeric_score >= 0 AND numeric_score <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.posts (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id   bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  teacher_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  period_id      bigint REFERENCES public.periods(id) ON DELETE SET NULL,
  content        text,
  media_url      text,
  media_type     text,
  image_url      text,
  images         text[] DEFAULT '{}',
  title          text,
  teacher_name   text,
  teacher_avatar text,
  likes_count    integer DEFAULT 0,
  comments_count integer DEFAULT 0,
  student_id      bigint REFERENCES public.students(id) ON DELETE CASCADE,
  allow_download  boolean NOT NULL DEFAULT true,
  protect_capture boolean NOT NULL DEFAULT false,
  updated_at     timestamp with time zone DEFAULT now(),
  created_at     timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.comments (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  post_id    bigint REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id    uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name  text,
  content    text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.likes (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  post_id       bigint REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id       uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction_type text DEFAULT 'like',
  created_at    timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  type         text DEFAULT 'direct_message'
               CHECK (type IN ('direct_message','private','classroom','group')),
  classroom_id bigint REFERENCES public.classrooms(id) ON DELETE SET NULL,
  updated_at   timestamp with time zone DEFAULT now(),
  created_at   timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.conversation_participants (
  conversation_id bigint REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id         uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at      timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY(conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  conversation_id bigint REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id       uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  receiver_id     uuid REFERENCES public.profiles(id),
  content         text NOT NULL,
  is_read         boolean DEFAULT false,
  read_at         timestamp with time zone,
  created_at      timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  title      text NOT NULL,
  message    text NOT NULL,
  type       text DEFAULT 'info',
  link       text,
  is_read    boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payments (
  id                    bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id            bigint REFERENCES public.students(id) ON DELETE CASCADE,
  amount                numeric(10,2) NOT NULL,
  concept               text DEFAULT 'Mensualidad',
  status                text DEFAULT 'pending',
  month_paid            text,
  due_date              date,
  paid_date             timestamp with time zone,
  method                text,
  bank                  text,
  reference             text,
  transfer_date         date,
  proof_url             text,
  evidence_url          text,
  notes                 text,
  validated_by          uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_reminder_sent    timestamp with time zone,
  student_charge_id     bigint REFERENCES public.student_charges(id) ON DELETE SET NULL,
  installment_number    integer,
  total_installments    integer,
  exclude_dgii          boolean DEFAULT false,
  deleted_at            timestamp with time zone,
  updated_at            timestamp with time zone DEFAULT now(),
  created_at            timestamp with time zone DEFAULT now() NOT NULL
);

-- Defensive: add columns to payments if missing (added by migrations)
DO $$ BEGIN
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS exclude_dgii boolean DEFAULT false;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS installment_number integer;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS total_installments integer;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS discount_amount numeric(10,2) DEFAULT 0;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) DEFAULT 0;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_unique_student_month
  ON public.payments(student_id, month_paid) WHERE month_paid IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.invoices (
  id                          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  invoice_number              text UNIQUE NOT NULL,
  payment_id                  bigint REFERENCES public.payments(id) ON DELETE SET NULL,
  student_id                  bigint REFERENCES public.students(id) ON DELETE CASCADE,
  student_name                text,
  student_matricula           text,
  classroom_name              text,
  parent_name                 text,
  parent_phone                text,
  concept                     text,
  amount                      numeric(10,2) NOT NULL,
  subtotal                    numeric(10,2) DEFAULT 0,
  tax_amount                  numeric(10,2) DEFAULT 0,
  total                       numeric(10,2) NOT NULL,
  tax_rate                    numeric(5,2) DEFAULT 0,
  currency                    text DEFAULT 'RD$',
  status                      text DEFAULT 'issued' CHECK (status IN ('issued','paid','cancelled','void')),
  payment_method              text,
  payment_date                timestamp with time zone,
  issued_date                 timestamp with time zone DEFAULT now(),
  due_date                    date,
  school_name                 text,
  school_rnc                  text,
  school_address              text,
  school_phone                text,
  school_email                text,
  school_website              text,
  school_logo_url             text,
  issued_by                   uuid REFERENCES public.profiles(id),
  issued_by_name              text,
  notes                       text,
  footer_note                 text,
  terms                       text,
  pdf_url                     text,
  qr_data                     text,
  sha256_hash                 text,
  validation_url              text,
  uuid_folio                  text DEFAULT gen_random_uuid()::text,
  email_sent                  boolean DEFAULT false,
  email_sent_at               timestamp with time zone,
  ncf                         text,
  fiscal_parent_rnc           text,
  fiscal_parent_company_name  text,
  fiscal_parent_address       text,
  ncf_assigned_by             uuid REFERENCES public.profiles(id),
  ncf_assigned_at             timestamp with time zone,
  receipt_number              text,
  payment_reference           text,
  attended_by                 text,
  period                      text,
  next_payment_date           date,
  next_payment_amount         numeric(10,2),
  digital_folio               uuid DEFAULT uuid_generate_v4(),
  fiscal_receipt_url          text,
  ascii_receipt               text,
  created_at                  timestamp with time zone DEFAULT now() NOT NULL,
  updated_at                  timestamp with time zone DEFAULT now()
);

-- Defensive: add columns to invoices if missing (added by migrations)
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS pdf_url text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS qr_data text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS sha256_hash text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS validation_url text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS uuid_folio text DEFAULT gen_random_uuid()::text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS issued_by_name text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS email_sent boolean DEFAULT false;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS email_sent_at timestamp with time zone;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS receipt_number text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS payment_reference text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS attended_by text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS period text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS next_payment_date date;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS next_payment_amount numeric(10,2);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS digital_folio uuid DEFAULT uuid_generate_v4();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS fiscal_receipt_url text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS ascii_receipt text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS ncf text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS fiscal_parent_rnc text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS fiscal_parent_company_name text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS fiscal_parent_address text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS ncf_assigned_by uuid REFERENCES public.profiles(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS ncf_assigned_at timestamp with time zone;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS student_name text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS student_matricula text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS classroom_name text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS parent_name text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS parent_phone text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS concept text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS tax_amount numeric(10,2) DEFAULT 0;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS tax_rate numeric(5,2) DEFAULT 0;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS currency text DEFAULT 'RD$';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS status text DEFAULT 'issued' CHECK (status IN ('issued','paid','cancelled','void'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS payment_date timestamp with time zone;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS issued_date timestamp with time zone DEFAULT now();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS due_date date;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS school_name text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS school_rnc text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS school_address text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS school_phone text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS school_email text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS school_website text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS school_logo_url text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS issued_by uuid REFERENCES public.profiles(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS notes text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS footer_note text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS terms text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS subtotal numeric(10,2) DEFAULT 0;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  invoice_id  bigint NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  concept     text NOT NULL,
  quantity    numeric(10,2) NOT NULL DEFAULT 1,
  unit_price  numeric(10,2) NOT NULL,
  total       numeric(10,2) NOT NULL,
  created_at  timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payment_audit_log (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  payment_id  bigint,
  action      text,
  old_status  text,
  new_status  text,
  changed_by  uuid REFERENCES public.profiles(id),
  changed_at  timestamp with time zone DEFAULT now() NOT NULL,
  details     jsonb DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS public.incidents (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id   bigint REFERENCES public.students(id) ON DELETE CASCADE,
  classroom_id bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  teacher_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  severity     text CHECK (severity IN ('leve','media','alta')),
  status       text DEFAULT 'received'
               CHECK (status IN ('received','review','resolved','archived')),
  description  text,
  reported_at  timestamp with time zone DEFAULT now() NOT NULL,
  created_at   timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.daily_logs (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id   bigint REFERENCES public.students(id) ON DELETE CASCADE,
  classroom_id bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  date         date DEFAULT current_date,
  mood         text, food text, nap text, eating text, sleeping text,
  activities   text, notes text,
  infant_data  jsonb DEFAULT '[]'::jsonb,
  status       text DEFAULT 'published' CHECK (status IN ('draft','published')),
  created_at   timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(student_id, date)
);

CREATE TABLE IF NOT EXISTS public.classroom_gallery (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  image_url    text NOT NULL,
  caption      text,
  date         date DEFAULT current_date,
  created_at   timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.classroom_chat (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  message      text NOT NULL,
  created_at   timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.grades (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id     bigint REFERENCES public.students(id) ON DELETE CASCADE,
  classroom_id   bigint REFERENCES public.classrooms(id),
  period_id      bigint REFERENCES public.periods(id),
  school_year_id bigint REFERENCES public.school_years(id),
  subject        text,
  score          numeric(4,2),
  numeric_score  numeric(5,2) CHECK (numeric_score >= 0 AND numeric_score <= 100),
  teacher_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes          text,
  created_at     timestamp with time zone DEFAULT now() NOT NULL
);

-- Defensive: add columns to grades if missing (added by migrations)
DO $$ BEGIN
  ALTER TABLE public.grades ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.grades ADD COLUMN IF NOT EXISTS numeric_score numeric(5,2) CHECK (numeric_score >= 0 AND numeric_score <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.parent_ratings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id        uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  teacher_id       uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  month            text NOT NULL,
  rating           integer CHECK (rating >= 1 AND rating <= 5),
  comment          text,
  recommendations  text,
  observations     text,
  created_at       timestamp with time zone DEFAULT now(),
  UNIQUE(parent_id, month)
);

CREATE TABLE IF NOT EXISTS public.report_cards (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id      bigint REFERENCES public.students(id) ON DELETE CASCADE,
  classroom_id    bigint REFERENCES public.classrooms(id),
  period_id       bigint REFERENCES public.periods(id),
  school_year_id  bigint REFERENCES public.school_years(id),
  task_avg        numeric(5,2),
  formal_avg      numeric(5,2),
  final_score     numeric(5,2),
  level           text,
  teacher_comment text,
  generated_at    timestamp with time zone DEFAULT now(),
  created_at      timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(student_id, period_id)
);

-- Defensive: add school_year_id to report_cards + widen numeric columns (added by migration)
DO $$ BEGIN
  ALTER TABLE public.report_cards ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.report_cards ALTER COLUMN task_avg TYPE numeric(5,2);
EXCEPTION WHEN undefined_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.report_cards ALTER COLUMN formal_avg TYPE numeric(5,2);
EXCEPTION WHEN undefined_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.report_cards ALTER COLUMN final_score TYPE numeric(5,2);
EXCEPTION WHEN undefined_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.inquiries (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  parent_id    uuid REFERENCES public.profiles(id) NOT NULL,
  student_id   bigint REFERENCES public.students(id),
  subject      text, message text NOT NULL, response text,
  status       text DEFAULT 'pending', priority text DEFAULT 'medium',
  folio        text, attachment_url text,
  updated_at   timestamp with time zone,
  responded_at timestamp with time zone,
  created_at   timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.school_settings (
  id                 int PRIMARY KEY DEFAULT 1,
  phone              text DEFAULT '(829) 803-8424',
  business_hours     text DEFAULT 'Lun-Vie: 7am - 6pm',
  generation_day     int DEFAULT 25,
  due_day            int DEFAULT 5,
  check_in_start     time DEFAULT '07:30:00',
  check_in_end       time DEFAULT '08:30:00',
  check_out_start    time DEFAULT '16:00:00',
  check_out_end      time DEFAULT '17:30:00',
  open_time          time DEFAULT '07:00:00',
  close_time         time DEFAULT '18:00:00',
  work_days          text DEFAULT '["Lun","Mar","Mie","Jue","Vie"]',
  rnc                text,
  school_name        text DEFAULT 'Colegio Montessori Sonrisas Creativas',
  address            text,
  address_line_2     text,
  city               text,
  state              text,
  zip_code           text,
  country            text DEFAULT 'Republica Dominicana',
  email              text,
  website            text,
  logo_url           text,
  tax_rate           numeric(5,2) DEFAULT 0.00,
  currency           text DEFAULT 'RD$',
  invoice_prefix     text DEFAULT 'FAC-',
  invoice_counter    bigint DEFAULT 1,
  footer_note        text DEFAULT 'Gracias por su preferencia',
  terms_conditions   text,
  reenrollment_month int DEFAULT 8,
  updated_at         timestamp with time zone DEFAULT now()
);

INSERT INTO public.school_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Defensive: add columns to school_settings if missing (added by migrations)
DO $$ BEGIN
  ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS city text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS state text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS zip_code text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS address_line_2 text;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS country text DEFAULT 'Republica Dominicana';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS reenrollment_month int DEFAULT 8;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.system_events (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  type         text NOT NULL, payload jsonb,
  status       text DEFAULT 'pending' CHECK (status IN ('pending','processing','completed','failed')),
  processed_at timestamp with time zone,
  created_at   timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.system_errors (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  panel       text,
  user_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  message     text,
  stack       text,
  url         text,
  user_agent  text,
  created_at  timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.terms_acceptance (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id       uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  accepted_at   timestamp with time zone DEFAULT now() NOT NULL,
  terms_version text DEFAULT '1.0' NOT NULL,
  UNIQUE(user_id, terms_version)
);

CREATE TABLE IF NOT EXISTS public.meetings (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  title       text NOT NULL, description text, room_name text NOT NULL,
  start_time  timestamp with time zone,
  type        text DEFAULT 'classroom', target_id bigint,
  host_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status      text DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','ended','cancelled')),
  created_at  timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action     text NOT NULL,
  payload    jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.data_snapshots (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  type        text NOT NULL,
  data        jsonb,
  created_at  timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.login_attempts (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  email      text, ip_hash text, success boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.door_punches (
  id                      bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id              bigint REFERENCES public.students(id) ON DELETE CASCADE,
  staff_id                uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  punch_type              text NOT NULL CHECK (punch_type IN ('check_in','check_out')),
  punched_at              timestamp with time zone DEFAULT now() NOT NULL,
  date                    date DEFAULT current_date NOT NULL,
  parent_notified         boolean DEFAULT false,
  pickup_person_name      text,
  pickup_person_relationship text,
  pickup_verified         boolean DEFAULT false,
  created_at              timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT door_punches_student_type_date UNIQUE (student_id, punch_type, date),
  CONSTRAINT door_punches_staff_type_date   UNIQUE (staff_id, punch_type, date),
  CONSTRAINT door_punches_one_subject CHECK (
    (student_id IS NOT NULL AND staff_id IS NULL) OR
    (student_id IS NULL AND staff_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.staff_permits (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  staff_id    uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  type        permit_type DEFAULT 'permission',
  reason      text NOT NULL,
  start_date  date NOT NULL,
  end_date    date NOT NULL,
  status      permit_status DEFAULT 'pending',
  approved_by uuid REFERENCES public.profiles(id),
  comments    text,
  evidence_url text,
  created_at  timestamp with time zone DEFAULT now(),
  updated_at  timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  code            varchar(50) UNIQUE,
  name            text NOT NULL,
  description     text,
  category        product_category NOT NULL,
  price           numeric(10,2) NOT NULL,
  cost            numeric(10,2),
  itbis_rate      numeric(5,2) DEFAULT 18,
  is_itbis_exempt boolean DEFAULT false,
  unit            varchar(50) DEFAULT 'unidad',
  stock           integer DEFAULT 0,
  image_url       text,
  is_active       boolean DEFAULT true,
  created_by      uuid REFERENCES public.profiles(id),
  updated_by      uuid REFERENCES public.profiles(id),
  deleted_at      timestamp with time zone,
  created_at      timestamp with time zone DEFAULT now() NOT NULL,
  updated_at      timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  parent_id     uuid REFERENCES public.profiles(id) NOT NULL,
  student_id    bigint REFERENCES public.students(id),
  total_amount  numeric(10,2) NOT NULL,
  status        order_status DEFAULT 'pending',
  payment_id    bigint REFERENCES public.payments(id),
  notes         text,
  approved_by   uuid REFERENCES public.profiles(id),
  approved_at   timestamp with time zone,
  delivered_by  uuid REFERENCES public.profiles(id),
  delivered_at  timestamp with time zone,
  deleted_at    timestamp with time zone,
  created_at    timestamp with time zone DEFAULT now() NOT NULL,
  updated_at    timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  order_id       bigint REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id     bigint REFERENCES public.products(id),
  product_name   text NOT NULL,
  product_price  numeric(10,2) NOT NULL,
  quantity       integer NOT NULL DEFAULT 1,
  subtotal       numeric(10,2) NOT NULL,
  created_at     timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  product_id     bigint REFERENCES public.products(id) NOT NULL,
  movement_type  text NOT NULL CHECK (movement_type IN ('in', 'out')),
  quantity       integer NOT NULL,
  reason         text,
  reference_id   bigint,
  reference_type text,
  created_by     uuid REFERENCES public.profiles(id),
  created_at     timestamp with time zone DEFAULT now() NOT NULL
);

-- === Tablas nuevas desde migraciones ===

CREATE TABLE IF NOT EXISTS public.student_preregistrations (
  id                      bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_name            text NOT NULL,
  student_last_name       text,
  birth_date              date,
  gender                  text,
  nationality             text,
  student_photo_url       text,
  school_year_requested   text,
  level_requested         text,
  schedule                text,
  estimated_entry_date    date,
  has_siblings            boolean DEFAULT false,
  sibling_name            text,
  p1_name                 text NOT NULL,
  p1_relationship         text,
  p1_cedula               text,
  p1_birth_date           date,
  p1_phone                text NOT NULL,
  p1_whatsapp             text,
  p1_email                text NOT NULL,
  p1_address              text,
  p1_occupation           text,
  p1_profession           text,
  p1_workplace            text,
  p2_name                 text,
  p2_relationship         text,
  p2_cedula               text,
  p2_birth_date           date,
  p2_phone                text,
  p2_whatsapp             text,
  p2_email                text,
  p2_address              text,
  p2_occupation           text,
  p2_profession           text,
  p2_workplace            text,
  emergency_name          text,
  emergency_relationship  text,
  emergency_cedula        text,
  emergency_phone         text,
  emergency_observations  text,
  authorized_persons      jsonb DEFAULT '[]'::jsonb,
  blood_type              text,
  allergies               text,
  medical_conditions      text,
  medications             text,
  food_restrictions       text,
  medical_notes           text,
  photo_url               text,
  birth_certificate_url   text,
  cedula_front_url        text,
  cedula_back_url         text,
  auth_data_treatment     boolean DEFAULT false,
  auth_correct_info       boolean DEFAULT false,
  auth_contact            boolean DEFAULT false,
  auth_regulations        boolean DEFAULT false,
  digital_signature       text,
  signature_date          timestamp with time zone,
  reference               text,
  comments                text,
  status                  text DEFAULT 'pending' CHECK (status IN ('pending','admitted','rejected','converted')),
  reviewed_at             timestamp with time zone,
  reviewed_by             uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at              timestamp with time zone DEFAULT now() NOT NULL,
  updated_at              timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.classroom_events (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id  bigint NOT NULL REFERENCES public.classrooms(id),
  teacher_id    uuid NOT NULL REFERENCES auth.users(id),
  event_type    event_type NOT NULL,
  event_date    date NOT NULL DEFAULT current_date,
  event_time    timestamp with time zone NOT NULL DEFAULT now(),
  created_at    timestamp with time zone DEFAULT now() NOT NULL,
  updated_at    timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.event_participants (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  event_id    bigint NOT NULL REFERENCES public.classroom_events(id) ON DELETE CASCADE,
  student_id  bigint NOT NULL REFERENCES public.students(id),
  status      varchar(50) NOT NULL DEFAULT 'present',
  notes       text,
  extra_data  jsonb,
  created_at  timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.classroom_routines (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id  bigint NOT NULL REFERENCES public.classrooms(id),
  event_type    event_type NOT NULL,
  priority      int NOT NULL DEFAULT 1,
  is_favorite   boolean DEFAULT true,
  created_at    timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nap_sessions (
  id               bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id       bigint NOT NULL REFERENCES public.students(id),
  classroom_id     bigint NOT NULL REFERENCES public.classrooms(id),
  teacher_id       uuid NOT NULL REFERENCES auth.users(id),
  nap_start        timestamp with time zone DEFAULT now() NOT NULL,
  nap_end          timestamp with time zone,
  duration_minutes int,
  notes            text,
  created_at       timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.teacher_schedules (
  id                bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id      bigint REFERENCES public.classrooms(id) ON DELETE CASCADE NOT NULL,
  event_key         text NOT NULL,
  emoji             text DEFAULT '📌',
  label             text NOT NULL,
  color             text DEFAULT '#94A3B8',
  start_time        time NOT NULL,
  duration          integer DEFAULT 30 CHECK (duration > 0 AND duration <= 480),
  event_type        text DEFAULT 'colectivo' CHECK (event_type IN ('individual','colectivo','automatico')),
  auto              boolean DEFAULT false,
  needs_confirm     boolean DEFAULT false,
  visible_parents   boolean DEFAULT true,
  visible_director  boolean DEFAULT true,
  active_days       integer[] DEFAULT '{1,2,3,4,5,6}',
  is_active         boolean DEFAULT true,
  created_at        timestamp with time zone DEFAULT now() NOT NULL,
  updated_at        timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(classroom_id, event_key)
);

CREATE TABLE IF NOT EXISTS public.schedule_event_logs (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id   bigint REFERENCES public.classrooms(id) ON DELETE CASCADE NOT NULL,
  event_key      text NOT NULL,
  activated_at   timestamp with time zone DEFAULT now() NOT NULL,
  activated_by   uuid REFERENCES public.profiles(id),
  student_count  integer DEFAULT 0,
  metadata       jsonb DEFAULT '{}'::jsonb,
  created_at     timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payment_concepts (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name        text NOT NULL,
  description text,
  amount      numeric(10,2) NOT NULL DEFAULT 0,
  is_active   boolean DEFAULT true,
  created_at  timestamp with time zone DEFAULT now(),
  updated_at  timestamp with time zone DEFAULT now(),
  deleted_at  timestamp with time zone
);

-- Defensive: rename 'active' → 'is_active' if table exists with old column name
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment_concepts' AND column_name = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment_concepts' AND column_name = 'is_active'
  ) THEN
    ALTER TABLE public.payment_concepts RENAME COLUMN active TO is_active;
  END IF;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.caja_sessions (
  id               uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  date             date NOT NULL UNIQUE,
  opening_balance  numeric DEFAULT 0,
  closing_balance  numeric DEFAULT 0,
  status           text DEFAULT 'open' CHECK (status IN ('open','closed')),
  opened_by        uuid REFERENCES public.profiles(id),
  notes            text,
  created_at       timestamp with time zone DEFAULT now(),
  updated_at       timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.accounting_journal (
  id            uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  fecha         date NOT NULL,
  ref           text,
  descripcion   text,
  cuenta_debe   text,
  monto_debe    numeric DEFAULT 0,
  cuenta_haber  text,
  monto_haber   numeric DEFAULT 0,
  tipo          text CHECK (tipo IN ('ingreso','gasto','ajuste')),
  payment_id    bigint REFERENCES public.payments(id),
  created_at    timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_records (
  id           uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id  uuid REFERENCES public.profiles(id),
  period       text NOT NULL,
  gross_salary numeric DEFAULT 0,
  afp          numeric DEFAULT 0,
  ars          numeric DEFAULT 0,
  isr          numeric DEFAULT 0,
  net_salary   numeric DEFAULT 0,
  status       text DEFAULT 'pendiente' CHECK (status IN ('pendiente','pagado','cancelado')),
  notes        text,
  created_at   timestamp with time zone DEFAULT now()
);

-- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
-- CONSOLIDADO DESDE migrations\ (historial) â€” aÃ±adido automÃ¡ticamente
-- Fecha: 2026-09-12 21:41
-- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS pdf_url TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS qr_data TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS sha256_hash TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS validation_url TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS uuid_folio TEXT DEFAULT gen_random_uuid()::text;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS issued_by_name TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS email_sent BOOLEAN DEFAULT FALSE;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS exclude_dgii BOOLEAN DEFAULT false;

CREATE TABLE IF NOT EXISTS public.academic_areas (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  description   text,
  icon          text DEFAULT 'book',
  sort_order    int DEFAULT 1,
  is_active     boolean DEFAULT true,
  created_at    timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.competencies (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  area_id         bigint NOT NULL REFERENCES public.academic_areas(id) ON DELETE CASCADE,
  name            text NOT NULL,
  description     text,
  level_order     int DEFAULT 1,
  is_active       boolean DEFAULT true,
  created_at      timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.competency_scores (
  id              bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id      bigint NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  competency_id   bigint NOT NULL REFERENCES public.competencies(id) ON DELETE CASCADE,
  period_id       bigint NOT NULL REFERENCES public.periods(id) ON DELETE CASCADE,
  school_year_id  bigint NOT NULL REFERENCES public.school_years(id) ON DELETE CASCADE,
  classroom_id    bigint REFERENCES public.classrooms(id),
  stars           integer CHECK (stars >= 1 AND stars <= 5),
  level           text CHECK (level IN ('excelente','bueno','proceso','apoyo')),
  numeric_score   numeric(5,2) CHECK (numeric_score >= 0 AND numeric_score <= 100),
  observation     text,
  evaluated_by    uuid REFERENCES public.profiles(id),
  evaluated_at    timestamp with time zone DEFAULT now(),
  created_at      timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(student_id, competency_id, period_id)
);

ALTER TABLE student_preregistrations ADD COLUMN IF NOT EXISTS p1_cedula_front_url text;

ALTER TABLE student_preregistrations ADD COLUMN IF NOT EXISTS p1_cedula_back_url text;

ALTER TABLE student_preregistrations ADD COLUMN IF NOT EXISTS p2_cedula_front_url text;

ALTER TABLE student_preregistrations ADD COLUMN IF NOT EXISTS p2_cedula_back_url text;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS institution_type text DEFAULT 'estancia';

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS period_model text DEFAULT 'trimestres' CHECK (period_model IN ('trimestres','semestres','mensual','custom'));

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS num_periods int DEFAULT 3;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS min_age integer;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS max_age integer;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS schedule text DEFAULT '8:00-15:00';

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS enrollment_open boolean DEFAULT false;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS reenrollment_open boolean DEFAULT false;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS enrollment_cost numeric(10,2) DEFAULT 0;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS matricula_cost numeric(10,2) DEFAULT 0;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS sibling_discount numeric(5,2) DEFAULT 0;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS closed_at timestamp with time zone;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES public.profiles(id);

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS config jsonb DEFAULT '{}'::jsonb;

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS sort_order int DEFAULT 1;

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS closed_at timestamp with time zone;

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES public.profiles(id);

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS is_blocked boolean DEFAULT false;

ALTER TABLE public.student_enrollments ADD COLUMN IF NOT EXISTS level_at_enrollment text;

ALTER TABLE public.student_enrollments ADD COLUMN IF NOT EXISTS classroom_name_at_enrollment text;

ALTER TABLE public.student_enrollments ADD COLUMN IF NOT EXISTS promoted_from_enrollment_id bigint REFERENCES public.student_enrollments(id);

ALTER TABLE public.student_enrollments ADD COLUMN IF NOT EXISTS promotion_notes text;

CREATE TABLE IF NOT EXISTS public.school_year_processes (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  school_year_id bigint NOT NULL REFERENCES public.school_years(id) ON DELETE CASCADE,
  process_type  text NOT NULL CHECK (process_type IN (
    'config','periods_created','enrollment_open','enrollment_close',
    'reenrollment_open','reenrollment_close','classes_started',
    'period_open','period_close','evaluations_open','evaluations_close',
    'report_cards','promotion','graduation','year_closed','archived',
    'new_year_ready','custom'
  )),
  label         text,
  status        text DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','skipped')),
  executed_at   timestamp with time zone,
  executed_by   uuid REFERENCES public.profiles(id),
  metadata      jsonb DEFAULT '{}'::jsonb,
  created_at    timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.student_promotions (
  id                        bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id                bigint NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  from_school_year_id       bigint NOT NULL REFERENCES public.school_years(id),
  to_school_year_id         bigint NOT NULL REFERENCES public.school_years(id),
  from_enrollment_id        bigint REFERENCES public.student_enrollments(id),
  to_enrollment_id          bigint REFERENCES public.student_enrollments(id),
  from_level                text,
  to_level                  text,
  from_classroom_id         bigint REFERENCES public.classrooms(id),
  to_classroom_id           bigint REFERENCES public.classrooms(id),
  status                    text DEFAULT 'pending' CHECK (status IN ('pending','completed','rejected')),
  promoted_by               uuid REFERENCES public.profiles(id),
  notes                     text,
  created_at                timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.school_year_archive (
  id                bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  school_year_id    bigint NOT NULL REFERENCES public.school_years(id),
  snapshot_type     text NOT NULL CHECK (snapshot_type IN ('summary','students','teachers','classrooms','payments','attendance','grades')),
  data              jsonb NOT NULL,
  created_at        timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  date        date NOT NULL,
  supplier    text,
  concept     text NOT NULL,
  category    text DEFAULT 'General',
  amount      numeric NOT NULL DEFAULT 0,
  ncf         text,
  status      text DEFAULT 'pendiente' CHECK (status IN ('pendiente','pagado','cancelado')),
  paid_date   date,
  created_at  timestamp with time zone DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_invoices (
  id              uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  payroll_id      uuid REFERENCES public.payroll_records(id) ON DELETE CASCADE,
  employee_id     uuid REFERENCES public.profiles(id),
  period          text NOT NULL,
  receipt_number  text NOT NULL UNIQUE,
  gross_salary    numeric DEFAULT 0,
  afp             numeric DEFAULT 0,
  ars             numeric DEFAULT 0,
  isr             numeric DEFAULT 0,
  net_salary      numeric DEFAULT 0,
  afp_patronal    numeric DEFAULT 0,
  ars_patronal    numeric DEFAULT 0,
  status          text DEFAULT 'emitido' CHECK (status IN ('emitido','enviado','anulado')),
  pdf_url         text,
  sent_email      boolean DEFAULT false,
  created_at      timestamp with time zone DEFAULT now()
);

ALTER TABLE public.payroll_records ADD COLUMN IF NOT EXISTS paid_at timestamp with time zone;

ALTER TABLE public.payroll_records ADD COLUMN IF NOT EXISTS afp_patronal numeric DEFAULT 0;

ALTER TABLE public.payroll_records ADD COLUMN IF NOT EXISTS ars_patronal numeric DEFAULT 0;

CREATE TABLE IF NOT EXISTS meeting_attendance (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  meeting_id BIGINT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ,
  duration_seconds INT,
  UNIQUE(meeting_id, user_id)
);

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS period_model text DEFAULT 'trimestres';

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS sort_order int DEFAULT 1;

ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS period_id bigint REFERENCES public.periods(id) ON DELETE SET NULL;

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.daily_logs ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.daily_logs ADD COLUMN IF NOT EXISTS period_id bigint REFERENCES public.periods(id) ON DELETE SET NULL;

ALTER TABLE public.incidents ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.incidents ADD COLUMN IF NOT EXISTS period_id bigint REFERENCES public.periods(id) ON DELETE SET NULL;

ALTER TABLE public.classroom_events ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.nap_sessions ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.nap_sessions ADD COLUMN IF NOT EXISTS period_id bigint REFERENCES public.periods(id) ON DELETE SET NULL;

ALTER TABLE public.task_evidences ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.task_evidences ADD COLUMN IF NOT EXISTS period_id bigint REFERENCES public.periods(id) ON DELETE SET NULL;

ALTER TABLE public.student_enrollments ADD COLUMN IF NOT EXISTS level_at_enrollment text;

CREATE TABLE IF NOT EXISTS public.routine_categories (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  emoji       text NOT NULL DEFAULT '📌',
  color       text NOT NULL DEFAULT '#0B63C7',
  sort_order  integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.routine_events (
  id                 bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  category_id        bigint NOT NULL REFERENCES public.routine_categories(id) ON DELETE CASCADE,
  name               text NOT NULL,
  emoji              text NOT NULL DEFAULT '📌',
  color              text NOT NULL DEFAULT '#0B63C7',
  kind               text NOT NULL DEFAULT 'toggle'
                     CHECK (kind IN ('toggle','quantity','value','temp','comment','photo')),
  value_options      jsonb,
  legacy_key         text,
  is_collective      boolean NOT NULL DEFAULT false,
  is_repeatable      boolean NOT NULL DEFAULT false,
  is_required        boolean NOT NULL DEFAULT false,
  requires_comment   boolean NOT NULL DEFAULT false,
  requires_photo     boolean NOT NULL DEFAULT false,
  requires_quantity  boolean NOT NULL DEFAULT false,
  requires_temp      boolean NOT NULL DEFAULT false,
  requires_time      boolean NOT NULL DEFAULT false,
  visible_parents    boolean NOT NULL DEFAULT true,
  visible_director   boolean NOT NULL DEFAULT true,
  visible_teachers   boolean NOT NULL DEFAULT true,
  notify_parents     boolean NOT NULL DEFAULT false,
  notify_email       boolean NOT NULL DEFAULT false,
  track_stats        boolean NOT NULL DEFAULT true,
  sort_order         integer NOT NULL DEFAULT 0,
  is_active          boolean NOT NULL DEFAULT true,
  created_by         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at         timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (name, category_id)
);

CREATE TABLE IF NOT EXISTS public.classroom_routine_settings (
  id               bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id     bigint NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  event_id         bigint NOT NULL REFERENCES public.routine_events(id) ON DELETE CASCADE,
  is_active        boolean NOT NULL DEFAULT true,
  visible_parents  boolean,   -- NULL = hereda el catálogo
  visible_director boolean,   -- NULL = hereda el catálogo
  is_required      boolean,   -- NULL = hereda el catálogo
  sort_order       integer NOT NULL DEFAULT 0,
  created_at       timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (classroom_id, event_id)
);

CREATE TABLE IF NOT EXISTS public.classroom_schedule_blocks (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id  bigint NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  days          smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6}',  -- 0=Dom ... 6=Sáb
  start_time    time NOT NULL DEFAULT '08:00',
  duration_min  integer NOT NULL DEFAULT 30,
  label         text NOT NULL,
  emoji         text NOT NULL DEFAULT '📌',
  color         text NOT NULL DEFAULT '#0B63C7',
  sort_order    integer NOT NULL DEFAULT 0,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.classroom_schedule_block_events (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  block_id   bigint NOT NULL REFERENCES public.classroom_schedule_blocks(id) ON DELETE CASCADE,
  event_id   bigint NOT NULL REFERENCES public.routine_events(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (block_id, event_id)
);

CREATE TABLE IF NOT EXISTS public.classroom_daily_schedule (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id  bigint NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  schedule_date date NOT NULL DEFAULT CURRENT_DATE,
  events        jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at    timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (classroom_id, schedule_date)
);

ALTER TABLE public.eval_evaluations
  ADD COLUMN IF NOT EXISTS default_areas   integer DEFAULT 5 CHECK (default_areas   >= 1 AND default_areas   <= 10);

ALTER TABLE public.eval_evaluations
  ADD COLUMN IF NOT EXISTS default_modules integer DEFAULT 5 CHECK (default_modules >= 1 AND default_modules <= 10);

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS eval_module_id bigint REFERENCES public.eval_modules(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.eval_boleta_notes (
  id           bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  classroom_id bigint REFERENCES public.classrooms(id) ON DELETE CASCADE,
  student_id   bigint REFERENCES public.students(id)   ON DELETE CASCADE,
  period_id    bigint REFERENCES public.eval_periods(id) ON DELETE CASCADE,
  strengths    text,
  weaknesses   text,
  comment      text,
  created_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz DEFAULT now() NOT NULL,
  updated_at   timestamptz DEFAULT now() NOT NULL,
  UNIQUE (student_id, period_id)
);

CREATE TABLE IF NOT EXISTS public.eval_score_history (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  score_id    bigint REFERENCES public.eval_scores(id) ON DELETE SET NULL,
  module_id   bigint REFERENCES public.eval_modules(id)   ON DELETE SET NULL,
  activity_id bigint REFERENCES public.eval_activities(id) ON DELETE SET NULL,
  student_id  bigint REFERENCES public.students(id) ON DELETE CASCADE,
  action      text NOT NULL CHECK (action IN ('created','updated','deleted')),
  old_value   jsonb,
  new_value   jsonb,
  changed_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz DEFAULT now() NOT NULL
);

ALTER TABLE public.eval_activities
  ADD COLUMN IF NOT EXISTS activity_date date;

ALTER TABLE public.eval_activities
  ADD COLUMN IF NOT EXISTS max_value numeric(7,2) DEFAULT 100
  CHECK (max_value IS NULL OR (max_value > 0 AND max_value <= 100));

ALTER TABLE public.eval_activities
  ADD COLUMN IF NOT EXISTS activity_type text DEFAULT 'actividad'
  CHECK (activity_type IN ('actividad','evaluacion','trabajo','proyecto','otro'));

CREATE TABLE IF NOT EXISTS public.eval_evaluations (
  id                bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  school_year_id    bigint REFERENCES public.school_years(id) ON DELETE CASCADE,
  name              text NOT NULL,
  level             text,
  structure_label   text DEFAULT 'Período Escolar',
  status            text DEFAULT 'draft' CHECK (status IN ('draft','active','closed')),
  created_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz DEFAULT now() NOT NULL,
  updated_at        timestamptz DEFAULT now() NOT NULL,
  deleted_at        timestamptz
);

CREATE TABLE IF NOT EXISTS public.eval_areas (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  evaluation_id bigint REFERENCES public.eval_evaluations(id) ON DELETE CASCADE,
  name          text NOT NULL,
  description   text,
  color         text,
  icon          text,
  sort_order    integer DEFAULT 0,
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz DEFAULT now() NOT NULL,
  deleted_at    timestamptz
);

CREATE TABLE IF NOT EXISTS public.eval_competencies (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  area_id     bigint REFERENCES public.eval_areas(id) ON DELETE CASCADE,
  name        text NOT NULL,
  code        text,
  description text,
  sort_order  integer DEFAULT 0,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz DEFAULT now() NOT NULL,
  deleted_at  timestamptz
);

CREATE TABLE IF NOT EXISTS public.eval_periods (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  evaluation_id bigint REFERENCES public.eval_evaluations(id) ON DELETE CASCADE,
  name          text NOT NULL,
  period_type   text DEFAULT 'periodo' CHECK (period_type IN ('periodo','unidad','bimestre','trimestre','mes','final')),
  start_date    date,
  end_date      date,
  weight        numeric(6,2) DEFAULT 0,
  status        text DEFAULT 'open' CHECK (status IN ('open','closed')),
  sort_order    integer DEFAULT 0,
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz DEFAULT now() NOT NULL,
  updated_at    timestamptz DEFAULT now(),
  deleted_at    timestamptz
);

-- Defensive: updated_at se agregó después de un release; persistir en tablas existentes
ALTER TABLE public.eval_periods ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

CREATE TABLE IF NOT EXISTS public.eval_modules (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  period_id     bigint REFERENCES public.eval_periods(id) ON DELETE CASCADE,
  area_id       bigint REFERENCES public.eval_areas(id) ON DELETE CASCADE,
  competency_id bigint REFERENCES public.eval_competencies(id) ON DELETE SET NULL,
  name          text NOT NULL,
  eval_type     text DEFAULT 'numeric' CHECK (eval_type IN ('numeric','stars','scale','checklist','yesno','rubric')),
  config        jsonb DEFAULT '{}'::jsonb,
  weight        numeric(6,2) DEFAULT 0,
  sort_order    integer DEFAULT 0,
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz DEFAULT now() NOT NULL,
  deleted_at    timestamptz
);

CREATE TABLE IF NOT EXISTS public.eval_activities (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  module_id   bigint REFERENCES public.eval_modules(id) ON DELETE CASCADE,
  name        text NOT NULL,
  description text,
  sort_order  integer DEFAULT 0,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz DEFAULT now() NOT NULL,
  deleted_at  timestamptz
);

CREATE TABLE IF NOT EXISTS public.eval_evidences (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  activity_id bigint REFERENCES public.eval_activities(id) ON DELETE CASCADE,
  student_id  bigint REFERENCES public.students(id) ON DELETE CASCADE,
  file_url    text,
  comment     text,
  status      text DEFAULT 'submitted' CHECK (status IN ('submitted','reviewed')),
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.eval_scores (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  module_id   bigint REFERENCES public.eval_modules(id) ON DELETE CASCADE,
  activity_id bigint REFERENCES public.eval_activities(id) ON DELETE CASCADE,
  student_id  bigint REFERENCES public.students(id) ON DELETE CASCADE,
  value       numeric(7,2),
  stars       numeric(2,1),
  level       text,
  yesno       text CHECK (yesno IN ('si','no') OR yesno IS NULL),
  checklist   jsonb DEFAULT '{}'::jsonb,
  rubric      jsonb DEFAULT '{}'::jsonb,
  observation text,
  evaluated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz DEFAULT now() NOT NULL,
  updated_at  timestamptz DEFAULT now() NOT NULL,
  UNIQUE (activity_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.eval_formulas (
  id            bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  evaluation_id bigint REFERENCES public.eval_evaluations(id) ON DELETE CASCADE,
  name          text NOT NULL,
  parts         jsonb DEFAULT '[]'::jsonb,
  total_percent numeric(6,2) DEFAULT 0,
  is_template   boolean DEFAULT false,
  template_name text,
  level         text,
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz DEFAULT now() NOT NULL,
  deleted_at    timestamptz
);

ALTER TABLE public.eval_evaluations
  ADD COLUMN IF NOT EXISTS activity_labels jsonb DEFAULT '[
    {"name":"Actividad 1","max_value":100},
    {"name":"Actividad 2","max_value":100},
    {"name":"Actividad 3","max_value":100},
    {"name":"Actividad 4","max_value":100},
    {"name":"Actividad 5","max_value":100}
  ]'::jsonb;

ALTER TABLE public.eval_evaluations
  ADD COLUMN IF NOT EXISTS scale_config jsonb DEFAULT '{
    "min": 0,
    "max": 100,
    "levels": [
      {"label":"AD","min":90,"max":100,"color":"#10B981"},
      {"label":"A","min":80,"max":89,"color":"#22C55E"},
      {"label":"B","min":70,"max":79,"color":"#F59E0B"},
      {"label":"C","min":60,"max":69,"color":"#F97316"},
      {"label":"D","min":0,"max":59,"color":"#EF4444"}
    ]
  }'::jsonb;

ALTER TABLE public.eval_areas
  ADD COLUMN IF NOT EXISTS weight numeric(6,2) DEFAULT 0;

ALTER TABLE public.eval_periods
  ADD COLUMN IF NOT EXISTS boletin_sent_at timestamptz;

CREATE TABLE IF NOT EXISTS public.eval_area_notes (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  student_id  bigint REFERENCES public.students(id)   ON DELETE CASCADE,
  period_id   bigint REFERENCES public.eval_periods(id) ON DELETE CASCADE,
  area_id     bigint REFERENCES public.eval_areas(id)   ON DELETE CASCADE,
  observation text,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz DEFAULT now() NOT NULL,
  updated_at  timestamptz DEFAULT now() NOT NULL,
  UNIQUE (student_id, period_id, area_id)
);

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS eval_activity_id bigint REFERENCES public.eval_activities(id) ON DELETE SET NULL;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS is_current boolean DEFAULT false;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone;

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS status text DEFAULT 'active' CHECK (status IN ('active','closed','upcoming'));

ALTER TABLE public.school_years ADD COLUMN IF NOT EXISTS period_model text DEFAULT 'trimestres';

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE SET NULL;

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS status text DEFAULT 'open' CHECK (status IN ('open','closed'));

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT false;

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS start_date date;

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS end_date date;

ALTER TABLE public.periods ADD COLUMN IF NOT EXISTS classroom_id bigint REFERENCES public.classrooms(id) ON DELETE CASCADE;

ALTER TABLE public.classrooms ADD COLUMN IF NOT EXISTS active_period_id bigint REFERENCES public.periods(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.message_attachments (
  id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  message_id  bigint NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  url         text NOT NULL,
  file_name   text,
  file_type   text,            -- 'image', 'video', 'audio', 'document', etc.
  file_size   bigint,          -- bytes
  created_at  timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.message_reactions (
  id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  message_id bigint NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji      text NOT NULL DEFAULT '👍',
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(message_id, user_id)   -- un usuario = un emoji por mensaje
);

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS receipt_number TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS payment_method TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS payment_reference TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS attended_by TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS period TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS next_payment_date DATE;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS next_payment_amount NUMERIC(10, 2);

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS digital_folio UUID DEFAULT uuid_generate_v4();

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS fiscal_receipt_url TEXT;

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS ascii_receipt TEXT;

DO $$ BEGIN
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('directora', 'maestra', 'asistente', 'encargada', 'padre', 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS city text;

ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS state text;

ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS zip_code text;

ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS address_line_2 text;

ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS country text DEFAULT 'República Dominicana';

DO $$ BEGIN
CREATE TYPE  event_type AS ENUM (
  'desayuno',
  'merienda',
  'almuerzo',
  'biberon',
  'dormir',
  'despertar',
  'panal',
  'bano',
  'temperatura',
  'medicamento',
  'foto',
  'nota'
);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
CREATE TYPE  diaper_type AS ENUM (
  'liquido',
  'solido',
  'ambos'
);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- #################################################################
-- BLOQUE CONSOLIDADO DESDE los antiguos sql/11-30
-- (integrado el 2026-10-19; idempotente y re-ejecutable)
-- #################################################################
-- ================================================================
-- SECCIÓN 1 — HELPERS
-- ================================================================
-- (original 14_admision_completa.sql §1) Helper de 3 argumentos.
-- La sobrecarga de 4 argumentos (p_table, p_column, p_type, p_default)
-- causaba ERROR 42725 "function is not unique" al llamarla con 3 args;
-- se elimina justo después y NO se vuelve a crear.
CREATE OR REPLACE FUNCTION public.add_column_if_missing(
  tbl        text,
  col        text,
  definition text
) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format(
    'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS %I %s',
    tbl, col, definition
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'add_column_if_missing(%, %) omitido: %', tbl, col, SQLERRM;
END $$;

-- (original 17_fix_students_prolonged_fee.sql) Quitar la sobrecarga de
-- 4 args si migraciones viejas la crearon (resuelve el 42725).
DO $$
DECLARE
  n4 integer;
BEGIN
  SELECT count(*) INTO n4
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'add_column_if_missing' AND p.pronargs = 4;

  IF n4 > 0 THEN
    EXECUTE 'DROP FUNCTION public.add_column_if_missing(text, text, text, text)';
    RAISE NOTICE 'Eliminada la sobrecarga de 4 args de add_column_if_missing (resuelve 42725)';
  END IF;
END $$;

-- ================================================================
-- SECCIÓN 2 — COLUMNAS
-- ================================================================

-- ----------------------------------------------------------------
-- 2a. students: identidad y contacto            [original 14 §2–§4]
-- ----------------------------------------------------------------
SELECT public.add_column_if_missing('students', 'student_name',          'text');
SELECT public.add_column_if_missing('students', 'student_last_name',     'text');
SELECT public.add_column_if_missing('students', 'birth_date',            'date');
SELECT public.add_column_if_missing('students', 'gender',                'text');
SELECT public.add_column_if_missing('students', 'nationality',           'text');
SELECT public.add_column_if_missing('students', 'birth_place',           'text');
SELECT public.add_column_if_missing('students', 'address',      'text');
SELECT public.add_column_if_missing('students', 'province',     'text');
SELECT public.add_column_if_missing('students', 'municipality', 'text');
SELECT public.add_column_if_missing('students', 'sector',       'text');
-- level_requested conserva el valor crudo del formulario de
-- preinscripción (ej. 'Kínder – Línea Gris'), que NO coincide con
-- classroom.level. Se guarda aparte para auditoría.
SELECT public.add_column_if_missing('students', 'level_requested', 'text');
SELECT public.add_column_if_missing('students', 'suggested_level', 'text');
SELECT public.add_column_if_missing('students', 'observations',    'text');
SELECT public.add_column_if_missing('students', 'pre_registration_id', 'bigint');

-- ----------------------------------------------------------------
-- 2b. students: tutores y emergencia            [original 14 §5–§7]
-- ----------------------------------------------------------------
SELECT public.add_column_if_missing('students', 'p1_relationship', 'text');
SELECT public.add_column_if_missing('students', 'p1_cedula',      'text');
SELECT public.add_column_if_missing('students', 'p1_whatsapp',    'text');
SELECT public.add_column_if_missing('students', 'p1_profession',  'text');
SELECT public.add_column_if_missing('students', 'p1_workplace',   'text');
SELECT public.add_column_if_missing('students', 'p1_occupation',  'text');
SELECT public.add_column_if_missing('students', 'p2_relationship', 'text');
SELECT public.add_column_if_missing('students', 'p2_cedula',      'text');
SELECT public.add_column_if_missing('students', 'p2_whatsapp',    'text');
SELECT public.add_column_if_missing('students', 'p2_profession',  'text');
SELECT public.add_column_if_missing('students', 'p2_workplace',   'text');
SELECT public.add_column_if_missing('students', 'emergency_name',         'text');
SELECT public.add_column_if_missing('students', 'emergency_relationship', 'text');
SELECT public.add_column_if_missing('students', 'emergency_cedula',       'text');
SELECT public.add_column_if_missing('students', 'emergency_phone',        'text');
SELECT public.add_column_if_missing('students', 'authorized_persons',     'jsonb DEFAULT ''[]''::jsonb');

-- ----------------------------------------------------------------
-- 2c. students: salud                          [original 14 §8]
-- ----------------------------------------------------------------
SELECT public.add_column_if_missing('students', 'medications',        'text');
SELECT public.add_column_if_missing('students', 'medical_conditions', 'text');
SELECT public.add_column_if_missing('students', 'disability',         'text');
SELECT public.add_column_if_missing('students', 'food_restrictions',  'text');
SELECT public.add_column_if_missing('students', 'medical_notes',      'text');
SELECT public.add_column_if_missing('students', 'insurance',          'text');
SELECT public.add_column_if_missing('students', 'pediatrician',       'text');
SELECT public.add_column_if_missing('students', 'pediatrician_phone', 'text');
SELECT public.add_column_if_missing('students', 'vaccines_complete',  'boolean DEFAULT false');

-- ----------------------------------------------------------------
-- 2d. students: documentos                     [original 14 §9]
-- ----------------------------------------------------------------
SELECT public.add_column_if_missing('students', 'photo_url',              'text');
SELECT public.add_column_if_missing('students', 'birth_certificate_url',  'text');
SELECT public.add_column_if_missing('students', 'cedula_front_url',       'text');
SELECT public.add_column_if_missing('students', 'cedula_back_url',        'text');
SELECT public.add_column_if_missing('students', 'p1_cedula_front_url',    'text');
SELECT public.add_column_if_missing('students', 'p1_cedula_back_url',     'text');
SELECT public.add_column_if_missing('students', 'p2_cedula_front_url',    'text');
SELECT public.add_column_if_missing('students', 'p2_cedula_back_url',     'text');
SELECT public.add_column_if_missing('students', 'vaccine_card_url',       'text');
SELECT public.add_column_if_missing('students', 'contract_signed_url',    'text');
SELECT public.add_column_if_missing('students', 'digital_signature',      'text');

-- ----------------------------------------------------------------
-- 2e. students: montos y formularios            [original 14 §10 + 17]
-- ----------------------------------------------------------------
SELECT public.add_column_if_missing('students', 'registration_fee', 'numeric(10,2) DEFAULT 0');
SELECT public.add_column_if_missing('students', 'discount',         'numeric(10,2) DEFAULT 0');
SELECT public.add_column_if_missing('students', 'discount_percent', 'numeric(5,2)  DEFAULT 0');

-- (17) Cuota prolongada y año escolar solicitado: sin ellas el INSERT
-- del modal de admisión fallaba con PGRST204 y la admisión no se creaba.
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS prolonged_fee numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS school_year_requested text;

-- ----------------------------------------------------------------
-- 2f. student_preregistrations                  [original 14 §11]
--     Sin reviewer_note el UPDATE a status='admitted' de
--     admitStudent() fallaba y la preinscripción se quedaba en pending.
-- ----------------------------------------------------------------
SELECT public.add_column_if_missing('student_preregistrations', 'reviewer_note', 'text');
SELECT public.add_column_if_missing('student_preregistrations', 'suggested_level',                    'text');
SELECT public.add_column_if_missing('student_preregistrations', 'age_match',                         'boolean DEFAULT true');
SELECT public.add_column_if_missing('student_preregistrations', 'director_authorization_requested', 'boolean DEFAULT false');
SELECT public.add_column_if_missing('student_preregistrations', 'director_authorization_note',      'text');
SELECT public.add_column_if_missing('student_preregistrations', 'director_authorization_approved', 'boolean');
-- Acuse de recibo: la Edge Function prereg-notify marca aquí que ya se
-- notificó al padre, para no reenviar en duplicado.
SELECT public.add_column_if_missing('student_preregistrations', 'ack_sent_at',       'timestamp with time zone');
SELECT public.add_column_if_missing('student_preregistrations', 'ack_email_sent_to','text');
-- Credenciales entregadas al aceptar la admisión.
SELECT public.add_column_if_missing('student_preregistrations', 'admitted_at',        'timestamp with time zone');
SELECT public.add_column_if_missing('student_preregistrations', 'credentials_sent_at','timestamp with time zone');

-- ----------------------------------------------------------------
-- 2g. profiles: login vs notificaciones + contraseña temporal
--     [original 14 §12 + MIGRACIÓN 16]
-- ----------------------------------------------------------------
-- login_email → fijo, @sonrisacreativas.com (es el Auth user)
-- notification_email → el correo personal que dio la familia
SELECT public.add_column_if_missing('profiles', 'notification_email', 'text');
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_temporary_password boolean DEFAULT false;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS notification_email text;
COMMENT ON COLUMN public.profiles.is_temporary_password
  IS 'TRUE cuando el usuario aún usa la contraseña temporal "sonrisa123" y debe cambiarla en su próximo login.';
COMMENT ON COLUMN public.profiles.notification_email
  IS 'Correo personal de la familia donde llegan acuses, cuotas y avisos (distinto del login institucional @sonrisacreativas.com).';

-- ----------------------------------------------------------------
-- 2h. payments: vínculo con el plan de pagos    [original 14 §13]
--     admitStudent() insertaba `payment_plan` (inexistente) y
--     `description` en vez de `concept`.
-- ----------------------------------------------------------------
SELECT public.add_column_if_missing('payments', 'payment_plan_id', 'bigint REFERENCES public.payment_plans(id) ON DELETE SET NULL');
SELECT public.add_column_if_missing('payments', 'description',    'text');

-- ----------------------------------------------------------------
-- 2i. eval_areas: un área por aula              [original 26_eval_areas_por_aula]
--     Las áreas del boletín vivían como lista única por evaluación y
--     cada aula pisaba las de las demás al sincronizar.
--     classroom_id IS NULL = área global heredada (legacy).
-- ----------------------------------------------------------------
ALTER TABLE public.eval_areas
  ADD COLUMN IF NOT EXISTS classroom_id bigint
  REFERENCES public.classrooms(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_eval_areas_eval_classroom
  ON public.eval_areas(evaluation_id, classroom_id);
COMMENT ON COLUMN public.eval_areas.classroom_id IS
  'Aula a la que pertenece el área. NULL = área global legacy (se usa como fallback de las aulas sin áreas propias).';


-- ================================================================
-- SECCIÓN 5 — ACTIVIDADES ESCOLARES UNIFICADAS     [original 23 > 21]
-- ================================================================
-- Unifica en UNA sola tabla los dos esquemas que coexistían:
--   · Esquema 21 (js/shared/school-activities.module.js):
--       activity_date, start_time, end_time, category, color_hex, content,
--       school_year_id, assigned_teacher_id, teacher_notes
--   · Esquema 23 (js/directora/school-center.module.js):
--       code, activity_type, priority, target_audience, scheduled_date,
--       scheduled_time, duration_minutes, location, created_by, assigned_to,
--       starts_at, ends_at, attachments_jsonb, metadata_jsonb
-- Un trigger espejo mantiene activity_date ↔ scheduled_date,
-- start_time ↔ scheduled_time y assigned_teacher_id ↔ assigned_to.
-- Ciclo de vida: draft → scheduled → published → in_progress →
--                completed → archived.
-- Roles: staff crea/edita/cierra; maestra solo lectura de su aula +
--        "registro individual"; padre solo lectura publicada.

SET client_min_messages = WARNING;

-- ----------------------------------------------------------------
-- 5a. Tipos enumerados (sólo si no existen ya)
-- ----------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.activity_status AS ENUM (
    'draft', 'scheduled', 'in_progress', 'completed', 'published'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.activity_category AS ENUM (
    'ciencias', 'educativa', 'arte', 'celebracion',
    'familia', 'recreativa', 'importante', 'general'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------
-- 5b. Tabla principal
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.school_activities (
    id                  BIGSERIAL PRIMARY KEY,
    code                TEXT NOT NULL UNIQUE,
    title               TEXT NOT NULL,
    description         TEXT NOT NULL DEFAULT '',
    activity_type       TEXT NOT NULL DEFAULT 'academica'
        CHECK (activity_type IN (
            'academica','extracurricular','cierre_periodo',
            'evaluacion','reunion_padres','excursion','admin','otra'
        )),
    priority            TEXT NOT NULL DEFAULT 'media'
        CHECK (priority IN ('baja','media','alta','critica')),
    status              TEXT NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('draft','scheduled','published','in_progress','completed','archived')),
    classroom_id        BIGINT REFERENCES public.classrooms(id) ON DELETE SET NULL,
    target_audience     TEXT NOT NULL DEFAULT 'aula'
        CHECK (target_audience IN ('aula','nivel','todo_el_centro','estudiante','staff')),
    scheduled_date      DATE NOT NULL,
    scheduled_time      TIME,
    duration_minutes    INTEGER CHECK (duration_minutes IS NULL OR duration_minutes > 0),
    location            TEXT,
    created_by          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    assigned_to         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_at        TIMESTAMPTZ,
    starts_at           TIMESTAMPTZ,
    ends_at             TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    attachments_jsonb   JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata_jsonb      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------
-- 5c. Reconciliación de columnas (tabla ya creada por el 21)
-- ----------------------------------------------------------------
DO $$
BEGIN
    -- ---- Esquema 21 (módulo compartido) ----
    IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'school_years' AND c.relkind = 'r') THEN
        ALTER TABLE public.school_activities
            ADD COLUMN IF NOT EXISTS school_year_id bigint REFERENCES public.school_years(id) ON DELETE CASCADE;
    ELSE
        ALTER TABLE public.school_activities
            ADD COLUMN IF NOT EXISTS school_year_id bigint;
    END IF;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS activity_date date;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS start_time time;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS end_time time;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS category public.activity_category NOT NULL DEFAULT 'general';
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS color_hex text NOT NULL DEFAULT '#22C55E';
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS content jsonb NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS assigned_teacher_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS teacher_notes text;

    -- ---- Esquema 23 (Centro Escolar / planificación central) ----
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS code text;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS activity_type text NOT NULL DEFAULT 'academica';
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'media';
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS target_audience text NOT NULL DEFAULT 'aula';
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS scheduled_date date;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS scheduled_time time;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS duration_minutes integer;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS location text;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS starts_at timestamptz;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS ends_at timestamptz;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS attachments_jsonb jsonb NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE public.school_activities
        ADD COLUMN IF NOT EXISTS metadata_jsonb jsonb NOT NULL DEFAULT '{}'::jsonb;

    ALTER TABLE public.school_activities ALTER COLUMN description SET DEFAULT '';
END $$;

DO $$ BEGIN
    ALTER TABLE public.school_activities ADD CONSTRAINT school_activities_activity_type_check
        CHECK (activity_type IN (
            'academica','extracurricular','cierre_periodo',
            'evaluacion','reunion_padres','excursion','admin','otra'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE public.school_activities ADD CONSTRAINT school_activities_priority_check
        CHECK (priority IN ('baja','media','alta','critica'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE public.school_activities ADD CONSTRAINT school_activities_target_audience_check
        CHECK (target_audience IN ('aula','nivel','todo_el_centro','estudiante','staff'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS school_activities_code_key
    ON public.school_activities(code);

-- ----------------------------------------------------------------
-- 5d. Backfill de sincronía entre ambos esquemas
-- ----------------------------------------------------------------
UPDATE public.school_activities
   SET scheduled_date = COALESCE(scheduled_date, activity_date, CURRENT_DATE),
       activity_date  = COALESCE(activity_date, scheduled_date)
 WHERE scheduled_date IS NULL OR activity_date IS NULL;

UPDATE public.school_activities
   SET activity_date = scheduled_date
 WHERE activity_date IS NULL;

UPDATE public.school_activities
   SET scheduled_date = activity_date
 WHERE scheduled_date IS NULL;

UPDATE public.school_activities
   SET start_time     = COALESCE(start_time, scheduled_time),
       scheduled_time = COALESCE(scheduled_time, start_time)
 WHERE start_time IS NULL OR scheduled_time IS NULL;

UPDATE public.school_activities
   SET assigned_to          = COALESCE(assigned_to, assigned_teacher_id),
       assigned_teacher_id  = COALESCE(assigned_teacher_id, assigned_to)
 WHERE assigned_to IS NULL OR assigned_teacher_id IS NULL;

UPDATE public.school_activities
   SET target_audience = 'todo_el_centro'
 WHERE classroom_id IS NULL AND target_audience = 'aula';

-- También al revés (fix visibilidad, original 25)
UPDATE public.school_activities
   SET target_audience = 'aula'
 WHERE classroom_id IS NOT NULL
   AND COALESCE(target_audience, 'aula') = 'todo_el_centro';

ALTER TABLE public.school_activities ALTER COLUMN scheduled_date SET NOT NULL;
ALTER TABLE public.school_activities ALTER COLUMN activity_date  SET NOT NULL;

-- ----------------------------------------------------------------
-- 5e. Enum status: añadir 'archived' si la columna es enum (esquema 21)
-- ----------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'school_activities'
           AND column_name = 'status' AND udt_name = 'activity_status'
    ) AND NOT EXISTS (
        SELECT 1 FROM pg_enum e
          JOIN pg_type t ON t.oid = e.enumtypid
         WHERE t.typname = 'activity_status' AND e.enumlabel = 'archived'
    ) THEN
        ALTER TYPE public.activity_status ADD VALUE IF NOT EXISTS 'archived';
    END IF;
END $$;


-- ----------------------------------------------------------------
-- 5g. Tablas de apoyo (sólo si faltan)
-- ----------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'school_years' AND c.relkind = 'r') THEN
        CREATE TABLE IF NOT EXISTS public.school_month_configs (
          id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          school_year_id bigint REFERENCES public.school_years(id) ON DELETE CASCADE,
          year_number integer NOT NULL CHECK (year_number >= 2024),
          month_number integer NOT NULL CHECK (month_number BETWEEN 1 AND 12),
          special_title text NOT NULL,
          slogan text,
          banner_url text,
          primary_color text DEFAULT '#22C55E',
          family_message text,
          created_by uuid REFERENCES auth.users(id),
          created_at timestamp with time zone DEFAULT now(),
          updated_at timestamp with time zone DEFAULT now(),
          UNIQUE (school_year_id, year_number, month_number)
        );
    ELSE
        CREATE TABLE IF NOT EXISTS public.school_month_configs (
          id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          school_year_id bigint,
          year_number integer NOT NULL CHECK (year_number >= 2024),
          month_number integer NOT NULL CHECK (month_number BETWEEN 1 AND 12),
          special_title text NOT NULL,
          slogan text,
          banner_url text,
          primary_color text DEFAULT '#22C55E',
          family_message text,
          created_by uuid REFERENCES auth.users(id),
          created_at timestamp with time zone DEFAULT now(),
          updated_at timestamp with time zone DEFAULT now(),
          UNIQUE (school_year_id, year_number, month_number)
        );
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.school_activity_evidences (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  activity_id bigint NOT NULL REFERENCES public.school_activities(id) ON DELETE CASCADE,
  file_url text NOT NULL,
  file_type text DEFAULT 'image' CHECK (file_type IN ('image', 'video')),
  caption text,
  uploaded_by uuid REFERENCES auth.users(id) NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_school_activity_evidences_activity
    ON public.school_activity_evidences(activity_id);
CREATE INDEX IF NOT EXISTS idx_school_month_configs_ym
    ON public.school_month_configs(year_number, month_number);

-- ================================================================
-- SECCIÓN 6 — MODO SUPERVISIÓN DE AULA             [original 22]
-- ================================================================
-- Auditoría e identidad (no-repudio): Directora/Asistente/Encargada
-- conservan su rol y su identidad pero operan en el contexto de un
-- aula. Sesiones + log de auditoría + tickets de intervención.
-- (Idempotente: se añadieron DROP POLICY IF EXISTS a las políticas,
--  que en el original no los traían y fallaban con 42710.)

SET client_min_messages = WARNING;

-- ----------------------------------------------------------------
-- Tabla #1: supervision_sessions
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supervision_sessions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('directora','asistente','encargada','maestra')),
    classroom_id    BIGINT NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    teacher_id      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    module_origin   TEXT NOT NULL DEFAULT 'centro-escolar',
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ,
    context_json    JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_supervision_sessions_user
    ON public.supervision_sessions(usuario_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_supervision_sessions_classroom
    ON public.supervision_sessions(classroom_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_supervision_sessions_active
    ON public.supervision_sessions(usuario_id) WHERE ended_at IS NULL;

COMMENT ON TABLE  public.supervision_sessions IS 'Sesiones activas/pasadas de supervisión de aula. Cada entrada del director/encargado al panel maestra se audita aquí.';
COMMENT ON COLUMN public.supervision_sessions.module_origin IS 'Módulo desde donde se inició: centro-escolar, alerta-sem-aforo, listado-maestros...';
COMMENT ON COLUMN public.supervision_sessions.context_json IS 'Snapshot inicial: submodulo de llegada, tipo de alerta, semaforo, etc.';

-- ----------------------------------------------------------------
-- Tabla #2: supervision_audit_log (append-only)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.supervision_audit_log (
    id                  BIGSERIAL PRIMARY KEY,
    session_id          UUID REFERENCES public.supervision_sessions(id) ON DELETE SET NULL,
    usuario_id          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role                TEXT NOT NULL,
    classroom_id        BIGINT NOT NULL,
    teacher_id          UUID,
    modulo_afectado     TEXT NOT NULL,
    accion_realizada    TEXT NOT NULL,
    motivo_administrativo TEXT,
    student_id          BIGINT REFERENCES public.students(id) ON DELETE SET NULL,
    table_name          TEXT,
    record_id           TEXT,
    metadata_jsonb      JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_supervision_audit_lookup
    ON public.supervision_audit_log(usuario_id, classroom_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supervision_audit_session
    ON public.supervision_audit_log(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supervision_audit_modulo
    ON public.supervision_audit_log(modulo_afectado, created_at DESC);

COMMENT ON TABLE  public.supervision_audit_log IS 'Rastro de auditoría inmutable. Toda intervención o modificación hecha durante una sesión de supervisión queda aquí registrada (por trigger server-side + interceptor JS).';
COMMENT ON COLUMN public.supervision_audit_log.modulo_afectado IS 'asistencia, rutinas, muro, tareas, calificaciones, incidencias, comunicacion...';
COMMENT ON COLUMN public.supervision_audit_log.accion_realizada IS 'update_attendance, create_task, modify_daily_log, reply_family, delete_task…';
COMMENT ON COLUMN public.supervision_audit_log.metadata_jsonb  IS 'Campo flexible: antes/después, payload del cambio, IP, user-agent, etc.';

-- ----------------------------------------------------------------
-- Tabla #3: interventions (tickets de intervención)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.interventions (
    id              BIGSERIAL PRIMARY KEY,
    code            TEXT NOT NULL UNIQUE,
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role            TEXT NOT NULL,
    classroom_id    BIGINT NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
    teacher_id      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    student_id      BIGINT REFERENCES public.students(id) ON DELETE SET NULL,
    modulo          TEXT NOT NULL,
    submodulo       TEXT,
    situacion       TEXT NOT NULL,
    prioridad       TEXT NOT NULL CHECK (prioridad IN ('baja','media','alta','critica')),
    observacion     TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
    assigned_to     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_by     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_at     TIMESTAMPTZ,
    closed_by       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    closed_at       TIMESTAMPTZ,
    session_id      UUID REFERENCES public.supervision_sessions(id) ON DELETE SET NULL,
    metadata_jsonb  JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_interventions_status
    ON public.interventions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_interventions_classroom
    ON public.interventions(classroom_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_interventions_teacher
    ON public.interventions(teacher_id) WHERE teacher_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_interventions_student
    ON public.interventions(student_id) WHERE student_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_interventions_priority
    ON public.interventions(prioridad, status) WHERE status IN ('open','in_progress');

COMMENT ON TABLE  public.interventions IS 'Tickets formales de intervención administrativa. La directora/encargada los levanta durante la supervisión y quedan asignados a la maestra responsable.';
COMMENT ON COLUMN public.interventions.code       IS 'Identificador legible: INT-YYYY-NNNN (ej. INT-2026-0014)';
COMMENT ON COLUMN public.interventions.modulo     IS 'Módulo donde se detectó la incidencia: asistencia, rutinas, muro, tareas, comunicacion, estudiantes.';
COMMENT ON COLUMN public.interventions.submodulo  IS 'Sub-sección: almuerzo, baño, siesta, asistencia-mañana, tarea-matematicas...';
COMMENT ON COLUMN public.interventions.situacion  IS 'Frase corta de situación, ej: "Registro de almuerzo incompleto (4/12)"';
COMMENT ON COLUMN public.interventions.observacion IS 'Texto libre del motivo y la acción requerida';

-- ================================================================
-- SECCIÓN 9 — FKs HACIA CLASSROOMS                 [original 16]
-- ================================================================
-- "update or delete on table classrooms violates foreign key
--  constraint attendance_classroom_id_fkey": el patrón principal es el
--  SOFT DELETE (rooms.module.js), pero esto deja la base preparada para
--  que un DELETE físico también funcione.
--   * Columnas NULLABLE (histórico) → ON DELETE SET NULL
--   * Columnas NOT NULL (hijos)     → ON DELETE CASCADE
BEGIN;

CREATE OR REPLACE FUNCTION public._tmp_repair_classroom_fk(
  p_table  text,
  p_column text,
  p_rule   text   -- 'SET NULL' | 'CASCADE'
) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = con.conkey[1]
    JOIN pg_class ref ON ref.oid = con.confrelid
    WHERE rel.relname = p_table
      AND att.attname = p_column
      AND con.contype = 'f'
      AND ref.relname = 'classrooms'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I DROP CONSTRAINT %I', p_table, v_constraint
    );
  END LOOP;

  EXECUTE format(
    'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I)
       REFERENCES public.classrooms(id) ON DELETE %s',
    p_table,
    p_table || '_' || p_column || '_fkey',
    p_column,
    p_rule
  );
END $$;

SELECT public._tmp_repair_classroom_fk('attendance',          'classroom_id',         'SET NULL');
SELECT public._tmp_repair_classroom_fk('grades',              'classroom_id',         'SET NULL');
SELECT public._tmp_repair_classroom_fk('report_cards',        'classroom_id',         'SET NULL');
SELECT public._tmp_repair_classroom_fk('competency_scores',   'classroom_id',         'SET NULL');
SELECT public._tmp_repair_classroom_fk('student_promotions',  'from_classroom_id',    'SET NULL');
SELECT public._tmp_repair_classroom_fk('student_promotions',  'to_classroom_id',      'SET NULL');

DO $$
DECLARE
  v_nullables text[] := ARRAY[
    'classrooms_enrollments',
    'classroom_attendance',
    'schedules',
    'classroom_schedule',
    'daily_logs'
  ];
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY v_nullables LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = v_table
           AND column_name = 'classroom_id' AND is_nullable = 'YES'
       )
    THEN
      PERFORM public._tmp_repair_classroom_fk(v_table, 'classroom_id', 'SET NULL');
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  v_cascade text[] := ARRAY[
    'classroom_events',
    'classroom_routines',
    'nap_sessions'
  ];
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY v_cascade LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = v_table
           AND column_name = 'classroom_id' AND is_nullable = 'NO'
       )
    THEN
      PERFORM public._tmp_repair_classroom_fk(v_table, 'classroom_id', 'CASCADE');
    END IF;
  END LOOP;
END $$;

SELECT public._tmp_repair_classroom_fk('students', 'classroom_id', 'SET NULL');

DROP FUNCTION IF EXISTS public._tmp_repair_classroom_fk(text, text, text);

COMMIT;

RESET client_min_messages;
