import { MigrationInterface, QueryRunner } from 'typeorm';

export class TwoAutomaticStudentDevices2440000000000 implements MigrationInterface {
  name = 'TwoAutomaticStudentDevices2440000000000';
  async up(q: QueryRunner): Promise<void> {
    // Retain the database's existing two-device ceiling and row-locked triggers.
    await q.query('ALTER TABLE users ALTER COLUMN max_active_devices SET DEFAULT 2');
    await q.query("UPDATE users SET max_active_devices=2 WHERE role='STUDENT' AND max_active_devices<2");
  }
  async down(q: QueryRunner): Promise<void> {
    // A rollback must not sign out a legitimately enrolled second device.
    await q.query('ALTER TABLE users ALTER COLUMN max_active_devices SET DEFAULT 1');
  }
}
