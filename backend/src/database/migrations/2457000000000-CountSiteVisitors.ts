import { MigrationInterface, QueryRunner } from 'typeorm';

export class CountSiteVisitors2457000000000 implements MigrationInterface {
  name = 'CountSiteVisitors2457000000000';
  async up(q: QueryRunner): Promise<void> {
    // One row per browser per day. The id is random and made by the browser:
    // no name, account, address or page is stored with it.
    await q.query(`CREATE TABLE site_visits (
      visitor_id uuid NOT NULL,
      visited_on date NOT NULL,
      PRIMARY KEY (visitor_id, visited_on)
    )`);
    await q.query(`CREATE INDEX idx_site_visits_day ON site_visits (visited_on)`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE site_visits`);
  }
}
