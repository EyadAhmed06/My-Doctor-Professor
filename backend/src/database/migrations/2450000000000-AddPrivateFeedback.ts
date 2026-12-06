import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPrivateFeedback2450000000000 implements MigrationInterface {
  name = 'AddPrivateFeedback2450000000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE feedback_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id uuid REFERENCES users(id) ON DELETE CASCADE,
        client_id uuid NOT NULL,
        channel varchar(10) NOT NULL DEFAULT 'FEEDBACK' CHECK(channel IN ('FEEDBACK','SUPPORT')),
        category varchar(30), impact varchar(10) CHECK(impact IN ('BLOCKED','LIMITED','QUESTION')),
        reference varchar(200), contact_name varchar(100), contact_email varchar(254),
        guest_key_hash char(64), guest_expires_at timestamptz(3),
        assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
        resolution_confirmed_at timestamptz(3),
        CHECK(owner_id IS NOT NULL OR (channel='SUPPORT' AND guest_key_hash IS NOT NULL AND guest_expires_at IS NOT NULL AND contact_email IS NOT NULL)),
        CHECK(channel='FEEDBACK' OR (category IS NOT NULL AND category IN ('PAYMENT_ACCESS','DEVICE_APPROVAL','PASSWORD_RECOVERY','LOGIN','CONTENT_ACCESS','OTHER') AND impact IS NOT NULL)),
        kind varchar(20) NOT NULL CHECK (kind IN ('BUG','IDEA','IMPROVEMENT','CONTENT','OTHER')),
        area varchar(30) NOT NULL CHECK (area IN ('GENERAL','HOME_AUTH','COURSES','PRACTICE','EXAMS','FLASHCARDS','STUDY_PLAN','UI_UX','PERFORMANCE','OTHER')),
        title varchar(160) NOT NULL CHECK (char_length(title) BETWEEN 5 AND 160),
        description text NOT NULL CHECK (char_length(description) BETWEEN 10 AND 8000),
        steps text, expected text, source_path varchar(500),
        context jsonb NOT NULL DEFAULT '{}'::jsonb,
        status varchar(25) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_REVIEW','PLANNED','IN_PROGRESS','NEEDS_INFO','RESOLVED','CLOSED')),
        version integer NOT NULL DEFAULT 1,
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
        updated_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
        UNIQUE(owner_id,client_id)
      );
      CREATE UNIQUE INDEX idx_feedback_guest_client ON feedback_requests(client_id) WHERE owner_id IS NULL;
      CREATE INDEX idx_feedback_channel ON feedback_requests(channel,status,updated_at DESC);
      CREATE INDEX idx_feedback_owner_updated ON feedback_requests(owner_id,updated_at DESC,id);
      CREATE INDEX idx_feedback_status_updated ON feedback_requests(status,updated_at DESC,id);
      CREATE TABLE feedback_messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        position bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
        request_id uuid NOT NULL REFERENCES feedback_requests(id) ON DELETE CASCADE,
        client_id uuid,
        author_id uuid REFERENCES users(id) ON DELETE SET NULL,
        author_role varchar(20) NOT NULL CHECK (author_role IN ('STUDENT','SYSTEM_ADMIN','GUEST')),
        kind varchar(10) NOT NULL DEFAULT 'COMMENT' CHECK (kind IN ('COMMENT','STATUS','EDIT')),
        body text NOT NULL DEFAULT '' CHECK (char_length(body)<=8000),
        previous_status varchar(25), new_status varchar(25),
        version integer NOT NULL DEFAULT 1,
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
        edited_at timestamptz(3), deleted_at timestamptz(3),
        UNIQUE(request_id,client_id), UNIQUE(id,request_id)
      );
      CREATE INDEX idx_feedback_messages_request ON feedback_messages(request_id,created_at,id);
      CREATE TABLE feedback_attachments (
        id uuid PRIMARY KEY,
        request_id uuid NOT NULL REFERENCES feedback_requests(id) ON DELETE CASCADE,
        message_id uuid,
        uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
        filename varchar(200) NOT NULL, mime_type varchar(100) NOT NULL,
        storage_key varchar(64) NOT NULL UNIQUE,
        size integer NOT NULL CHECK(size>0 AND size<=10485760),
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
        FOREIGN KEY(message_id,request_id) REFERENCES feedback_messages(id,request_id) ON DELETE CASCADE
      );
      CREATE INDEX idx_feedback_attachments_request ON feedback_attachments(request_id,message_id);
      CREATE TABLE feedback_reads (
        request_id uuid NOT NULL REFERENCES feedback_requests(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        read_at timestamptz(3) NOT NULL,
        PRIMARY KEY(request_id,user_id)
      );
      CREATE TABLE feedback_file_cleanup (
        storage_key varchar(64) PRIMARY KEY,
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp()
      );
      CREATE FUNCTION queue_feedback_file_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO feedback_file_cleanup(storage_key) VALUES (OLD.storage_key) ON CONFLICT DO NOTHING;
        RETURN OLD;
      END $$;
      CREATE TRIGGER feedback_attachment_cleanup BEFORE DELETE ON feedback_attachments
        FOR EACH ROW EXECUTE FUNCTION queue_feedback_file_cleanup();
    `);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      DROP TRIGGER feedback_attachment_cleanup ON feedback_attachments;
      DROP FUNCTION queue_feedback_file_cleanup();
      DROP TABLE feedback_reads, feedback_attachments, feedback_messages, feedback_requests, feedback_file_cleanup;
    `);
  }
}
