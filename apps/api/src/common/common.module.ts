import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { PresenceService } from './presence.service';
import { StorageService } from './storage.service';
import { TokenService } from './token.service';
import { VisibilityService } from './visibility.service';

@Global()
@Module({
  providers: [AuditService, TokenService, VisibilityService, StorageService, PresenceService],
  exports: [AuditService, TokenService, VisibilityService, StorageService, PresenceService],
})
export class CommonModule {}
