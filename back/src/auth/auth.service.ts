import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, timingSafeEqual, createHash } from 'crypto';

const SESSION_DURATION_MS = 60 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly username: string;
  private readonly password: string;
  private readonly sessions = new Map<string, number>();

  constructor(config: ConfigService) {
    const username = config.get<string>('AUTH_USERNAME');
    const password = config.get<string>('AUTH_PASSWORD');
    if (!username || !password) {
      throw new Error('AUTH_USERNAME et AUTH_PASSWORD doivent être définis.');
    }
    this.username = username;
    this.password = password;
  }

  login(username: unknown, password: unknown): string {
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      !this.equals(username, this.username) ||
      !this.equals(password, this.password)
    ) {
      throw new UnauthorizedException('Identifiants invalides.');
    }

    const now = Date.now();
    for (const [token, expiresAt] of this.sessions) {
      if (expiresAt <= now) this.sessions.delete(token);
    }
    const token = randomBytes(32).toString('hex');
    this.sessions.set(token, now + SESSION_DURATION_MS);
    return token;
  }

  validate(token: string): boolean {
    const expiresAt = this.sessions.get(token);
    if (!expiresAt) return false;
    if (expiresAt <= Date.now()) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }

  logout(token: string): void {
    this.sessions.delete(token);
  }

  private equals(value: string, expected: string): boolean {
    const hash = (input: string) => createHash('sha256').update(input).digest();
    return timingSafeEqual(hash(value), hash(expected));
  }
}
