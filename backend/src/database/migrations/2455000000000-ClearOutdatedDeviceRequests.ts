import { MigrationInterface, QueryRunner } from 'typeorm';

export class ClearOutdatedDeviceRequests2455000000000 implements MigrationInterface {
  name = 'ClearOutdatedDeviceRequests2455000000000';
  async up(q: QueryRunner): Promise<void> {
    // Requests left from the one-device rule. These students still have a free
    // place, so their next sign-in is accepted without a review. Requests from
    // accounts that already use two devices stay for the administrator.
    await q.query(`
      UPDATE device_access_requests request
      SET status='CANCELLED',reviewed_at=CURRENT_TIMESTAMP
      WHERE request.status='PENDING'
        AND (SELECT COUNT(*) FROM trusted_devices device
             WHERE device.user_id=request.user_id AND device.status='ACTIVE') < 2
    `);
  }
  async down(): Promise<void> {
    // The cancelled requests are not needed: the devices can sign in directly.
  }
}
