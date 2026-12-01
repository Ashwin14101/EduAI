-- EduAI v3.0 PostgreSQL Schema
-- Core tables for multi-subject continuous agentic AI educator

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users and authentication
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(255) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    hashed_password VARCHAR(255),
    role VARCHAR(50) NOT NULL CHECK (role IN ('student', 'educator', 'admin')),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Consent records for DPDP 2025 and EU AI Act compliance
CREATE TABLE IF NOT EXISTS consent_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    consent_type VARCHAR(50) NOT NULL CHECK (consent_type IN ('dpdp_parental', 'b2b_institution', 'recording', 'avatar_clone', 'custom_educator_media')),
    granted BOOLEAN NOT NULL DEFAULT false,
    granted_at TIMESTAMP WITH TIME ZONE,
    revoked_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Subjects (multi-subject support)
CREATE TABLE IF NOT EXISTS subjects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Skills and knowledge components
CREATE TABLE IF NOT EXISTS skills (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    slug VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    bkt_params JSONB NOT NULL DEFAULT '{"p_l0": 0.2, "p_t": 0.1, "p_g": 0.1, "p_s": 0.1}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Skill prerequisites DAG
CREATE TABLE IF NOT EXISTS skill_prerequisites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    skill_id UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    prerequisite_id UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    CHECK (skill_id != prerequisite_id),
    UNIQUE (skill_id, prerequisite_id)
);

-- Uploaded materials (BYO-material)
CREATE TABLE IF NOT EXISTS uploaded_materials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_type VARCHAR(50) NOT NULL CHECK (file_type IN ('pdf', 'markdown', 'text', 'slides')),
    file_path TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'compiled', 'failed')),
    compiled_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Concept packs (preloaded and compiled)
CREATE TABLE IF NOT EXISTS concept_packs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    uploaded_material_id UUID REFERENCES uploaded_materials(id) ON DELETE SET NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    preloaded_brief_json JSONB NOT NULL,
    canonical_acts_json JSONB NOT NULL,
    confusion_hotspots_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    widget_presets_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    version VARCHAR(50) NOT NULL DEFAULT '1.0.0',
    is_builtin BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Syllabus chunks for Tier 1 knowledge (pgvector + BM25)
CREATE TABLE IF NOT EXISTS syllabus_chunks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    concept_pack_id UUID NOT NULL REFERENCES concept_packs(id) ON DELETE CASCADE,
    uploaded_material_id UUID REFERENCES uploaded_materials(id) ON DELETE SET NULL,
    chunk_text TEXT NOT NULL,
    embedding vector(1536),  -- pgvector embedding
    page_number INTEGER,
    section_title VARCHAR(255),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create pgvector HNSW index on syllabus_chunks (works accurately from row 0)
CREATE INDEX IF NOT EXISTS idx_syllabus_chunks_embedding ON syllabus_chunks USING hnsw (embedding vector_cosine_ops);

-- Create BM25 index on syllabus_chunks
CREATE INDEX IF NOT EXISTS idx_syllabus_chunks_search ON syllabus_chunks USING gin (to_tsvector('english', chunk_text));

-- Educator personas
CREATE TABLE IF NOT EXISTS educator_personas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    creator_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    description TEXT,
    is_builtin BOOLEAN DEFAULT false,
    pedagogical_knobs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    language_mode VARCHAR(50) NOT NULL DEFAULT 'en' CHECK (language_mode IN ('en', 'hi', 'hinglish')),
    voice_profile_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    prompt_version VARCHAR(50) NOT NULL DEFAULT 'v1',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Student skill states (BKT mastery)
CREATE TABLE IF NOT EXISTS student_skill_states (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    skill_id UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    p_mastery NUMERIC(5,4) NOT NULL DEFAULT 0.0 CHECK (p_mastery >= 0 AND p_mastery <= 1),
    last_practiced_at TIMESTAMP WITH TIME ZONE,
    next_review_at TIMESTAMP WITH TIME ZONE,
    error_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (student_id, skill_id)
);

-- Lesson sessions
CREATE TABLE IF NOT EXISTS lesson_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    educator_persona_id UUID REFERENCES educator_personas(id) ON DELETE SET NULL,
    concept_pack_id UUID REFERENCES concept_packs(id) ON DELETE SET NULL,
    subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
    langgraph_thread_id VARCHAR(255) UNIQUE,
    active_turn_epoch INTEGER NOT NULL DEFAULT 0,
    scene_graph_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    agenda_stack_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(50) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'error')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE
);

-- Board snapshots
CREATE TABLE IF NOT EXISTS board_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES lesson_sessions(id) ON DELETE CASCADE,
    seq_id INTEGER NOT NULL,
    turn_epoch INTEGER NOT NULL,
    scene_graph_json JSONB NOT NULL,
    board_ops_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (session_id, seq_id)
);

