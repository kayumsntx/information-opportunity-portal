import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { HttpException, HttpStatus, ValidationPipe } from '@nestjs/common';
import { getJwtSecret } from '../auth/constants/jwt.config.js';
import { RegisterDto } from '../auth/dto/register.dto.js';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter.js';
import { AuthService } from '../auth/auth.service.js';
import { LocalStorageService } from '../storage/local-storage.service.js';

describe('Application Security Hardening Suite', () => {
  const originalEnv = process.env.NODE_ENV;
  const originalJwt = process.env.JWT_SECRET;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    process.env.JWT_SECRET = originalJwt;
  });

  describe('JWT Configuration Security', () => {
    it('throws in production when JWT_SECRET is missing or too short', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      expect(() => getJwtSecret()).toThrow(/FATAL SECURITY ERROR/);

      process.env.JWT_SECRET = 'short';
      expect(() => getJwtSecret()).toThrow(/FATAL SECURITY ERROR/);

      process.env.JWT_SECRET = 'a_very_strong_random_production_secret_key_32_plus_chars';
      expect(getJwtSecret()).toBe('a_very_strong_random_production_secret_key_32_plus_chars');
    });
  });

  describe('DTO Validation & Mass-Assignment Protection', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    it('rejects weak passwords during registration', async () => {
      await expect(
        pipe.transform(
          { email: 'test@example.com', password: 'password123' },
          { type: 'body', metatype: RegisterDto },
        ),
      ).rejects.toThrow();
    });

    it('rejects unexpected mass-assignment properties like role or isAdmin', async () => {
      await expect(
        pipe.transform(
          {
            email: 'test@example.com',
            password: 'StrongPassword123!',
            role: 'SUPER_ADMIN',
          },
          { type: 'body', metatype: RegisterDto },
        ),
      ).rejects.toThrow();
    });

    it('accepts strong valid registration DTO', async () => {
      const result = await pipe.transform(
        { email: 'test@example.com', password: 'StrongPassword123!' },
        { type: 'body', metatype: RegisterDto },
      );
      expect(result.email).toBe('test@example.com');
    });
  });

  describe('Production-Safe Exception Filter', () => {
    it('hides raw internal error messages in production', () => {
      process.env.NODE_ENV = 'production';
      const filter = new AllExceptionsFilter();
      const json = vi.fn();
      const status = vi.fn().mockReturnValue({ json });
      const host = {
        switchToHttp: () => ({
          getResponse: () => ({ status }),
          getRequest: () => ({ method: 'GET', url: '/api/v1/test', headers: {} }),
        }),
      };

      filter.catch(new Error('Prisma P2002: secret db constraint detail'), host as never);

      expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
          message: 'Internal server error',
        }),
      );
    });
  });

  describe('Login Brute-Force Lockout', () => {
    let authService: AuthService;

    beforeEach(() => {
      const mockUserModel = {
        findOne: vi.fn().mockReturnValue({ populate: vi.fn().mockResolvedValue(null) }),
      };
      const mockJwt = { signAsync: vi.fn() };
      authService = new AuthService(
        mockUserModel as never,
        {} as never,
        {} as never,
        {} as never,
        mockJwt as never,
      );
    });

    it('locks out after 5 consecutive failed login attempts', async () => {
      for (let i = 0; i < 5; i++) {
        await expect(
          authService.login({ email: 'victim@example.com', password: 'WrongPassword1!' }),
        ).rejects.toThrow();
      }

      try {
        await authService.login({ email: 'victim@example.com', password: 'WrongPassword1!' });
        expect.fail('Expected 429 lockout');
      } catch (err) {
        expect(err).toBeInstanceOf(HttpException);
        expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      }
    });
  });

  describe('Storage Path Traversal Protection', () => {
    it('ignores path traversal attempts in deleteFile', async () => {
      const storage = new LocalStorageService();
      await expect(storage.deleteFile('/uploads/../../.env')).resolves.toBeUndefined();
    });
  });
});
