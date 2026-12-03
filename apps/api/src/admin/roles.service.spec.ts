import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { RolesService } from './roles.service.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';

function chainable<T>(result: T) {
  const q: any = {
    populate: vi.fn(() => q),
    sort: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('RolesService', () => {
  let rolesService: RolesService;
  let roleModel: any;
  let permissionModel: any;
  let userModel: any;
  let auditLogModel: any;
  let connection: any;

  beforeEach(() => {
    roleModel = {
      find: vi.fn(() => chainable([])),
      findById: vi.fn(() => chainable(null)),
    };
    permissionModel = {
      find: vi.fn(() => chainable([])),
    };
    userModel = {
      findById: vi.fn(),
      updateOne: vi.fn(),
      countDocuments: vi.fn(),
      aggregate: vi.fn().mockResolvedValue([]),
    };
    auditLogModel = {
      create: vi.fn(),
    };
    const mockSession = {
      withTransaction: vi.fn(async (cb: () => Promise<void>) => cb()),
      endSession: vi.fn(),
    };
    connection = {
      startSession: vi.fn().mockResolvedValue(mockSession),
    };

    rolesService = new RolesService(
      roleModel,
      permissionModel,
      userModel,
      auditLogModel,
      connection,
    );
  });

  describe('findAllRoles', () => {
    it('should return all roles with permissions and user count', async () => {
      roleModel.find.mockReturnValue(
        chainable([
          {
            _id: 'role-1',
            name: 'SUPER_ADMIN',
            description: 'Super admin',
            isSystem: true,
            createdAt: new Date(),
            permissionIds: [
              {
                _id: 'perm-1',
                name: 'users.read',
                description: 'Read users',
                module: 'USER',
              },
            ],
          },
        ]),
      );
      userModel.aggregate.mockResolvedValue([{ _id: 'role-1', count: 2 }]);

      const result = await rolesService.findAllRoles();

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('SUPER_ADMIN');
      expect(result[0].userCount).toBe(2);
      expect(result[0].permissions[0].name).toBe('users.read');
    });
  });

  describe('findRoleById', () => {
    it('should return role by ID', async () => {
      roleModel.findById.mockReturnValue(
        chainable({
          _id: 'role-1',
          name: 'SUPER_ADMIN',
          description: 'Super admin',
          isSystem: true,
          createdAt: new Date(),
          permissionIds: [],
        }),
      );
      userModel.countDocuments.mockResolvedValue(1);

      const result = await rolesService.findRoleById('role-1');
      expect(result.id).toBe('role-1');
      expect(result.name).toBe('SUPER_ADMIN');
    });

    it('should throw NotFoundException when role does not exist', async () => {
      roleModel.findById.mockReturnValue(chainable(null));
      await expect(rolesService.findRoleById('non-existent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('assignRoleToUser', () => {
    it('should assign a role and create an audit log record', async () => {
      userModel.findById.mockResolvedValue({
        _id: 'user-1',
        email: 'user@example.com',
        roleIds: [],
      });
      roleModel.findById.mockResolvedValue({
        _id: 'role-1',
        name: 'CATEGORY_AUTHOR',
      });
      userModel.updateOne.mockResolvedValue({ modifiedCount: 1 });
      auditLogModel.create.mockResolvedValue([{ _id: 'audit-1' }]);

      const result = await rolesService.assignRoleToUser(
        'user-1',
        'role-1',
        'admin-1',
      );

      expect(result.message).toContain('CATEGORY_AUTHOR');
      expect(userModel.updateOne).toHaveBeenCalled();
      expect(auditLogModel.create).toHaveBeenCalled();
    });

    it('should throw NotFoundException when user does not exist', async () => {
      userModel.findById.mockResolvedValue(null);
      await expect(
        rolesService.assignRoleToUser('non-existent', 'role-1', 'admin-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when role does not exist', async () => {
      userModel.findById.mockResolvedValue({ _id: 'user-1', roleIds: [] });
      roleModel.findById.mockResolvedValue(null);
      await expect(
        rolesService.assignRoleToUser('user-1', 'non-existent', 'admin-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException if user already has the role', async () => {
      userModel.findById.mockResolvedValue({
        _id: 'user-1',
        roleIds: ['role-1'],
      });
      roleModel.findById.mockResolvedValue({
        _id: 'role-1',
        name: 'REGISTERED_USER',
      });
      await expect(
        rolesService.assignRoleToUser('user-1', 'role-1', 'admin-1'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('revokeRoleFromUser', () => {
    it('should prevent removing the last active SUPER_ADMIN', async () => {
      userModel.findById.mockResolvedValue({
        _id: 'user-1',
        email: 'admin@example.com',
        roleIds: ['role-sa'],
      });
      roleModel.findById.mockResolvedValue({
        _id: 'role-sa',
        name: SystemRole.SUPER_ADMIN,
      });
      userModel.countDocuments.mockResolvedValue(1);

      await expect(
        rolesService.revokeRoleFromUser('user-1', 'role-sa', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
