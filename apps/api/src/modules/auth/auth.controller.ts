import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { config } from '../../config';
import { AllowPendingPassword, CurrentUser, Meta, Public, type AuthUser, type RequestMeta } from '../../common/context';
import { ActivateDto, ChangePasswordDto, LoginDto, RefreshDto, RegisterDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Public()
// 10 tentativas/min por IP (relaxado só na suíte de testes)
@Throttle({ default: { limit: config.isTest ? 10_000 : 10, ttl: 60_000 } })
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({ summary: 'Cria conta e já devolve a sessão' })
  register(@Body() dto: RegisterDto, @Meta() meta: RequestMeta) {
    return this.auth.register(dto, meta);
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Login com e-mail e senha' })
  login(@Body() dto: LoginDto, @Meta() meta: RequestMeta) {
    return this.auth.login(dto, meta);
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Troca refresh token por novo par (rotação)' })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Get('activation/:token')
  @ApiOperation({ summary: 'Confere um link de ativação e devolve nome e e-mail da conta' })
  activationInfo(@Param('token') token: string) {
    return this.auth.activationInfo(token);
  }

  @Post('activate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ativa a conta criada pelo admin definindo a senha; já devolve a sessão' })
  activate(@Body() dto: ActivateDto, @Meta() meta: RequestMeta) {
    return this.auth.activate(dto, meta);
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Encerra a sessão (revoga a cadeia do refresh token)' })
  async logout(@Body() dto: RefreshDto) {
    await this.auth.logout(dto.refreshToken);
  }
}

@ApiTags('Usuário')
@ApiBearerAuth()
@Throttle({ default: { limit: config.isTest ? 10_000 : 10, ttl: 60_000 } })
@Controller('me')
export class PasswordController {
  constructor(private readonly auth: AuthService) {}

  @Post('password')
  @HttpCode(200)
  @AllowPendingPassword()
  @ApiOperation({ summary: 'Troca a senha (encerra as outras sessões e devolve uma sessão nova)' })
  change(@CurrentUser() u: AuthUser, @Body() dto: ChangePasswordDto, @Meta() meta: RequestMeta) {
    return this.auth.changePassword(u.id, dto, meta);
  }
}
