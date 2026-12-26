import { Module } from '@nestjs/common';
import { QuestionsModule } from '../questions/questions.module';
import { LectureAiService } from './lecture-ai.service';
import { LectureHelperController } from './lecture-helper.controller';
import { LectureHelperService } from './lecture-helper.service';

@Module({
  imports: [QuestionsModule],
  controllers: [LectureHelperController],
  providers: [LectureHelperService, LectureAiService],
})
export class LectureHelperModule {}
