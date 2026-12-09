import { Module } from '@nestjs/common';
import { FamiliesModule } from '../families/families.module';
import { AdminController, SystemAdminGuard } from './admin.controller';
import { AdminService } from './admin.service';

@Module({ imports: [FamiliesModule], controllers: [AdminController], providers: [AdminService, SystemAdminGuard] })
export class AdminModule {}
