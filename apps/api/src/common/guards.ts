import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectDb, type Db } from '../db/database';
import { setFamilyScope } from '../db/scope';
import type { Role } from '../db/types';
import { ALLOW_PENDING_PASSWORD, atLeast, IS_PUBLIC, MIN_ROLE, type AppRequest } from './context';
import { Errors } from './errors';
import { PresenceService } from './presence.service';
import { TokenService } from './token.service';

/** Global: exige Bearer válido, exceto em rotas @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly tokens: TokenService, private readonly presence: PresenceService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw Errors.unauthorized();
    req.user = await this.tokens.verifyAccess(token);
    this.presence.touch(req.user.id);
    if (req.user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, [ctx.getHandler(), ctx.getClass()])) {
      throw Errors.forbidden('Troque sua senha provisória para continuar.', 'PASSWORD_CHANGE_REQUIRED');
    }
    return true;
  }
}

const ROLE_PT: Record<Role, string> = { ADMIN: 'administrador(a) da família', MEMBER: 'membro', VIEWER: 'leitor(a)' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global: em toda rota com :familyId confirma que o usuário é membro ATIVO
 * daquela família e aplica @MinRole. Não membro recebe 404 (não revela existência).
 * O administrador do sistema nunca entra em dados de família, mesmo que conste como membro.
 * O leitor só acessa pelo painel web.
 */
@Injectable()
export class FamilyGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, @InjectDb() private readonly db: Db) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const raw = req.params?.familyId;
    const familyId = Array.isArray(raw) ? raw[0] : raw;
    if (!familyId) return true;
    if (!req.user) throw Errors.unauthorized();
    if (!UUID_RE.test(familyId)) throw Errors.notFound('Família');

    const member = await this.db
      .selectFrom('family_members as m')
      .innerJoin('families as f', 'f.id', 'm.family_id')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select(['m.role'])
      .where('m.family_id', '=', familyId)
      .where('m.user_id', '=', req.user.id)
      .where('m.status', '=', 'ACTIVE')
      .where('f.deleted_at', 'is', null)
      .where('u.is_admin', '=', false)
      .executeTakeFirst();
    if (!member) throw Errors.notFound('Família');
    if (member.role === 'VIEWER' && req.user.client !== 'WEB') {
      throw Errors.forbidden('O acesso de leitor é pelo painel web. Entre pelo navegador.', 'VIEWER_WEB_ONLY');
    }

    req.family = { familyId, userId: req.user.id, role: member.role };
    // Daqui em diante o banco só mostra e só aceita linhas desta família (RLS)
    setFamilyScope(familyId);

    const min = this.reflector.getAllAndOverride<Role | undefined>(MIN_ROLE, [ctx.getHandler(), ctx.getClass()]);
    if (min && !atLeast(member.role, min)) {
      throw Errors.forbidden(`Como ${ROLE_PT[member.role]}, você não pode fazer isso nesta família. Fale com quem administra a família.`);
    }
    return true;
  }
}
