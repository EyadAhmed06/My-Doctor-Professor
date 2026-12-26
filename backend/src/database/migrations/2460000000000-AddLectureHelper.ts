import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLectureHelper2460000000000 implements MigrationInterface {
  name = 'AddLectureHelper2460000000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE lecture_helper_settings (
        id boolean PRIMARY KEY DEFAULT true CHECK(id),
        access varchar(10) NOT NULL DEFAULT 'ADMIN' CHECK(access IN ('OFF','ADMIN','STAFF','STUDENTS')),
        daily_lectures integer NOT NULL DEFAULT 3 CHECK(daily_lectures BETWEEN 1 AND 50),
        monthly_budget_usd numeric(8,2) NOT NULL DEFAULT 5 CHECK(monthly_budget_usd BETWEEN 0 AND 1000),
        updated_at timestamptz(3) NOT NULL DEFAULT clock_timestamp()
      );
      INSERT INTO lecture_helper_settings DEFAULT VALUES;
      CREATE TABLE lecture_helper_lectures (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title varchar(200) NOT NULL,
        status varchar(12) NOT NULL DEFAULT 'PROCESSING' CHECK(status IN ('PROCESSING','READY','FAILED')),
        failure varchar(30),
        attempts integer NOT NULL DEFAULT 1,
        pages jsonb,
        words jsonb NOT NULL DEFAULT '[]'::jsonb,
        notes jsonb,
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
        updated_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
        CHECK(status<>'READY' OR (notes IS NOT NULL AND pages IS NOT NULL)),
        CHECK(status<>'FAILED' OR failure IS NOT NULL)
      );
      CREATE INDEX idx_lecture_helper_owner ON lecture_helper_lectures(owner_id,created_at DESC,id);
      CREATE TABLE lecture_helper_questions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        lecture_id uuid NOT NULL REFERENCES lecture_helper_lectures(id) ON DELETE CASCADE,
        question varchar(1000) NOT NULL,
        answer jsonb NOT NULL,
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp()
      );
      CREATE INDEX idx_lecture_helper_questions ON lecture_helper_questions(lecture_id,created_at,id);
      CREATE TABLE lecture_helper_usage (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid REFERENCES users(id) ON DELETE SET NULL,
        kind varchar(10) NOT NULL CHECK(kind IN ('LECTURE','ASK','FAILED')),
        cost_usd numeric(12,6) NOT NULL CHECK(cost_usd>=0),
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp()
      );
      CREATE INDEX idx_lecture_helper_usage_user ON lecture_helper_usage(user_id,created_at);
      CREATE INDEX idx_lecture_helper_usage_month ON lecture_helper_usage(created_at);
    `);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      `DROP TABLE lecture_helper_usage, lecture_helper_questions, lecture_helper_lectures, lecture_helper_settings`,
    );
  }
}
