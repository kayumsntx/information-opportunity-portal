import { describe, it, expect, beforeEach, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy, JwtPayload } from './jwt.strategy.js';

describe('JwtStrategy', () => {
  let jwtStrategy: JwtStrategy;
  let userModel: any;

  beforeEach(() => {
    userModel = {
      findById: vi.fn(),
    };
    jwtStrategy = new JwtStrategy(userModel);
  });

  it('should validate and return active user profile and roles', async () => {
    const payload: JwtPayload = {
      sub: 'user-1',
      email: 'user@example.com',
      roles: ['REGISTERED_USER'],
    };

    const mockUser = {
      _id: 'user-1',
      email: 'user@example.com',
      phone: null,
      status: 'ACTIVE',
      emailVerified: true,
      createdAt: new Date(),
      profile: {
        _id: 'profile-1',
        displayName: 'TestUser',
      },
      roleIds: [
        {
          name: 'REGISTERED_USER',
          permissionIds: [{ name: 'posts.read' }],
        },
      ],
    };

    userModel.findById.mockReturnValue({
      populate: vi.fn().mockResolvedValue(mockUser),
    });

    const result = await jwtStrategy.validate(payload);

    expect(result.id).toBe('user-1');
    expect(result.email).toBe('user@example.com');
    expect(result.roles).toEqual(['REGISTERED_USER']);
    expect(result.permissions).toEqual(['posts.read']);
  });

  it('should throw UnauthorizedException when payload has no sub', async () => {
    const invalidPayload = {} as JwtPayload;
    await expect(jwtStrategy.validate(invalidPayload)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should throw UnauthorizedException when user does not exist in DB', async () => {
    userModel.findById.mockReturnValue({
      populate: vi.fn().mockResolvedValue(null),
    });

    const payload: JwtPayload = {
      sub: 'non-existent',
      email: 'ghost@example.com',
      roles: [],
    };

    await expect(jwtStrategy.validate(payload)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('should throw UnauthorizedException when user account is not ACTIVE', async () => {
    userModel.findById.mockReturnValue({
      populate: vi.fn().mockResolvedValue({
        _id: 'user-1',
        status: 'SUSPENDED',
        roleIds: [],
      }),
    });

    const payload: JwtPayload = {
      sub: 'user-1',
      email: 'user@example.com',
      roles: [],
    };

    await expect(jwtStrategy.validate(payload)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
