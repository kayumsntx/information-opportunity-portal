import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service.js';

function chainable<T>(result: T) {
  const q: any = {
    populate: vi.fn(() => q),
    select: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('AuthService', () => {
  let authService: AuthService;
  let userModel: any;
  let roleModel: any;
  let sessionModel: any;
  let connection: any;
  let jwtService: any;

  beforeEach(() => {
    userModel = {
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(null)),
      create: vi.fn(),
    };
    roleModel = {
      findOneAndUpdate: vi.fn(),
    };
    sessionModel = {
      create: vi.fn(),
      findOne: vi.fn(),
      updateOne: vi.fn(),
      updateMany: vi.fn(),
    };
    const mockSession = {
      withTransaction: vi.fn(async (cb: () => Promise<void>) => cb()),
      endSession: vi.fn(),
    };
    connection = {
      startSession: vi.fn().mockResolvedValue(mockSession),
    };
    jwtService = {
      signAsync: vi.fn().mockResolvedValue('mock_access_token'),
    };

    authService = new AuthService(
      userModel,
      roleModel,
      sessionModel,
      connection,
      jwtService as unknown as JwtService,
    );
  });

  describe('Password Hashing with Argon2id', () => {
    it('should hash a password and verify it correctly', async () => {
      const password = 'SuperSecretPassword123!';
      const hash = await authService.hashPassword(password);

      expect(hash).toContain('$argon2id$');
      expect(await authService.verifyPassword(hash, password)).toBe(true);
      expect(await authService.verifyPassword(hash, 'WrongPassword')).toBe(false);
    });
  });

  describe('User Registration', () => {
    const registerDto = {
      email: 'test@example.com',
      password: 'SecurePassword123!',
      phone: '+1234567890',
      firstName: 'Test',
      lastName: 'User',
      displayName: 'testuser',
    };

    it('should register a new user and assign REGISTERED_USER role', async () => {
      userModel.findOne.mockImplementation(() => chainable(null));
      const mockRole = { _id: 'role-1', name: 'REGISTERED_USER' };
      roleModel.findOneAndUpdate.mockResolvedValue(mockRole);

      const mockUser = {
        _id: 'user-1',
        email: registerDto.email,
        phone: registerDto.phone,
        status: 'ACTIVE',
        emailVerified: false,
        createdAt: new Date(),
        profile: {
          _id: 'profile-1',
          firstName: registerDto.firstName,
          lastName: registerDto.lastName,
          displayName: registerDto.displayName,
          avatarUrl: null,
        },
      };
      userModel.create.mockResolvedValue([mockUser]);
      sessionModel.create.mockResolvedValue({ _id: 'session-1' });

      const result = await authService.register(registerDto);

      expect(userModel.findOne).toHaveBeenCalledWith({ email: registerDto.email });
      expect(connection.startSession).toHaveBeenCalled();
      expect(result.user.email).toBe(registerDto.email);
      expect(result.user.roles).toContain('REGISTERED_USER');
      expect(result.tokens.accessToken).toBe('mock_access_token');
      expect(result.tokens.refreshToken).toBeDefined();
    });

    it('should throw ConflictException on duplicate email', async () => {
      userModel.findOne.mockReturnValueOnce(
        chainable({ _id: 'existing-id', email: registerDto.email }),
      );
      await expect(authService.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should throw ConflictException on duplicate phone', async () => {
      userModel.findOne
        .mockReturnValueOnce(chainable(null))
        .mockReturnValueOnce(chainable({ _id: 'existing-id', phone: registerDto.phone }));
      await expect(authService.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('User Login', () => {
    const loginDto = {
      email: 'user@example.com',
      password: 'SecurePassword123!',
    };

    it('should login successfully with correct password', async () => {
      const passwordHash = await argon2.hash(loginDto.password, {
        type: argon2.argon2id,
      });
      const mockUser = {
        _id: 'user-1',
        email: loginDto.email,
        passwordHash,
        status: 'ACTIVE',
        emailVerified: false,
        createdAt: new Date(),
        profile: { _id: 'profile-1', displayName: 'User' },
        roleIds: [{ _id: 'role-1', name: 'REGISTERED_USER' }],
      };

      userModel.findOne.mockReturnValue(chainable(mockUser));
      sessionModel.create.mockResolvedValue({ _id: 'session-1' });

      const result = await authService.login(loginDto);

      expect(result.user.email).toBe(loginDto.email);
      expect(result.tokens.accessToken).toBe('mock_access_token');
      expect(result.tokens.refreshToken).toBeDefined();
    });

    it('should throw UnauthorizedException when email does not exist', async () => {
      userModel.findOne.mockReturnValue(chainable(null));
      await expect(authService.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException when password is wrong', async () => {
      const passwordHash = await argon2.hash('DifferentPassword', {
        type: argon2.argon2id,
      });
      userModel.findOne.mockReturnValue(
        chainable({
          _id: 'user-1',
          email: loginDto.email,
          passwordHash,
          status: 'ACTIVE',
          roleIds: [],
        }),
      );
      await expect(authService.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should reject suspended user login', async () => {
      const passwordHash = await argon2.hash(loginDto.password, {
        type: argon2.argon2id,
      });
      userModel.findOne.mockReturnValue(
        chainable({
          _id: 'user-1',
          email: loginDto.email,
          passwordHash,
          status: 'SUSPENDED',
          roleIds: [],
        }),
      );
      await expect(authService.login(loginDto)).rejects.toThrow(ForbiddenException);
    });

    it('should reject banned user login', async () => {
      const passwordHash = await argon2.hash(loginDto.password, {
        type: argon2.argon2id,
      });
      userModel.findOne.mockReturnValue(
        chainable({
          _id: 'user-1',
          email: loginDto.email,
          passwordHash,
          status: 'BANNED',
          roleIds: [],
        }),
      );
      await expect(authService.login(loginDto)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Refresh Token Rotation & Invalidation', () => {
    it('should rotate valid refresh token, revoking previous session and issuing new tokens', async () => {
      const rawToken = 'valid_raw_refresh_token_12345';
      const tokenHash = authService.hashToken(rawToken);

      sessionModel.findOne.mockResolvedValue({
        _id: 'session-1',
        userId: 'user-1',
        tokenHash,
        isRevoked: false,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      });
      userModel.findById.mockReturnValue(
        chainable({
          _id: 'user-1',
          email: 'user@example.com',
          status: 'ACTIVE',
          roleIds: [{ name: 'REGISTERED_USER' }],
        }),
      );
      sessionModel.updateOne.mockResolvedValue({ modifiedCount: 1 });
      sessionModel.create.mockResolvedValue({ _id: 'session-2' });

      const result = await authService.refreshTokens(rawToken);

      expect(result.accessToken).toBe('mock_access_token');
      expect(result.refreshToken).toBeDefined();
      expect(result.refreshToken).not.toBe(rawToken);
      expect(sessionModel.updateOne).toHaveBeenCalledWith(
        { _id: 'session-1' },
        { $set: { isRevoked: true } },
      );
    });

    it('should detect revoked refresh token reuse and revoke all sessions for that user', async () => {
      const rawToken = 'revoked_raw_refresh_token';
      const tokenHash = authService.hashToken(rawToken);

      sessionModel.findOne.mockResolvedValue({
        _id: 'session-1',
        userId: 'user-1',
        tokenHash,
        isRevoked: true,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      });

      await expect(authService.refreshTokens(rawToken)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(sessionModel.updateMany).toHaveBeenCalledWith(
        { userId: 'user-1' },
        { $set: { isRevoked: true } },
      );
    });

    it('should reject expired refresh token', async () => {
      const rawToken = 'expired_raw_refresh_token';
      const tokenHash = authService.hashToken(rawToken);

      sessionModel.findOne.mockResolvedValue({
        _id: 'session-1',
        userId: 'user-1',
        tokenHash,
        isRevoked: false,
        expiresAt: new Date(Date.now() - 1000 * 60),
      });

      await expect(authService.refreshTokens(rawToken)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(sessionModel.updateOne).toHaveBeenCalledWith(
        { _id: 'session-1' },
        { $set: { isRevoked: true } },
      );
    });
  });

  describe('Logout & Logout All', () => {
    it('should revoke session on logout', async () => {
      const rawToken = 'token_to_logout';
      const tokenHash = authService.hashToken(rawToken);

      await authService.logout(rawToken);

      expect(sessionModel.updateMany).toHaveBeenCalledWith(
        { tokenHash, isRevoked: false },
        { $set: { isRevoked: true } },
      );
    });

    it('should revoke all active sessions for a user on logoutAll', async () => {
      await authService.logoutAll('user-1');

      expect(sessionModel.updateMany).toHaveBeenCalledWith(
        { userId: 'user-1', isRevoked: false },
        { $set: { isRevoked: true } },
      );
    });
  });
});
