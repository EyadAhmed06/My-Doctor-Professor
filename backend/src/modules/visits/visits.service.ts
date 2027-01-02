import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FORGET_VISITOR_SQL, RECORD_VISIT_SQL, VISITOR_COUNTS_SQL } from './visits.sql';

export interface VisitorCounts {
  today: number; last_7_days: number; previous_7_days: number; total: number; since: string | null;
}

@Injectable()
export class VisitsService {
  constructor(private readonly db: DataSource) {}

  async record(visitorId: string): Promise<void> {
    await this.db.query(RECORD_VISIT_SQL, [visitorId]);
  }

  /** Someone who signs up or signs in is no longer a visitor without an account. */
  async forget(visitorId: string): Promise<void> {
    await this.db.query(FORGET_VISITOR_SQL, [visitorId]);
  }

  async counts(): Promise<VisitorCounts> {
    const [row] = await this.db.query<VisitorCounts[]>(VISITOR_COUNTS_SQL);
    return row;
  }
}
