import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { AdminUsersService } from './admin-users.service.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { AccountStatus } from '../database/enums.js';
import { RoleAssignmentAction } from '../database/schemas/auth.schema.js';

function chainable<T>(result: T) {
  const q: any = {
    select: vi.fn(() => q),
    populate: vi.fn(() => q),
    sort: vi.fn(() => q),
    skip: vi.fn(() => q),
    limit: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('AdminUsersService', () => {
  let service: AdminUsersService;
  let userModel: any;
  let roleModel: any;
  let sessionModel: any;
  let roleAssignmentModel: any;
  let auditLogModel: any;
  let authorProfileModel: any;
  let connection: any;

  const adminId = new Types.ObjectId().toString();
  const targetUserId = new Types.ObjectId().toString();
  const registeredRoleId = new Types.ObjectId();
  const authorRoleId = new Types.ObjectId();
  const superAdminRoleId = new Types.ObjectId();

  beforeEach(() => {
    userModel = {
      find: vi.fn(() => chainable([])),
      findById: vi.fn(() => chainable(null)),
      countDocuments: vi.fn().mockResolvedValue(0),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    roleModel = {
      find: vi.fn(() => chainable([])),
      findOne: vi.fn(() => chainable(null)),
    };
    sessionModel = {
      countDocuments: vi.fn().mockResolvedValue(0),
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    roleAssignmentModel = {
      find: vi.fn(() => chainable([])),
      create: vi.fn().mockResolvedValue([]),
    };
    auditLogModel = {
      create: vi.fn().mockResolvedValue([]),
    };
    authorProfileModel = {
      findOne: vi.fn(() => chainable(null)),
    };
    const mockSession = {
      withTransaction: vi.fn(async (cb: () => Promise<void>) => cb()),
      endSession: vi.fn(),
    };
    connection = {
      startSession: vi.fn().mockResolvedValue(mockSession),
    };

    service = new AdminUsersService(
      userModel,
      roleModel,
      sessionModel,
      roleAssignmentModel,
      auditLogModel,
      authorProfileModel,
      connection,
    );
  });

  it('should list users with search, role, and status filters', async () => {
    roleModel.findOne.mockReturnValue(chainable({ _id: authorRoleId, name: SystemRole.CATEGORY_AUTHOR }));
    userModel.find.mockReturnValue(
      chainable([
        {
          _id: new Types.ObjectId(targetUserId),
          email: 'author@example.com',
          status: AccountStatus.ACTIVE,
          emailVerified: true,
          profile: { firstName: 'Alice', lastName: 'Writer', displayName: 'Alice', avatarUrl: null },
          roleIds: [{ _id: authorRoleId, name: SystemRole.CATEGORY_AUTHOR, description: null, isSystem: true }],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    );
    userModel.countDocuments.mockResolvedValue(1);

    const res = await service.findAllUsers({
      search: 'alice',
      role: SystemRole.CATEGORY_AUTHOR,
      status: AccountStatus.ACTIVE,
      page: 1,
      limit: 20,
    });

    expect(res.items).toHaveLength(1);
    expect(res.items[0].email).toBe('author@example.com');
    expect(res.meta.total).toBe(1);
  });

  it('should prevent admin from modifying their own roles', async () => {
    await expect(
      service.updateUserRoles(adminId, { roleIds: [registeredRoleId.toString()] }, adminId),
    ).rejects.toThrow(ForbiddenException);
  });

  it('should prevent removing the last active SUPER_ADMIN', async () => {
    userModel.findById.mockResolvedValue({
      _id: new Types.ObjectId(targetUserId),
      email: 'root@example.com',
      status: AccountStatus.ACTIVE,
      roleIds: [superAdminRoleId],
    });
    roleModel.find.mockReturnValue(
      chainable([{ _id: registeredRoleId, name: SystemRole.REGISTERED_USER, description: null }]),
    );
    roleModel.findOne.mockReturnValue(
      chainable({ _id: superAdminRoleId, name: SystemRole.SUPER_ADMIN }),
    );
    userModel.countDocuments.mockResolvedValue(1);

    await expect(
      service.updateUserRoles(targetUserId, { roleIds: [registeredRoleId.toString()] }, adminId),
    ).rejects.toThrow(BadRequestException);
  });

  it('should update user roles, record RoleAssignment & AuditLog, and revoke active sessions', async () => {
    userModel.findById.mockResolvedValue({
      _id: new Types.ObjectId(targetUserId),
      email: 'user@example.com',
      status: AccountStatus.ACTIVE,
      roleIds: [registeredRoleId],
    });
    roleModel.find.mockReturnValue(
      chainable([{ _id: authorRoleId, name: SystemRole.CATEGORY_AUTHOR, description: 'Author' }]),
    );

    const res = await service.updateUserRoles(
      targetUserId,
      { roleIds: [authorRoleId.toString()], reason: 'Promoted to author' },
      adminId,
    );

    expect(res.message).toContain('Active sessions have been revoked');
    expect(userModel.updateOne).toHaveBeenCalled();
    expect(sessionModel.updateMany).toHaveBeenCalledWith(
      { userId: new Types.ObjectId(targetUserId), isRevoked: false },
      { $set: { isRevoked: true } },
      expect.any(Object),
    );
    expect(roleAssignmentModel.create).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          action: RoleAssignmentAction.ASSIGNED,
          roleId: authorRoleId,
          reason: 'Promoted to author',
        }),
        expect.objectContaining({
          action: RoleAssignmentAction.REVOKED,
          roleId: registeredRoleId,
          reason: 'Promoted to author',
        }),
      ]),
      expect.any(Object),
    );
    expect(auditLogModel.create).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'ROLES_UPDATED',
          entityType: 'UserRole',
        }),
      ]),
      expect.any(Object),
    );
  });

  it('should prevent suspending the last active SUPER_ADMIN', async () => {
    userModel.findById.mockResolvedValue({
      _id: new Types.ObjectId(targetUserId),
      email: 'root@example.com',
      status: AccountStatus.ACTIVE,
      roleIds: [superAdminRoleId],
    });
    roleModel.findOne.mockReturnValue(
      chainable({ _id: superAdminRoleId, name: SystemRole.SUPER_ADMIN }),
    );
    userModel.countDocuments.mockResolvedValue(1);

    await expect(
      service.updateUserStatus(targetUserId, { status: AccountStatus.SUSPENDED }, adminId),
    ).rejects.toThrow(BadRequestException);
  });

  it('should suspend a user, revoke active sessions, and create an audit log', async () => {
    userModel.findById.mockResolvedValue({
      _id: new Types.ObjectId(targetUserId),
      email: 'user@example.com',
      status: AccountStatus.ACTIVE,
      roleIds: [registeredRoleId],
    });
    roleModel.findOne.mockReturnValue(
      chainable({ _id: superAdminRoleId, name: SystemRole.SUPER_ADMIN }),
    );

    const res = await service.updateUserStatus(
      targetUserId,
      { status: AccountStatus.SUSPENDED, reason: 'Policy violation' },
      adminId,
    );

    expect(res.status).toBe(AccountStatus.SUSPENDED);
    expect(sessionModel.updateMany).toHaveBeenCalled();
    expect(auditLogModel.create).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'USER_STATUS_UPDATED',
          entityType: 'User',
        }),
      ]),
      expect.any(Object),
    );
  });

  it('should throw NotFoundException when getting role history for unknown user', async () => {
    userModel.findById.mockReturnValue(chainable(null));
    await expect(service.getUserRoleHistory(targetUserId)).rejects.toThrow(NotFoundException);
  });
});
