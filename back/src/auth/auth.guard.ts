import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { FastifyRequest } from 'fastify';
import { AuthService } from './auth.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const header = request.headers.authorization;
    const match = header?.match(/^Bearer ([a-f0-9]{64})$/);
    if (!match || !this.authService.validate(match[1])) {
      throw new UnauthorizedException('Token invalide ou expiré.');
    }
    return true;
  }
}
