import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { Instructor } from '../users/entities/instructor.entity';
import { Student } from '../users/entities/student.entity';
import { SystemAdmin } from '../users/entities/system-admin.entity';
import { User } from '../users/entities/user.entity';
import { UsersModule } from '../users/users.module';
import { AdminController } from './admin.controller';
import { AdminBootstrapController } from './admin-bootstrap.controller';
import { AdminService } from './admin.service';
import { AdminInsightsController } from './admin-insights.controller';
import { AdminInsightsService } from './admin-insights.service';
import { BundlesModule } from '../bundles/bundles.module';
import { VisitsModule } from '../visits/visits.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
 imports:[
  TypeOrmModule.forFeature([User,Student,Instructor,SystemAdmin]),
  UsersModule,AuthModule,NotificationsModule,BundlesModule,VisitsModule,
 ],
 controllers:[AdminInsightsController,AdminController,AdminBootstrapController],
 providers:[AdminService,AdminInsightsService],
 exports:[AdminService],
})
export class AdminModule {}
