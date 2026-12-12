-- ============================================================================
-- HIREMETODAY - COMPLETE PRODUCTION DATABASE SCHEMA & RLS POLICIES
-- Target Environment: Supabase PostgreSQL (Run in Supabase SQL Editor)
-- Fully Idempotent: Can be run multiple times safely.
-- ============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 2. TABLE DEFINITIONS
-- ============================================================================

-- A. PROFILES TABLE (Mirrors & extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT NOT NULL,
    phone_number TEXT, -- International E.164 format e.g. +14155550199
    role TEXT NOT NULL DEFAULT 'applicant' CHECK (role IN ('applicant', 'employer', 'admin')),
    academic_level TEXT,
    target_region TEXT DEFAULT 'Global / Any Country',
    experience_years INTEGER DEFAULT 0,
    skills TEXT[] DEFAULT '{}',
    certifications TEXT[] DEFAULT '{}',
    passport_number TEXT,
    passport_validity DATE,
    cv_url TEXT,
    country TEXT DEFAULT 'United States',
    bio TEXT,
    preferred_city TEXT,
    preferred_category_ids TEXT[] DEFAULT '{}',
    preferred_roles TEXT[] DEFAULT '{}',
    qualification_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
    kyc_status TEXT NOT NULL DEFAULT 'unverified' CHECK (kyc_status IN ('unverified', 'pending', 'verified', 'rejected')),
    kyc_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
    kyc_rejection_reason TEXT,
    kyc_verified_at TIMESTAMPTZ,
    kyc_verified_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Idempotent column upgrades & global constraint relaxation for existing profiles table deployments
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_academic_level_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_target_region_check;
ALTER TABLE public.profiles ALTER COLUMN target_region SET DEFAULT 'Global / Any Country';
ALTER TABLE public.profiles ALTER COLUMN country SET DEFAULT 'United States';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'United States';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_city TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_category_ids TEXT[] DEFAULT '{}';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_roles TEXT[] DEFAULT '{}';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS qualification_documents JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'unverified';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_documents JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_verified_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_verified_by UUID REFERENCES public.profiles(id);

-- Trigger Function: Automatic profile sync on auth.users sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, phone_number, country, academic_level, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        NEW.raw_user_meta_data->>'phone_number',
        COALESCE(NEW.raw_user_meta_data->>'country', 'United States'),
        NEW.raw_user_meta_data->>'academic_level',
        COALESCE(NEW.raw_user_meta_data->>'role', 'applicant')
    )
    ON CONFLICT (id) DO UPDATE
    SET 
        email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        phone_number = COALESCE(EXCLUDED.phone_number, public.profiles.phone_number),
        country = COALESCE(EXCLUDED.country, public.profiles.country),
        academic_level = COALESCE(EXCLUDED.academic_level, public.profiles.academic_level),
        updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- B. JOB CATEGORIES
CREATE TABLE IF NOT EXISTS public.categories (
    id TEXT PRIMARY KEY, -- e.g. cat_transport_logistics
    category_name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT,
    required_fields TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- C. CATEGORY ROLES
CREATE TABLE IF NOT EXISTS public.category_roles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    category_id TEXT NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
    role_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- D. JOBS / VACANCIES TABLE
CREATE TABLE IF NOT EXISTS public.jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    category_id TEXT NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
    role_name TEXT NOT NULL,
    target_country TEXT NOT NULL, -- 'Kenya', 'UAE', 'Australia', 'Japan', 'USA', 'Global'
    location TEXT NOT NULL,       -- e.g. 'Dubai, UAE', 'Sydney, Australia', 'Nairobi, Kenya'
    employment_type TEXT NOT NULL DEFAULT 'Full-Time' CHECK (employment_type IN ('Full-Time', 'Contract', 'Overseas Placement', 'Apprenticeship')),
    salary_range TEXT,            -- e.g. 'KES 150,000 - 220,000 / AED 4,500'
    description TEXT NOT NULL,
    requirements TEXT[] NOT NULL DEFAULT '{}',
    required_documents TEXT[] NOT NULL DEFAULT '{}', -- e.g. Valid Driver License, Police Clearance, Passport Copy
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'closed', 'archived')),
    deadline TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- E. JOB APPLICATIONS TABLE
CREATE TABLE IF NOT EXISTS public.applications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id UUID NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    applicant_name TEXT NOT NULL,
    applicant_email TEXT NOT NULL,
    applicant_phone TEXT NOT NULL,
    academic_qualification TEXT NOT NULL,
    qualifications_summary TEXT NOT NULL,
    uploaded_documents JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of { doc_name: string, file_url: string }
    status TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'under_review', 'shortlisted', 'interview_scheduled', 'hired', 'rejected')),
    admin_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE(job_id, user_id)
);

