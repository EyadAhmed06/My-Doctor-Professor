import { Module } from '@nestjs/common';
import { AcademicModule } from '../academic/academic.module';
import { PublicSupportController } from './public-support.controller';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';

@Module({
  imports: [AcademicModule],
  controllers: [FeedbackController, PublicSupportController],
  providers: [FeedbackService],
})
export class FeedbackModule {}
