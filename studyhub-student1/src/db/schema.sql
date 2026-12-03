-- StudyHub – schema PostgreSQL (prototip, Etapa 3)
-- Rulare: npm run db:init  (recreează schema și încarcă datele de demonstrație)

DROP TABLE IF EXISTS import_logs, attempt_answers, attempts, test_questions, tests,
  answer_options, questions, chapters, subject_teachers, subjects, users, session CASCADE;
DROP TYPE IF EXISTS user_role, difficulty_level, test_type;

CREATE TYPE user_role AS ENUM ('student', 'teacher', 'admin');
CREATE TYPE difficulty_level AS ENUM ('easy', 'medium', 'hard');
CREATE TYPE test_type AS ENUM ('teacher', 'practice');

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  email         VARCHAR(254) NOT NULL UNIQUE,
  full_name     VARCHAR(100) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  role          user_role NOT NULL DEFAULT 'student',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE subjects (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(500),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE subject_teachers (
  subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (subject_id, user_id)
);

CREATE TABLE chapters (
  id         SERIAL PRIMARY KEY,
  subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name       VARCHAR(100) NOT NULL,
  position   INT NOT NULL DEFAULT 0,
  UNIQUE (subject_id, name)
);

CREATE TABLE questions (
  id          SERIAL PRIMARY KEY,
  chapter_id  INT NOT NULL REFERENCES chapters(id) ON DELETE RESTRICT,
  author_id   INT NOT NULL REFERENCES users(id),
  text        VARCHAR(1000) NOT NULL,
  difficulty  difficulty_level NOT NULL,
  explanation VARCHAR(1000),
  text_hash   CHAR(64) NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- un duplicat activ = același text normalizat în același capitol
CREATE UNIQUE INDEX questions_unique_active ON questions (chapter_id, text_hash) WHERE is_active;
CREATE INDEX questions_chapter_idx ON questions (chapter_id);

CREATE TABLE answer_options (
  id          SERIAL PRIMARY KEY,
  question_id INT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  text        VARCHAR(300) NOT NULL,
  is_correct  BOOLEAN NOT NULL DEFAULT FALSE,
  position    INT NOT NULL
);
-- cel mult o variantă corectă per întrebare (regula „exact una” e verificată și în serviciu)
CREATE UNIQUE INDEX one_correct_option ON answer_options (question_id) WHERE is_correct;

CREATE TABLE tests (
  id                 SERIAL PRIMARY KEY,
  subject_id         INT NOT NULL REFERENCES subjects(id),
  created_by         INT NOT NULL REFERENCES users(id),
  title              VARCHAR(150) NOT NULL,
  type               test_type NOT NULL,
  time_limit_seconds INT CHECK (time_limit_seconds IS NULL OR time_limit_seconds > 0),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE test_questions (
  test_id     INT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  question_id INT NOT NULL REFERENCES questions(id),
  position    INT NOT NULL,
  PRIMARY KEY (test_id, question_id)
);

CREATE TABLE attempts (
  id            SERIAL PRIMARY KEY,
  test_id       INT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  student_id    INT NOT NULL REFERENCES users(id),
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at   TIMESTAMPTZ,
  correct_count INT,
  total_count   INT NOT NULL
);
CREATE INDEX attempts_student_idx ON attempts (student_id, finished_at);

CREATE TABLE attempt_answers (
  attempt_id         INT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id        INT NOT NULL REFERENCES questions(id),
  selected_option_id INT REFERENCES answer_options(id),
  is_correct         BOOLEAN NOT NULL,
  PRIMARY KEY (attempt_id, question_id)
);
CREATE INDEX attempt_answers_question_idx ON attempt_answers (question_id);

CREATE TABLE import_logs (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id),
  subject_id INT NOT NULL REFERENCES subjects(id),
  filename   VARCHAR(255) NOT NULL,
  imported   INT NOT NULL,
  skipped    INT NOT NULL,
  rejected   INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- tabelă pentru sesiuni (format connect-pg-simple)
CREATE TABLE session (
  sid    VARCHAR NOT NULL PRIMARY KEY,
  sess   JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX session_expire_idx ON session (expire);
