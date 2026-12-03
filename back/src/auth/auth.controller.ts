import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { FastifyRequest } from 'fastify';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  login(@Body() body: { username?: unknown; password?: unknown } | undefined) {
    return { token: this.authService.login(body?.username, body?.password) };
  }

  @Get('session')
  @UseGuards(AuthGuard)
  session() {
    return { authenticated: true };
  }

  @Post('logout')
  @UseGuards(AuthGuard)
  logout(@Req() request: FastifyRequest) {
    const token = request.headers.authorization!.slice('Bearer '.length);
    this.authService.logout(token);
    return { success: true };
  }
}