-- Board interrupts
CREATE TABLE IF NOT EXISTS board_interrupts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES lesson_sessions(id) ON DELETE CASCADE,
    seq_id INTEGER NOT NULL,
    turn_epoch INTEGER NOT NULL,
    interrupt_type VARCHAR(50) NOT NULL CHECK (interrupt_type IN ('rub', 'rewind', 'scratchpad', 'archive_stage', 'circle_to_ask')),
    target_block_id VARCHAR(255),
    highlighted_span TEXT,
    ink_region JSONB,
    resolved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Session revision packs
CREATE TABLE IF NOT EXISTS session_revision_packs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES lesson_sessions(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    markdown_content TEXT NOT NULL,
    katex_content TEXT,
    flashcards_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Step attempts (verifier)
CREATE TABLE IF NOT EXISTS step_attempts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID NOT NULL REFERENCES lesson_sessions(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    problem_id UUID,  -- Will reference problems table when created
    step_index INTEGER NOT NULL,
    input_source VARCHAR(50) NOT NULL CHECK (input_source IN ('typed', 'ocr', 'voice')),
    latex TEXT NOT NULL,
    verdict VARCHAR(50) NOT NULL CHECK (verdict IN ('correct', 'wrong', 'not_verified')),
    error_type VARCHAR(100),
    latency_ms INTEGER,
    provenance_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Viva assessments
CREATE TABLE IF NOT EXISTS viva_assessments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    attempt_id UUID REFERENCES step_attempts(id) ON DELETE CASCADE,
    mode VARCHAR(50) NOT NULL CHECK (mode IN ('voice', 'avatar', 'peer')),
    transcript TEXT,
    rubric_score NUMERIC(5,2),
    twin_passed BOOLEAN,
    flag_suggested BOOLEAN DEFAULT false,
    flag_reasons_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    audio_file_path TEXT,
    audio_expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- LLM usage events (OmniRoute telemetry)
CREATE TABLE IF NOT EXISTS llm_usage_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID REFERENCES lesson_sessions(id) ON DELETE CASCADE,
    model VARCHAR(255) NOT NULL,
    tier VARCHAR(50) NOT NULL CHECK (tier IN ('T0', 'T1', 'T2', 'T3')),
    prompt_version VARCHAR(50),
    canonical_cache_hit BOOLEAN DEFAULT false,
    hedged_won BOOLEAN DEFAULT false,
    ttft_ms INTEGER,
    token_count_prompt INTEGER NOT NULL DEFAULT 0,
    token_count_completion INTEGER NOT NULL DEFAULT 0,
    equivalent_cost NUMERIC(10,6) NOT NULL DEFAULT 0.0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Knowledge fetch cache (Tier 1/2)
CREATE TABLE IF NOT EXISTS knowledge_fetch_cache (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    query_hash VARCHAR(64) NOT NULL UNIQUE,
    query_text TEXT NOT NULL,
    result_json JSONB NOT NULL,
    tier VARCHAR(50) NOT NULL CHECK (tier IN ('T0', 'T1', 'T2')),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_consent_records_user ON consent_records(user_id);
CREATE INDEX IF NOT EXISTS idx_skills_subject ON skills(subject_id);
CREATE INDEX IF NOT EXISTS idx_skill_prerequisites_skill ON skill_prerequisites(skill_id);
CREATE INDEX IF NOT EXISTS idx_skill_prerequisites_prereq ON skill_prerequisites(prerequisite_id);
CREATE INDEX IF NOT EXISTS idx_uploaded_materials_user ON uploaded_materials(user_id);
CREATE INDEX IF NOT EXISTS idx_concept_packs_subject ON concept_packs(subject_id);
CREATE INDEX IF NOT EXISTS idx_syllabus_chunks_pack ON syllabus_chunks(concept_pack_id);
CREATE INDEX IF NOT EXISTS idx_educator_personas_builtin ON educator_personas(is_builtin);
CREATE INDEX IF NOT EXISTS idx_student_skill_states_student ON student_skill_states(student_id);
CREATE INDEX IF NOT EXISTS idx_student_skill_states_skill ON student_skill_states(skill_id);
CREATE INDEX IF NOT EXISTS idx_lesson_sessions_user ON lesson_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_lesson_sessions_thread ON lesson_sessions(langgraph_thread_id);
CREATE INDEX IF NOT EXISTS idx_board_snapshots_session ON board_snapshots(session_id);
CREATE INDEX IF NOT EXISTS idx_board_snapshots_seq ON board_snapshots(seq_id);
CREATE INDEX IF NOT EXISTS idx_board_interrupts_session ON board_interrupts(session_id);
CREATE INDEX IF NOT EXISTS idx_step_attempts_session ON step_attempts(session_id);
CREATE INDEX IF NOT EXISTS idx_llm_usage_session ON llm_usage_events(session_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_cache_hash ON knowledge_fetch_cache(query_hash);
CREATE INDEX IF NOT EXISTS idx_knowledge_cache_expires ON knowledge_fetch_cache(expires_at);

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply updated_at triggers
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_concept_packs_updated_at ON concept_packs;
CREATE TRIGGER update_concept_packs_updated_at BEFORE UPDATE ON concept_packs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_educator_personas_updated_at ON educator_personas;
CREATE TRIGGER update_educator_personas_updated_at BEFORE UPDATE ON educator_personas FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_lesson_sessions_updated_at ON lesson_sessions;
CREATE TRIGGER update_lesson_sessions_updated_at BEFORE UPDATE ON lesson_sessions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Insert built-in subjects
INSERT INTO subjects (slug, name, description) VALUES
    ('maths', 'Mathematics', 'Class 11-12 & JEE Mathematics'),
    ('physics', 'Physics', 'Class 11-12 & JEE Physics'),
    ('chemistry', 'Chemistry', 'Class 11-12 & JEE Chemistry'),
    ('cs_python', 'Computer Science (Python)', 'Python programming and algorithms'),
    ('ml_ai', 'Machine Learning & AI', 'Machine learning fundamentals and AI concepts'),
    ('biology', 'Biology', 'Class 11-12 Biology'),
    ('economics', 'Economics', 'Micro and Macro Economics')
ON CONFLICT (slug) DO NOTHING;

-- Insert built-in educator personas
INSERT INTO educator_personas (slug, display_name, description, is_builtin, pedagogical_knobs_json, language_mode, voice_profile_json, prompt_version) VALUES
    ('chalkboard_professor', 'Chalkboard Professor', 'Traditional step-by-step explanation style', true, '{"strictness": 0.9, "intuition_density": 0.3, "pacing": 0.8}'::jsonb, 'en', '{"voice": "en-US-AriaNeural"}'::jsonb, 'v1'),
    ('intuition_storyteller', 'Intuition Storyteller', 'Concepts through stories and analogies', true, '{"strictness": 0.7, "intuition_density": 0.9, "pacing": 0.9}'::jsonb, 'en', '{"voice": "en-US-JennyNeural"}'::jsonb, 'v1'),
    ('socratic_mentor', 'Socratic Mentor', 'Guided discovery through questions', true, '{"strictness": 0.8, "intuition_density": 0.5, "pacing": 0.7}'::jsonb, 'en', '{"voice": "en-US-GuyNeural"}'::jsonb, 'v1'),
    ('hinglish_peer_tutor', 'Hinglish Peer Tutor', 'Friendly peer-style teaching in Hinglish', true, '{"strictness": 0.6, "intuition_density": 0.8, "pacing": 0.8}'::jsonb, 'hinglish', '{"voice": "hi-IN-MadhurNeural"}'::jsonb, 'v1'),
    ('exam_interview_coach', 'Exam Interview Coach', 'Focused on exam strategies and interview prep', true, '{"strictness": 0.95, "intuition_density": 0.2, "pacing": 0.6}'::jsonb, 'en', '{"voice": "en-US-RyanNeural"}'::jsonb, 'v1'),
    ('confused_junior', 'Confused Junior', 'Role-reversal mode for teach-back', true, '{"strictness": 0.5, "intuition_density": 0.7, "pacing": 0.9}'::jsonb, 'en', '{"voice": "en-US-AriaNeural"}'::jsonb, 'v1')
ON CONFLICT (slug) DO NOTHING;

-- Create a default admin user (for development only)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE username = 'admin') THEN
        INSERT INTO users (username, email, role, is_active) VALUES
            ('admin', 'admin@edudata.dev', 'admin', true);
    END IF;
END $$;

COMMENT ON TABLE users IS 'User accounts for EduAI platform';
COMMENT ON TABLE consent_records IS 'DPDP 2025 and EU AI Act compliance consent tracking';
COMMENT ON TABLE subjects IS 'Multi-subject support for EduAI';
COMMENT ON TABLE skills IS 'Knowledge components for each subject';
COMMENT ON TABLE skill_prerequisites IS 'DAG of skill dependencies';
COMMENT ON TABLE uploaded_materials IS 'Bring-Your-Own-Material uploads';
COMMENT ON TABLE concept_packs IS 'Preloaded and compiled concept packs';
COMMENT ON TABLE syllabus_chunks IS 'Tier 1 knowledge base with pgvector embeddings';
COMMENT ON TABLE educator_personas IS 'Configurable educator personas';
COMMENT ON TABLE student_skill_states IS 'BKT mastery tracking for students';
COMMENT ON TABLE lesson_sessions IS 'Lesson sessions with LangGraph thread tracking';
COMMENT ON TABLE board_snapshots IS 'Board state snapshots for replay';
COMMENT ON TABLE board_interrupts IS 'Board interrupt events (rub, rewind, etc.)';
COMMENT ON TABLE session_revision_packs IS 'Auto-distilled revision materials';
COMMENT ON TABLE step_attempts IS 'Student step attempts with verifier results';
COMMENT ON TABLE viva_assessments IS 'Oral viva assessments';
COMMENT ON TABLE llm_usage_events IS 'OmniRoute LLM usage telemetry';
COMMENT ON TABLE knowledge_fetch_cache IS 'Tier 1/2 knowledge fetch cache';
