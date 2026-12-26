import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLibraryVideos2470000000000 implements MigrationInterface {
  name = 'AddLibraryVideos2470000000000';
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE library_videos (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        lecture_id uuid NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
        youtube_id varchar(11) NOT NULL CHECK(youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
        title varchar(200) NOT NULL,
        channel varchar(120),
        added_by uuid REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
        UNIQUE(lecture_id,youtube_id)
      );
    `);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS library_videos`);
  }
}
