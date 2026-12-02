import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { RolesGuard } from './roles.guard.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { SystemRole } from '../constants/rbac.constants.js';
import { AdminPostsController } from '../../posts/admin-posts.controller.js';
import { AuthorPostsController } from '../../posts/author-posts.controller.js';
import { AuthorController } from '../../authors/author.controller.js';
import { AuthorWalletController } from '../../wallet/author-wallet.controller.js';

describe('Controller RBAC Route Protection', () => {
  const reflector = new Reflector();
  const rolesGuard = new RolesGuard(reflector);

  const createContextForController = (
    ControllerClass: new (...args: any[]) => unknown,
    user?: { id: string; roles: string[] },
  ): ExecutionContext => {
    return {
      getHandler: () => ControllerClass.prototype,
      getClass: () => ControllerClass,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  };

  it('attaches JwtAuthGuard and RolesGuard to AdminPostsController and Author controllers', () => {
    for (const Ctrl of [
      AdminPostsController,
      AuthorPostsController,
      AuthorController,
      AuthorWalletController,
    ]) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, Ctrl) as unknown[];
      expect(guards).toContain(JwtAuthGuard);
      expect(guards).toContain(RolesGuard);
    }
  });

  it('blocks visitors, REGISTERED_USER, and CATEGORY_AUTHOR from AdminPostsController', () => {
    expect(() =>
      rolesGuard.canActivate(createContextForController(AdminPostsController, undefined)),
    ).toThrow(UnauthorizedException);

    expect(() =>
      rolesGuard.canActivate(
        createContextForController(AdminPostsController, {
          id: 'u1',
          roles: [SystemRole.REGISTERED_USER],
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      rolesGuard.canActivate(
        createContextForController(AdminPostsController, {
          id: 'a1',
          roles: [SystemRole.CATEGORY_AUTHOR],
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(
      rolesGuard.canActivate(
        createContextForController(AdminPostsController, {
          id: 'admin1',
          roles: [SystemRole.SUPER_ADMIN],
        }),
      ),
    ).toBe(true);
  });

  it('blocks visitors and REGISTERED_USER from Author controllers while allowing CATEGORY_AUTHOR and SUPER_ADMIN', () => {
    for (const Ctrl of [AuthorPostsController, AuthorController, AuthorWalletController]) {
      expect(() =>
        rolesGuard.canActivate(createContextForController(Ctrl, undefined)),
      ).toThrow(UnauthorizedException);

      expect(() =>
        rolesGuard.canActivate(
          createContextForController(Ctrl, {
            id: 'u1',
            roles: [SystemRole.REGISTERED_USER],
          }),
        ),
      ).toThrow(ForbiddenException);

      expect(
        rolesGuard.canActivate(
          createContextForController(Ctrl, {
            id: 'a1',
            roles: [SystemRole.CATEGORY_AUTHOR],
          }),
        ),
      ).toBe(true);

      expect(
        rolesGuard.canActivate(
          createContextForController(Ctrl, {
            id: 'admin1',
            roles: [SystemRole.SUPER_ADMIN],
          }),
        ),
      ).toBe(true);
    }
  });
});