-- F. INTERVIEWS TABLE
CREATE TABLE IF NOT EXISTS public.interviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    admin_id UUID REFERENCES public.profiles(id),
    scheduled_date TIMESTAMPTZ NOT NULL,
    location_or_link TEXT NOT NULL, -- Physical venue (e.g. Westlands Office) or Virtual link (e.g. Google Meet)
    interview_type TEXT NOT NULL DEFAULT 'In-Person' CHECK (interview_type IN ('In-Person', 'Video Call', 'Technical Practical Assessment')),
    required_documents_checklist TEXT[] NOT NULL DEFAULT '{}', -- Required documents for the interview date
    user_accepted BOOLEAN NOT NULL DEFAULT FALSE,
    user_accepted_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'accepted', 'completed', 'rescheduled', 'cancelled')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- G. EXPERT HIRING REQUESTS ("Find an Expert" Client Portal)
CREATE TABLE IF NOT EXISTS public.expert_hiring_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    client_name TEXT NOT NULL,
    client_email TEXT NOT NULL,
    client_phone TEXT NOT NULL,
    category_id TEXT NOT NULL REFERENCES public.categories(id),
    required_role TEXT NOT NULL,
    number_of_personnel INTEGER NOT NULL DEFAULT 1,
    location TEXT NOT NULL,
    project_description TEXT NOT NULL,
    budget_range TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'assigned', 'fulfilled', 'cancelled')),
    admin_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- H. TRAVEL DESTINATIONS & REGULATION RULES
CREATE TABLE IF NOT EXISTS public.travel_destinations_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    country_code TEXT NOT NULL UNIQUE,     -- e.g. 'UAE', 'AUS', 'JPN', 'SAU', 'QAT', 'USA', 'GBR', 'DEU'
    country_name TEXT NOT NULL,             -- e.g. 'United Arab Emirates'
    min_passport_validity_months INTEGER NOT NULL DEFAULT 6,
    blank_passport_pages_needed INTEGER NOT NULL DEFAULT 2,
    yellow_fever_required BOOLEAN NOT NULL DEFAULT FALSE,
    police_clearance_required BOOLEAN NOT NULL DEFAULT TRUE,
    medical_exam_required BOOLEAN NOT NULL DEFAULT TRUE, -- GAMCA for GCC
    medical_authority TEXT,                -- 'GAMCA / Wafid', 'Bupa / Panel Clinic'
    attestation_required BOOLEAN NOT NULL DEFAULT TRUE,  -- MFA & Embassy attestation
    visa_types_available JSONB NOT NULL DEFAULT '[]'::jsonb,
    required_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
    processing_time_estimate TEXT NOT NULL DEFAULT '2-4 weeks',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- I. TRAVEL & PASSPORT SERVICE REQUESTS
