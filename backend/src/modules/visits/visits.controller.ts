import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import { RateLimit } from '../auth/decorators/rate-limit.decorator';
import { VisitsService } from './visits.service';

export class VisitDto {
  @IsUUID('4') visitor_id: string;
  @IsOptional() @IsBoolean() has_account?: boolean;
}

@Public()
@Controller('visits')
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  // A whole college can share one address, so the limit is generous.
  @Post()
  @HttpCode(204)
  @RateLimit({ key: 'site-visit', maximum: 1000, windowSeconds: 3600, scope: 'ip' })
  async record(@Body() dto: VisitDto): Promise<void> {
    if (dto.has_account) await this.visits.forget(dto.visitor_id);
    else await this.visits.record(dto.visitor_id);
  }
}
