import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { VisitDto, VisitsController } from './visits.controller';
import type { VisitsService } from './visits.service';

describe('VisitsController', () => {
  const visits = { record: jest.fn(), forget: jest.fn() };
  const controller = new VisitsController(visits as unknown as VisitsService);
  const visitor_id = '11111111-1111-4111-8111-111111111111';
  beforeEach(() => jest.clearAllMocks());

  it('counts a visitor, and forgets one who has an account', async () => {
    await controller.record({ visitor_id });
    expect(visits.record).toHaveBeenCalledWith(visitor_id);
    expect(visits.forget).not.toHaveBeenCalled();
    await controller.record({ visitor_id, has_account: true });
    expect(visits.forget).toHaveBeenCalledWith(visitor_id);
    expect(visits.record).toHaveBeenCalledTimes(1);
  });

  it('accepts only a random id', () => {
    expect(validateSync(plainToInstance(VisitDto, { visitor_id: 'someone@example.test' }))).not.toHaveLength(0);
    expect(validateSync(plainToInstance(VisitDto, { visitor_id }))).toHaveLength(0);
  });
});