CREATE TABLE IF NOT EXISTS public.travel_services (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    service_type TEXT NOT NULL CHECK (service_type IN (
        'verify_passport',
        'help_get_passport',
        'acquire_visa',
        'travel_documents',
        'document_attestation'
    )),
    applicant_name TEXT NOT NULL,
    phone_number TEXT NOT NULL,
    email TEXT NOT NULL,
    passport_number TEXT,
    passport_type TEXT DEFAULT 'Standard Ordinary Passport',
    destination_country TEXT,
    travel_purpose TEXT, -- 'Skilled Employment', 'Business', 'Tourism', 'Student'
    intended_travel_date DATE,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    supporting_documents JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of { doc_name: string, file_url: string }
    fee_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'pending', 'paid', 'refunded')),
    service_status TEXT NOT NULL DEFAULT 'submitted' CHECK (service_status IN (
        'submitted',
        'under_review',
        'document_verification',
        'embassy_processing',
        'ready_for_collection',
        'completed',
        'rejected'
    )),
    admin_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- J. PAYMENTS TABLE (Safaricom Daraja M-Pesa STK Push)
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    service_type TEXT NOT NULL CHECK (service_type IN (
        'travel_service',
        'visa_card',
        'application_fee',
        'expert_deposit',
        'passport_service',
        'document_attestation'
    )),
    reference_id UUID, -- References travel_services(id), applications(id), etc.
    phone_number TEXT NOT NULL, -- Safaricom format e.g. 254712345678
    amount NUMERIC(10, 2) NOT NULL,
    mpesa_checkout_request_id TEXT UNIQUE,
    mpesa_merchant_request_id TEXT,
    mpesa_receipt_number TEXT,
    transaction_status TEXT NOT NULL DEFAULT 'initiated' CHECK (transaction_status IN ('initiated', 'completed', 'failed', 'cancelled')),
    result_desc TEXT,
    raw_callback_payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 3. INDEXES FOR HIGH-FREQUENCY PERFORMANCE
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_jobs_category ON public.jobs(category_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON public.jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_target_country ON public.jobs(target_country);
CREATE INDEX IF NOT EXISTS idx_applications_user ON public.applications(user_id);
CREATE INDEX IF NOT EXISTS idx_applications_job ON public.applications(job_id);
CREATE INDEX IF NOT EXISTS idx_applications_status ON public.applications(status);
CREATE INDEX IF NOT EXISTS idx_interviews_user ON public.interviews(user_id);
CREATE INDEX IF NOT EXISTS idx_interviews_application ON public.interviews(application_id);
CREATE INDEX IF NOT EXISTS idx_travel_services_user ON public.travel_services(user_id);
CREATE INDEX IF NOT EXISTS idx_travel_services_status ON public.travel_services(service_status);
CREATE INDEX IF NOT EXISTS idx_travel_rules_country ON public.travel_destinations_rules(country_code);
CREATE INDEX IF NOT EXISTS idx_payments_checkout_req ON public.payments(mpesa_checkout_request_id);
CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments(user_id);

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expert_hiring_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_destinations_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- Helper Admin Detection: Check if current user is an admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles 
        WHERE id = auth.uid() AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- --- PROFILES POLICIES ---
DROP POLICY IF EXISTS "Profiles viewable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles viewable by authenticated users" 
ON public.profiles FOR SELECT USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" 
ON public.profiles FOR UPDATE USING (auth.uid() = id);

DROP POLICY IF EXISTS "Admins can manage all profiles" ON public.profiles;
CREATE POLICY "Admins can manage all profiles" 
ON public.profiles FOR ALL USING (public.is_admin());

-- --- CATEGORIES & ROLES POLICIES ---
DROP POLICY IF EXISTS "Public can view categories" ON public.categories;
CREATE POLICY "Public can view categories" 
ON public.categories FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins can manage categories" ON public.categories;
CREATE POLICY "Admins can manage categories" 
ON public.categories FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "Public can view category roles" ON public.category_roles;
CREATE POLICY "Public can view category roles" 
ON public.category_roles FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins can manage category roles" ON public.category_roles;
CREATE POLICY "Admins can manage category roles" 
ON public.category_roles FOR ALL USING (public.is_admin());

-- --- JOBS POLICIES ---
DROP POLICY IF EXISTS "Anyone can view active jobs" ON public.jobs;
CREATE POLICY "Anyone can view active jobs" 
ON public.jobs FOR SELECT USING (status = 'active' OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage jobs" ON public.jobs;
CREATE POLICY "Admins can manage jobs" 
ON public.jobs FOR ALL USING (public.is_admin());

-- --- APPLICATIONS POLICIES ---
DROP POLICY IF EXISTS "Users can view own applications" ON public.applications;
CREATE POLICY "Users can view own applications" 
ON public.applications FOR SELECT USING (
    auth.uid() = user_id OR public.is_admin()
);

DROP POLICY IF EXISTS "Users can submit applications" ON public.applications;
CREATE POLICY "Users can submit applications" 
ON public.applications FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can update applications" ON public.applications;
CREATE POLICY "Admins can update applications" 
ON public.applications FOR UPDATE USING (public.is_admin());

-- --- INTERVIEWS POLICIES ---
DROP POLICY IF EXISTS "Users can view their interviews" ON public.interviews;
CREATE POLICY "Users can view their interviews" 
ON public.interviews FOR SELECT USING (
    auth.uid() = user_id OR public.is_admin()
);

DROP POLICY IF EXISTS "Users can accept their interviews" ON public.interviews;
CREATE POLICY "Users can accept their interviews" 
ON public.interviews FOR UPDATE USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can manage all interviews" ON public.interviews;
CREATE POLICY "Admins can manage all interviews" 
ON public.interviews FOR ALL USING (public.is_admin());

-- --- EXPERT HIRING REQUESTS POLICIES ---
DROP POLICY IF EXISTS "Anyone can submit expert requests" ON public.expert_hiring_requests;
CREATE POLICY "Anyone can submit expert requests" 
ON public.expert_hiring_requests FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Clients and admins can view expert requests" ON public.expert_hiring_requests;
CREATE POLICY "Clients and admins can view expert requests" 
ON public.expert_hiring_requests FOR SELECT USING (
    public.is_admin() OR 
    (auth.jwt()->>'email' = client_email)
);

DROP POLICY IF EXISTS "Admins can manage expert requests" ON public.expert_hiring_requests;
CREATE POLICY "Admins can manage expert requests" 
ON public.expert_hiring_requests FOR ALL USING (public.is_admin());

-- --- TRAVEL DESTINATIONS RULES POLICIES ---
DROP POLICY IF EXISTS "Anyone can read travel rules" ON public.travel_destinations_rules;
CREATE POLICY "Anyone can read travel rules" 
ON public.travel_destinations_rules FOR SELECT USING (true);

DROP POLICY IF EXISTS "Admins can manage travel rules" ON public.travel_destinations_rules;
CREATE POLICY "Admins can manage travel rules" 
ON public.travel_destinations_rules FOR ALL USING (public.is_admin());

-- --- TRAVEL & PASSPORT SERVICES POLICIES ---
DROP POLICY IF EXISTS "Users can view their travel service requests" ON public.travel_services;
CREATE POLICY "Users can view their travel service requests" 
ON public.travel_services FOR SELECT USING (
    auth.uid() = user_id OR 
    (auth.jwt()->>'email' = email) OR 
    public.is_admin()
);

DROP POLICY IF EXISTS "Users can submit travel service requests" ON public.travel_services;
CREATE POLICY "Users can submit travel service requests" 
ON public.travel_services FOR INSERT WITH CHECK (
    auth.uid() = user_id OR user_id IS NULL
);

DROP POLICY IF EXISTS "Admins can manage travel services" ON public.travel_services;
CREATE POLICY "Admins can manage travel services" 
ON public.travel_services FOR ALL USING (public.is_admin());

-- --- PAYMENTS POLICIES ---
DROP POLICY IF EXISTS "Users can view own payments" ON public.payments;
CREATE POLICY "Users can view own payments" 
ON public.payments FOR SELECT USING (
    auth.uid() = user_id OR public.is_admin()
);

-- ============================================================================
-- 5. SEED DATA (TAXONOMY & TRAVEL RULES)
-- ============================================================================

-- Insert Categories
INSERT INTO public.categories (id, category_name, slug, description, required_fields)
VALUES
    ('cat_transport_logistics', 'Transport, Fleet & Logistics', 'transport-logistics', 'Heavy trucks, courier riders, rigid tankers, coaches, and warehousing operators.', ARRAY['driving_license_class', 'years_of_driving_experience', 'gcc_or_international_license']),
    ('cat_automotive_mechanics', 'Automotive & Heavy Mechanics', 'automotive-mechanics', 'Heavy equipment diesel mechanics, auto-electricians, and EV diagnostic technicians.', ARRAY['trade_certification', 'tra_assessment_status', 'specialization_type']),
    ('cat_technical_mep', 'Industrial & Facility Technicians', 'industrial-facility-technicians', 'HVAC cooling systems, industrial fitters, MEP facilities, CCTV, and fiber optics.', ARRAY['technical_diploma_or_cert', 'has_valid_driving_license']),
    ('cat_electronics_repair', 'Electronics & Mobile Repair', 'electronics-mobile-repair', 'Micro-soldering, PCB diagnostic specialists, and IT hardware technicians.', ARRAY['board_level_repair_skill', 'certification_level']),
    ('cat_factory_manufacturing', 'Factory, Manufacturing & Packaging', 'factory-manufacturing', 'Assembly line operatives, CNC metal machinists, welders, and QC packaging inspectors.', ARRAY['japan_jlpt_jft_level', 'ssw_skill_test_passed', 'shift_work_readiness']),
    ('cat_security_services', 'Private Security & Protective Services', 'private-security', 'SIRA/PSBD guards, CCTV control room operators, and close executive protection.', ARRAY['sira_psbd_license_status', 'height_cm', 'police_clearance_available']),
    ('cat_service_domestic', 'Domestic Help, Hospitality & Cleaning', 'service-domestic-hospitality', 'Housekeepers, childcare nannies, private cooks, and hotel stewards.', ARRAY['passport_validity', 'language_proficiency', 'live_in_availability'])
ON CONFLICT (id) DO UPDATE SET
    category_name = EXCLUDED.category_name,
    description = EXCLUDED.description,
    required_fields = EXCLUDED.required_fields;

-- Seed Travel Destinations Rules
INSERT INTO public.travel_destinations_rules (
    country_code,
    country_name,
    min_passport_validity_months,
    blank_passport_pages_needed,
    yellow_fever_required,
    police_clearance_required,
    medical_exam_required,
    medical_authority,
    attestation_required,
    visa_types_available,
    required_documents,
    processing_time_estimate,
    notes
)
VALUES
    (
        'USA',
        'United States',
        6,
        2,
        FALSE,
        TRUE,
        TRUE,
        'USCIS Civil Surgeon / Embassy Panel Physician',
        FALSE,
        '[{"type": "H-1B Specialty Occupation", "code": "H1B"}, {"type": "H-2B Temporary Non-Agricultural Worker", "code": "H2B"}, {"type": "L-1 Intracompany Transferee", "code": "L1"}, {"type": "B1/B2 Business & Visitor", "code": "B1B2"}]'::jsonb,
        '["Valid passport with at least 6 months validity beyond intended stay", "Form DS-160 confirmation page", "USCIS Form I-797 Notice of Approval (for sponsored work visas)", "National Police Clearance / Background Check", "Academic / trade credential evaluation", "Employer sponsorship & job offer letter"]'::jsonb,
        '3 - 6 Weeks (subject to consular appointment availability)',
        'Work visa applicants typically attend an in-person consular interview unless eligible for an interview waiver.'
    ),
    (
        'GBR',
        'United Kingdom',
        6,
        2,
        FALSE,
        TRUE,
        TRUE,
        'UKVI Approved Clinic (where TB screening applies)',
        FALSE,
        '[{"type": "Skilled Worker Visa", "code": "SKILLED_UK"}, {"type": "Health and Care Worker Visa", "code": "HEALTH_UK"}, {"type": "Standard Visitor / Business", "code": "VISITOR_UK"}]'::jsonb,
        '["Valid passport with at least 1 blank page on both sides", "Certificate of Sponsorship (CoS) reference number from licensed UK sponsor", "Proof of English language proficiency (IELTS / SELT or degree equivalent)", "Criminal record certificate (for regulated sectors)", "TB test certificate (if applying from listed countries)"]'::jsonb,
        '3 - 4 Weeks',
        'Requires a licensed UK employer sponsor and qualifying SOC occupation code.'
    ),
    (
        'CAN',
        'Canada',
        6,
        2,
        FALSE,
        TRUE,
        TRUE,
        'IRCC Designated Panel Physician',
        FALSE,
        '[{"type": "Employer-Specific Work Permit (LMIA)", "code": "LMIA_WP"}, {"type": "Express Entry — Federal Skilled Worker", "code": "EE_FSW"}, {"type": "Global Talent Stream", "code": "GTS"}]'::jsonb,
        '["Valid passport covering intended work permit duration", "Positive LMIA & signed job offer letter (for employer-specific permits)", "Educational Credential Assessment (ECA)", "IELTS / CELPIP or TEF language test results", "Police Clearance Certificates for countries lived in 6+ months", "IRCC Panel Physician upfront medical exam"]'::jsonb,
        '4 - 8 Weeks',
        'Biometrics enrollment is required at the nearest Visa Application Centre (VAC) or US Application Support Center.'
    ),
    (
        'DEU',
        'Germany',
        6,
        2,
        FALSE,
        TRUE,
        FALSE,
        'Accredited Travel / Occupational Health Clinic',
        TRUE,
        '[{"type": "EU Blue Card", "code": "EU_BLUE"}, {"type": "Skilled Worker Visa (Vocational / Academic)", "code": "SKILLED_DE"}, {"type": "Opportunity Card (Chancenkarte)", "code": "CHANCENKARTE"}]'::jsonb,
        '["Valid passport with minimum 6 months validity and 2 blank pages", "Signed German employment contract or binding job offer", "Recognized degree (Anabin) or vocational qualification equivalence", "Proof of health insurance coverage", "Apostilled / legalized academic or trade certificates"]'::jsonb,
        '4 - 8 Weeks',
        'Regulated trades and healthcare roles require formal qualification recognition prior to deployment.'
    ),
    (
        'ARE',
        'United Arab Emirates',
        6,
        2,
        FALSE,
        TRUE,
        TRUE,
        'GAMCA / Wafid Approved Medical Center or UAE Health Authority',
        TRUE,
        '[{"type": "Employment Residence Visa (2 Years)", "code": "WORK_2YR"}, {"type": "Green Visa (Skilled Worker)", "code": "GREEN_VISA"}, {"type": "Visit / Business Visa (30/60 Days)", "code": "VISIT_AE"}]'::jsonb,
        '["Passport biodata page (color scan, 6+ months validity)", "Recent passport-size photo (white background)", "National Police Clearance / Background Check", "Attested academic or trade certificates (Foreign Affairs & UAE Embassy)", "Accredited medical fitness examination report", "Employer entry permit / signed offer letter"]'::jsonb,
        '7 - 14 Business Days',
        'Security roles require SIRA / PSBD certification; commercial drivers require recognized heavy license conversion.'
    ),
    (
        'AUS',
        'Australia',
        6,
        3,
        FALSE,
        TRUE,
        TRUE,
        'Bupa Medical Visa Services / Immigration Panel Physician',
        TRUE,
        '[{"type": "Skills in Demand / Temporary Skill Shortage (Subclass 482)", "code": "TSS_482"}, {"type": "Skilled Independent Visa (Subclass 189)", "code": "SKILLED_189"}, {"type": "Training Visa (Subclass 407)", "code": "TRAIN_407"}]'::jsonb,
        '["Biometric passport with 6+ months validity", "Skills Assessment outcome letter (e.g. TRA / Engineers Australia / VETASSESS)", "IELTS / PTE Academic English test report", "National Police Clearance Certificate (with fingerprints)", "Panel physician health & chest X-ray examination", "Detailed employment reference letters and pay records"]'::jsonb,
        '4 - 8 Weeks',
        'Trade and technical specialists typically complete a recognized skills assessment prior to visa lodgment.'
    ),
    (
        'JPN',
        'Japan',
        6,
        2,
        FALSE,
        TRUE,
        TRUE,
        'Embassy of Japan Designated Medical Clinic',
        TRUE,
        '[{"type": "Specified Skilled Worker (SSW-i)", "code": "SSW_1"}, {"type": "Engineer / Specialist in Humanities", "code": "ENG_HUM"}, {"type": "Highly Skilled Professional", "code": "HSP"}]'::jsonb,
        '["Valid passport covering duration of stay", "Certificate of Eligibility (COE) issued by Japanese Immigration", "JLPT N4 or JFT-Basic A2 Japanese language certificate (for SSW)", "Skills Assessment Exam Certificate (where applicable)", "National Police Clearance Certificate", "Health Check Certificate from accredited clinic"]'::jsonb,
        '3 - 6 Weeks',
        'Most employer-sponsored roles begin with the host company securing a Certificate of Eligibility (COE) in Japan.'
    ),
    (
        'SAU',
        'Saudi Arabia',
        6,
        4,
        FALSE,
        TRUE,
        TRUE,
        'GAMCA / Wafid Approved Medical Center',
        TRUE,
        '[{"type": "Work Visa (Iqama)", "code": "WORK_IQAMA"}, {"type": "Commercial Visit Visa", "code": "BIZ_VISIT"}]'::jsonb,
        '["Original passport with minimum 6 months validity and 4 blank pages", "Wafid / GAMCA medical certificate with verification barcode", "National Police Clearance verified by Foreign Affairs", "Attested technical or academic certificates", "Electronic Power of Attorney (Wakala) from sponsor", "Enjaz visa processing confirmation"]'::jsonb,
        '10 - 20 Business Days',
        'Technical and engineering roles require professional verification (SVP / Qiwa) prior to visa stamping.'
    ),
    (
        'QAT',
        'Qatar',
        6,
        2,
        FALSE,
        TRUE,
        TRUE,
        'Qatar Visa Center (QVC) / Approved Medical Clinic',
        TRUE,
        '[{"type": "Work Residence Permit", "code": "WORK_RP"}, {"type": "Business Visa", "code": "BIZ_QAT"}]'::jsonb,
        '["Passport with 6+ months validity", "Qatar Visa Center (QVC) biometrics appointment slip (where applicable)", "Medical screening report", "Police clearance attested by Foreign Affairs and Qatar Embassy", "Ministry of Labour approved employment contract"]'::jsonb,
        '10 - 15 Business Days',
        'Biometrics, medical clearance, and contract verification are completed prior to arrival or via QVC.'
    )
ON CONFLICT (country_code) DO UPDATE SET
    country_name = EXCLUDED.country_name,
    min_passport_validity_months = EXCLUDED.min_passport_validity_months,
    blank_passport_pages_needed = EXCLUDED.blank_passport_pages_needed,
    yellow_fever_required = EXCLUDED.yellow_fever_required,
    police_clearance_required = EXCLUDED.police_clearance_required,
    medical_exam_required = EXCLUDED.medical_exam_required,
    medical_authority = EXCLUDED.medical_authority,
    attestation_required = EXCLUDED.attestation_required,
    visa_types_available = EXCLUDED.visa_types_available,
    required_documents = EXCLUDED.required_documents,
    processing_time_estimate = EXCLUDED.processing_time_estimate,
    notes = EXCLUDED.notes;

-- ============================================================================
-- 6. LIVECHAT SETTLED STATE TABLES (Completed Threads Persisted from Redis)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.chat_threads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    visitor_name TEXT NOT NULL,
    visitor_email TEXT,
    subject TEXT DEFAULT 'General Support',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed')),
    assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    completion_note TEXT,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
    sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'admin', 'system')),
    sender_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_chat_threads_user ON public.chat_threads(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_threads_status ON public.chat_threads(status);
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON public.chat_messages(thread_id);

ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own chat threads" ON public.chat_threads;
CREATE POLICY "Users can view own chat threads"
ON public.chat_threads FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage chat threads" ON public.chat_threads;
CREATE POLICY "Admins can manage chat threads"
ON public.chat_threads FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "Users can view own chat messages" ON public.chat_messages;
CREATE POLICY "Users can view own chat messages"
ON public.chat_messages FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.chat_threads t
        WHERE t.id = thread_id AND (t.user_id = auth.uid() OR public.is_admin())
    )
);

