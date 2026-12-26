import { Module } from '@nestjs/common';
import { LibraryController } from './library.controller';
import { LibraryService } from './library.service';
import { YoutubeService } from './youtube.service';

@Module({
  controllers: [LibraryController],
  providers: [LibraryService, YoutubeService],
})
export class LibraryModule {}
