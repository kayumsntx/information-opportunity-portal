import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { AccountStatus } from '../database/enums.js';
import {
  AuditLog,
  AuditLogDocument,
  Permission,
  PermissionDocument,
  Role,
  RoleAssignment,
  RoleAssignmentAction,
  RoleAssignmentDocument,
  RoleDocument,
  User,
  UserDocument,
  UserSession,
  UserSessionDocument,
} from '../database/schemas/auth.schema.js';

@Injectable()
export class RolesService {
  constructor(
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(Permission.name)
    private readonly permissionModel: Model<PermissionDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
    @InjectConnection() private readonly connection: Connection,
    @Optional()
    @InjectModel(UserSession.name)
    private readonly sessionModel?: Model<UserSessionDocument>,
    @Optional()
    @InjectModel(RoleAssignment.name)
    private readonly roleAssignmentModel?: Model<RoleAssignmentDocument>,
  ) {}

  async findAllRoles() {
    const roles = await this.roleModel
      .find()
      .populate<{ permissionIds: PermissionDocument[] }>('permissionIds')
      .sort({ name: 1 });

    const counts = await this.userModel.aggregate<{ _id: unknown; count: number }>([
      { $unwind: '$roleIds' },
      { $group: { _id: '$roleIds', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

    return roles.map((role) => ({
      id: role._id.toString(),
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      permissions: (role.permissionIds || []).map((p) => ({
        id: p._id.toString(),
        name: p.name,
        description: p.description,
        module: p.module,
      })),
      userCount: countMap.get(role._id.toString()) ?? 0,
      createdAt: role.createdAt,
    }));
  }

  async findRoleById(id: string) {
    const role = await this.roleModel
      .findById(id)
      .populate<{ permissionIds: PermissionDocument[] }>('permissionIds');

    if (!role) {
      throw new NotFoundException(`Role with ID '${id}' not found`);
    }

    const userCount = await this.userModel.countDocuments({ roleIds: role._id });

    return {
      id: role._id.toString(),
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      permissions: (role.permissionIds || []).map((p) => ({
        id: p._id.toString(),
        name: p.name,
        description: p.description,
        module: p.module,
      })),
      userCount,
      createdAt: role.createdAt,
    };
  }

  async findAllPermissions() {
    const perms = await this.permissionModel
      .find()
      .sort({ module: 1, name: 1 });
    return perms.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      description: p.description,
      module: p.module,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
  }

  async assignRoleToUser(
    userId: string,
    roleId: string,
    assignedBy: string,
    reason?: string,
  ) {
    if (userId === assignedBy) {
      throw new ForbiddenException('You cannot modify your own roles');
    }

    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new NotFoundException(`User with ID '${userId}' not found`);
    }

    const role = await this.roleModel.findById(roleId);
    if (!role) {
      throw new NotFoundException(`Role with ID '${roleId}' not found`);
    }

    const alreadyAssigned = user.roleIds.some((r) => r.toString() === role._id.toString());
    if (alreadyAssigned) {
      throw new ConflictException(`User is already assigned to role '${role.name}'`);
    }

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.userModel.updateOne(
          { _id: user._id },
          { $addToSet: { roleIds: role._id } },
          { session },
        );

        if (this.sessionModel) {
          await this.sessionModel.updateMany(
            { userId: user._id, isRevoked: false },
            { $set: { isRevoked: true } },
            { session },
          );
        }

        if (this.roleAssignmentModel) {
          await this.roleAssignmentModel.create(
            [
              {
                userId: user._id,
                roleId: role._id,
                action: RoleAssignmentAction.ASSIGNED,
                performedById: assignedBy,
                reason: reason?.trim() || null,
              },
            ],
            { session },
          );
        }

        await this.auditLogModel.create(
          [
            {
              userId: assignedBy,
              action: 'ROLE_ASSIGNED',
              entityType: 'UserRole',
              entityId: `${user._id.toString()}:${role._id.toString()}`,
              description: `Assigned role '${role.name}' to user '${user.email}'`,
              metadata: {
                targetUserId: userId,
                targetUserEmail: user.email,
                roleId,
                roleName: role.name,
                assignedBy,
                ...(reason?.trim() ? { reason: reason.trim() } : {}),
              },
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    return {
      message: `Role '${role.name}' successfully assigned to user`,
      userRole: {
        id: `${user._id.toString()}:${role._id.toString()}`,
        userId: user._id.toString(),
        roleId: role._id.toString(),
        roleName: role.name,
        assignedAt: new Date(),
      },
    };
  }

  async revokeRoleFromUser(
    userId: string,
    roleId: string,
    revokedBy: string,
    reason?: string,
  ) {
    if (userId === revokedBy) {
      throw new ForbiddenException('You cannot modify your own roles');
    }

    const user = await this.userModel.findById(userId);
    const role = await this.roleModel.findById(roleId);

    const hasRole =
      user && role && user.roleIds.some((r) => r.toString() === role._id.toString());
    if (!user || !role || !hasRole) {
      throw new NotFoundException(
        `Role assignment not found for user '${userId}' and role '${roleId}'`,
      );
    }

    if (role.name === SystemRole.SUPER_ADMIN) {
      const activeSuperAdminsCount = await this.userModel.countDocuments({
        roleIds: role._id,
        status: AccountStatus.ACTIVE,
      });

      if (activeSuperAdminsCount <= 1) {
        throw new BadRequestException(
          'Cannot remove the last active Super Admin. At least one active Super Admin must remain on the platform.',
        );
      }
    }

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.userModel.updateOne(
          { _id: user._id },
          { $pull: { roleIds: role._id } },
          { session },
        );

        if (this.sessionModel) {
          await this.sessionModel.updateMany(
            { userId: user._id, isRevoked: false },
            { $set: { isRevoked: true } },
            { session },
          );
        }

        if (this.roleAssignmentModel) {
          await this.roleAssignmentModel.create(
            [
              {
                userId: user._id,
                roleId: role._id,
                action: RoleAssignmentAction.REVOKED,
                performedById: revokedBy,
                reason: reason?.trim() || null,
              },
            ],
            { session },
          );
        }

        await this.auditLogModel.create(
          [
            {
              userId: revokedBy,
              action: 'ROLE_REVOKED',
              entityType: 'UserRole',
              entityId: `${user._id.toString()}:${role._id.toString()}`,
              description: `Revoked role '${role.name}' from user '${user.email}'`,
              metadata: {
                targetUserId: userId,
                targetUserEmail: user.email,
                roleId,
                roleName: role.name,
                revokedBy,
                ...(reason?.trim() ? { reason: reason.trim() } : {}),
              },
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    return {
      message: `Role '${role.name}' successfully revoked from user`,
    };
  }
}