DROP POLICY IF EXISTS "Admins can manage chat messages" ON public.chat_messages;
CREATE POLICY "Admins can manage chat messages"
ON public.chat_messages FOR ALL USING (public.is_admin());

-- ============================================================================
-- 7. DYNAMIC LANDING CONTENT TABLES (Partners & Testimonials — Zero Mock Data)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.partners (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    sector TEXT,
    logo_url TEXT,
    website_url TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.testimonials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL,
    author_location TEXT,
    avatar_url TEXT,
    quote TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active partners" ON public.partners;
CREATE POLICY "Public can view active partners"
ON public.partners FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage partners" ON public.partners;
CREATE POLICY "Admins can manage partners"
ON public.partners FOR ALL USING (public.is_admin());

DROP POLICY IF EXISTS "Public can view active testimonials" ON public.testimonials;
CREATE POLICY "Public can view active testimonials"
ON public.testimonials FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage testimonials" ON public.testimonials;
CREATE POLICY "Admins can manage testimonials"
ON public.testimonials FOR ALL USING (public.is_admin());

-- ============================================================================
-- 8. SUPABASE STORAGE BUCKETS & POLICIES (KYC, Qualifications, Travel, Media)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    ('kyc-documents', 'kyc-documents', FALSE, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
    ('qualification-documents', 'qualification-documents', FALSE, 15728640, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
    ('travel-documents', 'travel-documents', FALSE, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
    ('public-media', 'public-media', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS: Users manage their own folder (<user_id>/*); Admins can read/manage all
DROP POLICY IF EXISTS "Users upload own private documents" ON storage.objects;
CREATE POLICY "Users upload own private documents"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id IN ('kyc-documents', 'qualification-documents', 'travel-documents')
    AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Users and admins read private documents" ON storage.objects;
CREATE POLICY "Users and admins read private documents"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id IN ('kyc-documents', 'qualification-documents', 'travel-documents')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
);

DROP POLICY IF EXISTS "Users delete own private documents" ON storage.objects;
CREATE POLICY "Users delete own private documents"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id IN ('kyc-documents', 'qualification-documents', 'travel-documents')
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
);

DROP POLICY IF EXISTS "Public read access to public-media" ON storage.objects;
CREATE POLICY "Public read access to public-media"
ON storage.objects FOR SELECT
USING (bucket_id = 'public-media');

DROP POLICY IF EXISTS "Admins manage public-media" ON storage.objects;
CREATE POLICY "Admins manage public-media"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'public-media' AND public.is_admin());

-- ============================================================================
-- 9. UNIFIED NOTIFICATIONS TABLE & PROFILE CATEGORY INDEX (SMTP + In-App WS)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_profiles_preferred_categories
ON public.profiles USING GIN (preferred_category_ids);

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN (
        'pending_application',
        'profile_setup',
        'job_category_alert',
        'application_status',
        'interview_invite',
        'kyc_status',
        'travel_service',
        'system'
    )),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    action_url TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    email_sent BOOLEAN NOT NULL DEFAULT FALSE,
    email_sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
ON public.notifications(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
ON public.notifications(user_id, is_read) WHERE is_read = FALSE;

CREATE INDEX IF NOT EXISTS idx_notifications_type
ON public.notifications(type);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications"
ON public.notifications FOR SELECT USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
CREATE POLICY "Users can update own notifications"
ON public.notifications FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can manage all notifications" ON public.notifications;
CREATE POLICY "Admins can manage all notifications"
ON public.notifications FOR ALL USING (public.is_admin());

-- ============================================================================
-- 10. DYNAMIC FAQ TABLE (Admin-Manageable Production FAQs — Zero Mock Data)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.faqs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug TEXT UNIQUE NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_faqs_category ON public.faqs(category);
CREATE INDEX IF NOT EXISTS idx_faqs_active_order ON public.faqs(is_active, display_order);

ALTER TABLE public.faqs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active faqs" ON public.faqs;
CREATE POLICY "Public can view active faqs"
ON public.faqs FOR SELECT USING (is_active = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage faqs" ON public.faqs;
CREATE POLICY "Admins can manage faqs"
ON public.faqs FOR ALL USING (public.is_admin());

INSERT INTO public.faqs (slug, category, question, answer, display_order, is_active)
VALUES
    (
        'how-profile-setup-and-kyc-work',
        'Getting Started & Profile',
        'How do I complete my HireMeToday profile and KYC verification?',
        'After registering, open My Profile & KYC to add your education level, work experience, skills, certifications, and upload your CV or trade certificates. Then upload a clear copy of your National ID or Passport bio page under Profile KYC Verification. Verified profiles receive priority employer screening and automated job matching.',
        1,
        TRUE
    ),
    (
        'how-job-category-alerts-work',
        'Job Applications & Alerts',
        'How do I get notified when new jobs are posted in my category?',
        'Go to Profile -> Job Preferences and select your preferred job categories, target region, and preferred roles. Whenever an administrator publishes a new active vacancy in any of your selected categories, HireMeToday sends you an instant in-app alert and an email notification with a direct link to apply.',
        2,
        TRUE
    ),
    (
        'pending-application-drafts',
        'Job Applications & Alerts',
        'What happens if I start a job application and do not finish submitting it?',
        'HireMeToday automatically saves your in-progress application draft in real time so you never lose your details. If an application remains pending, you will receive an in-app banner and email reminder with a one-click Resume button to complete and submit before the vacancy deadline.',
        3,
        TRUE
    ),
    (
        'verify-passport-feature',
        'Passport & Visa Services',
        'How does the Verify Passport feature work?',
        'Open Travel & Passport Services and select Verify Passport. Enter your passport details and destination country for an instant validity and blank-page compliance check against official destination rules, then optionally submit your passport bio page for official HireMeToday compliance verification.',
        4,
        TRUE
    ),
    (
        'acquire-visa-support',
        'Passport & Visa Services',
        'Can HireMeToday help me acquire a work or travel visa?',
        'Yes. Under Travel & Passport Services -> Acquire Visa, review country-specific visa categories, medical examination authorities (such as GAMCA/Wafid or IOM), and embassy attestation requirements, then submit a Visa Acquisition request with your supporting documents to track every processing stage.',
        5,
        TRUE
    ),
    (
        'get-travel-documents',
        'Passport & Visa Services',
        'Which travel documents can I prepare through HireMeToday?',
        'Through Get Travel Documents, candidates can request coordinated preparation for National Police Clearance / background checks, International Vaccination Certificates (such as Yellow Fever), accredited panel clinic medical examinations, Apostille / Foreign Affairs and embassy document attestation, and pre-deployment travel dossiers.',
        6,
        TRUE
    ),
    (
        'help-me-get-a-passport',
        'Passport & Visa Services',
        'I do not have a passport yet — how does Help Me Get a Passport assist me?',
        'Use the Help Me Get a Passport workflow to review the international prerequisite checklist (proof of citizenship, government-issued photo ID, compliant passport photos, and application forms), choose a Standard Ordinary or Extended/Frequent-Traveler passport for a new application or renewal, and submit an assisted guidance request to our global travel desk.',
        7,
        TRUE
    ),
    (
        'find-an-expert-employers',
        'Employers & Find an Expert',
        'How can employers hire vetted specialists through Find an Expert?',
        'Visit Find an Expert from the top navigation bar and submit your required role, expertise category, personnel count, work location, budget range, and project scope. Our administration team confirms receipt by email and shortlists KYC-verified candidates tailored to your requirements.',
        8,
        TRUE
    ),
    (
        'cookies-and-privacy-policy',
        'Privacy, Cookies & Security',
        'How does HireMeToday use cookies and protect my uploaded documents?',
        'HireMeToday uses essential cookies to maintain secure login sessions and to inform employers of clicks to their job postings, as well as preference cookies to personalize your experience. All uploaded identity, qualification, and travel documents are stored in private, encrypted vaults accessible only through temporary secure links.',
        9,
        TRUE
    )
ON CONFLICT (slug) DO UPDATE SET
    category = EXCLUDED.category,
    question = EXCLUDED.question,
    answer = EXCLUDED.answer,
    display_order = EXCLUDED.display_order,
    is_active = EXCLUDED.is_active,
    updated_at = timezone('utc'::text, now());

-- ============================================================================
-- 11. EXPLICIT POSTGRESQL ROLE GRANTS (Prevents 42501 permission denied errors)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

GRANT SELECT ON public.categories, public.category_roles, public.jobs,
    public.travel_destinations_rules, public.partners, public.testimonials, public.faqs TO anon;
GRANT INSERT ON public.expert_hiring_requests TO anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
