import { Module } from '@nestjs/common';
import { FamiliesModule } from '../families/families.module';
import { AdminController, SystemAdminGuard } from './admin.controller';
import { AdminService } from './admin.service';
import { FamilyAdminService } from './family-admin.service';
import { MetricsService } from './metrics.service';

@Module({ imports: [FamiliesModule], controllers: [AdminController], providers: [AdminService, FamilyAdminService, MetricsService, SystemAdminGuard] })
export class AdminModule {}
