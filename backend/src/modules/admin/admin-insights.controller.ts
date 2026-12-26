import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import { AdminInsightsService } from './admin-insights.service';
import { PendingPaymentDto, SegmentReminderDto } from './dtos/admin.dto';

const uuid = new ParseUUIDPipe({ version: '4' });

/**
 * Answers the owner's questions. Teaching content stays closed to administrators, so
 * settling a waiting payment is the only bundle action available here.
 */
@Controller('admin/insights')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SYSTEM_ADMIN)
export class AdminInsightsController {
  constructor(private readonly insights: AdminInsightsService) {}

  @Get('today')
  today() {
    return this.insights.today();
  }

  @Get('segments')
  segments() {
    return this.insights.segments();
  }

  @Get('payments')
  payments() {
    return this.insights.payments();
  }

  @Post('payments/confirm')
  @HttpCode(200)
  confirmPayment(@Body() dto: PendingPaymentDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.insights.settlePayment(dto, true, actor);
  }

  @Post('payments/cancel')
  @HttpCode(200)
  cancelPayment(@Body() dto: PendingPaymentDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.insights.settlePayment(dto, false, actor);
  }

  @Get('content')
  content() {
    return this.insights.content();
  }

  @Get('students/:studentId')
  student(@Param('studentId', uuid) id: string) {
    return this.insights.student(id);
  }

  @Post('reminders')
  @HttpCode(200)
  remindSegment(@Body() dto: SegmentReminderDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.insights.remindSegment(dto.segment, actor);
  }

  @Post('students/:studentId/reminder')
  @HttpCode(200)
  remindStudent(@Param('studentId', uuid) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.insights.remindStudent(id, actor);
  }

  @Post('questions/:questionId/tell-doctor')
  @HttpCode(200)
  tellDoctor(@Param('questionId', uuid) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.insights.tellDoctor(id, actor);
  }
}
