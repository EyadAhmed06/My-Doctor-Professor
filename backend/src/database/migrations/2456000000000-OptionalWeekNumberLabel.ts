import { MigrationInterface, QueryRunner } from 'typeorm';

export class OptionalWeekNumberLabel2456000000000 implements MigrationInterface {
  name = 'OptionalWeekNumberLabel2456000000000';
  async up(q: QueryRunner): Promise<void> {
    // The number still orders the weeks. This only decides whether "Week N" is
    // shown with the name; existing weeks keep showing it.
    await q.query(`ALTER TABLE weeks ADD COLUMN show_number boolean NOT NULL DEFAULT TRUE`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE weeks DROP COLUMN show_number`);
  }
}
