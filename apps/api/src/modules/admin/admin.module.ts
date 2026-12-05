import { Module } from '@nestjs/common';
import { AdminController, SystemAdminGuard } from './admin.controller';
import { AdminService } from './admin.service';

@Module({ controllers: [AdminController], providers: [AdminService, SystemAdminGuard] })
export class AdminModule {}
