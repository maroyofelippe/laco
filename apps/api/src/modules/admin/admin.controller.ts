import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  HttpCode,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { CurrentUser, Meta, type AppRequest, type AuthUser, type RequestMeta } from '../../common/context';
import { Errors } from '../../common/errors';
import { InjectDb, type Db } from '../../db/database';
import type { Role } from '../../db/types';
import { FamiliesService } from '../families/families.service';
import { AdminService } from './admin.service';
import { FamilyAdminService } from './family-admin.service';
import { MetricsService } from './metrics.service';

export class CreateUserDto {
  @ApiProperty({ example: 'Ana' }) @IsString() @Length(2, 120) name: string;
  @ApiProperty({ example: 'ana@exemplo.com' }) @IsEmail() @MaxLength(255) email: string;
  @ApiPropertyOptional({ description: 'Família em que a pessoa já entra ao ativar a conta' }) @IsOptional() @IsUUID() familyId?: string;
  @ApiPropertyOptional({ enum: ['ADMIN', 'MEMBER', 'VIEWER'], default: 'MEMBER' }) @IsOptional() @IsIn(['ADMIN', 'MEMBER', 'VIEWER']) role?: 'ADMIN' | 'MEMBER' | 'VIEWER';
}

export class AdminCreateFamilyDto {
  @ApiProperty({ example: 'Família Royo' }) @IsString() @Length(2, 120) name: string;
}

export class AdminUpdateMemberDto {
  @ApiProperty({ enum: ['ADMIN', 'MEMBER', 'VIEWER'] }) @IsIn(['ADMIN', 'MEMBER', 'VIEWER']) role: Role;
}

export class ConfirmFamilyDto {
  @ApiProperty({ description: 'Nome da família digitado de novo, para confirmar a operação' }) @IsString() @MaxLength(120) confirmName: string;
}

export class AdminAddMemberDto {
  @ApiProperty() @IsUUID() userId: string;
  @ApiProperty({ enum: ['ADMIN', 'MEMBER', 'VIEWER'] }) @IsIn(['ADMIN', 'MEMBER', 'VIEWER']) role: Role;
}

/** Só administradores do sistema (users.is_admin). Consulta o banco a cada chamada: revogar vale na hora. */
@Injectable()
export class SystemAdminGuard implements CanActivate {
  constructor(@InjectDb() private readonly db: Db) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    if (!req.user) throw Errors.unauthorized();
    const u = await this.db.selectFrom('users').select(['is_admin', 'status']).where('id', '=', req.user.id).executeTakeFirst();
    if (!u || !u.is_admin || u.status !== 'ACTIVE') throw Errors.forbidden('Somente o administrador do sistema pode fazer isso.', 'ADMIN_REQUIRED');
    return true;
  }
}

@ApiTags('Administração')
@ApiBearerAuth()
@UseGuards(SystemAdminGuard)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly familiesSvc: FamiliesService, private readonly familyAdmin: FamilyAdminService, private readonly metrics: MetricsService) {}

  @Get('metrics')
  @ApiOperation({ summary: 'Métricas da plataforma, só agregadas (valores em dinheiro a partir de 2 famílias com movimento no período)' })
  platformMetrics() {
    return this.metrics.platform(6);
  }

  @Get('users')
  @ApiOperation({ summary: 'Lista os usuários do sistema' })
  list() {
    return this.admin.listUsers();
  }

  @Get('families')
  @ApiOperation({ summary: 'Famílias com quantidade de pessoas e administradores (sem dados financeiros)' })
  families() {
    return this.familyAdmin.list();
  }

  @Get('families/:id')
  @ApiOperation({ summary: 'Pessoas de uma família (sem dados financeiros)' })
  family(@Param('id', ParseUUIDPipe) id: string) {
    return this.familyAdmin.detail(id);
  }

  @Patch('families/:id/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Muda o papel de uma pessoa (inclusive de administradores; máximo de 2)' })
  async updateMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: AdminUpdateMemberDto, @Meta() meta: RequestMeta) {
    await this.familiesSvc.adminUpdateMember(u.id, id, userId, dto.role, meta);
  }

  @Delete('families/:id/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Tira a pessoa da família (o histórico é mantido)' })
  async removeMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Meta() meta: RequestMeta) {
    await this.familiesSvc.adminRemoveMember(u.id, id, userId, meta);
  }

  @Post('families/:id/reset')
  @HttpCode(204)
  @ApiOperation({ summary: 'Apaga os dados financeiros e mantém família, pessoas e categorias (confirmar com o nome)' })
  async resetFamily(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmFamilyDto, @Meta() meta: RequestMeta) {
    await this.familyAdmin.reset(u.id, id, dto.confirmName, meta);
  }

  @Post('families/:id/delete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exclui a família definitivamente, com as contas de quem só participava dela (confirmar com o nome)' })
  deleteFamily(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmFamilyDto, @Meta() meta: RequestMeta) {
    return this.familyAdmin.remove(u.id, id, dto.confirmName, meta);
  }

  @Post('families')
  @ApiOperation({ summary: 'Cria uma família (com as categorias padrão e sem membros)' })
  createFamily(@CurrentUser() u: AuthUser, @Body() dto: AdminCreateFamilyDto, @Meta() meta: RequestMeta) {
    return this.familiesSvc.createBySystemAdmin(u.id, dto.name, meta);
  }

  @Post('families/:id/members')
  @HttpCode(204)
  @ApiOperation({ summary: 'Inclui uma pessoa já cadastrada na família (no máximo 2 administradores; uma família por pessoa)' })
  async addMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminAddMemberDto, @Meta() meta: RequestMeta) {
    await this.familiesSvc.addExistingUser(u.id, id, dto.userId, dto.role, meta);
  }

  @Post('users')
  @ApiOperation({ summary: 'Cria um usuário pendente e devolve o link de ativação para ser encaminhado' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateUserDto, @Meta() meta: RequestMeta) {
    return this.admin.createUser(u.id, dto, meta);
  }

  @Post('users/:id/activation-link')
  @HttpCode(200)
  @ApiOperation({ summary: 'Gera um novo link de ativação (o anterior deixa de valer)' })
  newLink(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Meta() meta: RequestMeta) {
    return this.admin.newActivationLink(u.id, id, meta);
  }

  @Post('users/:id/block')
  @HttpCode(204)
  @ApiOperation({ summary: 'Bloqueia o acesso (encerra as sessões)' })
  async block(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Meta() meta: RequestMeta) {
    await this.admin.setBlocked(u.id, id, true, meta);
  }

  @Post('users/:id/unblock')
  @HttpCode(204)
  @ApiOperation({ summary: 'Desbloqueia o acesso' })
  async unblock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Meta() meta: RequestMeta) {
    await this.admin.setBlocked(u.id, id, false, meta);
  }

  @Delete('users/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove o usuário (pendente: exclui; com uso: tira o acesso e preserva o histórico)' })
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Meta() meta: RequestMeta) {
    await this.admin.removeUser(u.id, id, meta);
  }
}
