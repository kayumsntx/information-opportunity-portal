import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Types, type Connection, type Model } from 'mongoose';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { AccountStatus } from '../database/enums.js';
import {
  AuditLog,
  AuditLogDocument,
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
import {
  AuthorProfile,
  AuthorProfileDocument,
  CategoryDocument,
} from '../database/schemas/content.schema.js';
import {
  AdminUserQueryDto,
  UpdateUserRolesDto,
  UpdateUserStatusDto,
} from './dto/admin-users.dto.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class AdminUsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(UserSession.name)
    private readonly sessionModel: Model<UserSessionDocument>,
    @InjectModel(RoleAssignment.name)
    private readonly roleAssignmentModel: Model<RoleAssignmentDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
    @InjectModel(AuthorProfile.name)
    private readonly authorProfileModel: Model<AuthorProfileDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private assertValidObjectId(id: string, label = 'ID') {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException(`Invalid ${label}: '${id}'`);
    }
  }

  private async ensureNotLastActiveSuperAdmin(targetUser: UserDocument) {
    const superAdminRole = await this.roleModel
      .findOne({ name: SystemRole.SUPER_ADMIN })
      .lean();
    if (!superAdminRole) return;

    const isTargetSuperAdmin = targetUser.roleIds.some(
      (r) => r.toString() === superAdminRole._id.toString(),
    );
    if (!isTargetSuperAdmin || targetUser.status !== AccountStatus.ACTIVE) {
      return;
    }

    const activeSuperAdminsCount = await this.userModel.countDocuments({
      roleIds: superAdminRole._id,
      status: AccountStatus.ACTIVE,
    });

    if (activeSuperAdminsCount <= 1) {
      throw new BadRequestException(
        'Cannot remove or deactivate the last active Super Admin. At least one active Super Admin must remain on the platform.',
      );
    }
  }

  async findAllUsers(query: AdminUserQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};

    if (query.status) {
      filter.status = query.status;
    }

    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), 'i');
      filter.$or = [
        { email: pattern },
        { 'profile.firstName': pattern },
        { 'profile.lastName': pattern },
        { 'profile.displayName': pattern },
      ];
    }

    if (query.role) {
      if (Types.ObjectId.isValid(query.role)) {
        filter.roleIds = new Types.ObjectId(query.role);
      } else {
        const matchedRole = await this.roleModel.findOne({ name: query.role }).lean();
        if (!matchedRole) {
          return {
            items: [],
            meta: { total: 0, page, limit, totalPages: 0 },
          };
        }
        filter.roleIds = matchedRole._id;
      }
    }

    const [users, total, totalUsers, activeUsers, suspendedUsers] = await Promise.all([
      this.userModel
        .find(filter)
        .select('-passwordHash')
        .populate<{ roleIds: RoleDocument[] }>('roleIds', 'name description isSystem')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.userModel.countDocuments(filter),
      this.userModel.countDocuments({}),
      this.userModel.countDocuments({ status: AccountStatus.ACTIVE }),
      this.userModel.countDocuments({ status: AccountStatus.SUSPENDED }),
    ]);

    return {
      items: users.map((u) => ({
        id: u._id.toString(),
        email: u.email,
        phone: u.phone ?? null,
        status: u.status,
        emailVerified: u.emailVerified,
        profile: u.profile
          ? {
              firstName: u.profile.firstName,
              lastName: u.profile.lastName,
              displayName: u.profile.displayName,
              avatarUrl: u.profile.avatarUrl,
            }
          : null,
        roles: (u.roleIds || []).map((r) => ({
          id: r._id.toString(),
          name: r.name,
          description: r.description,
          isSystem: r.isSystem,
        })),
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      stats: {
        totalUsers,
        activeUsers,
        suspendedUsers,
      },
    };
  }

  async findUserById(userId: string) {
    this.assertValidObjectId(userId, 'userId');

    const user = await this.userModel
      .findById(userId)
      .select('-passwordHash')
      .populate<{ roleIds: RoleDocument[] }>('roleIds', 'name description isSystem')
      .lean();

    if (!user) {
      throw new NotFoundException(`User with ID '${userId}' not found`);
    }

    const [authorProfile, activeSessionCount] = await Promise.all([
      this.authorProfileModel
        .findOne({ userId: user._id })
        .populate<{ assignedCategoryIds: CategoryDocument[] }>(
          'assignedCategoryIds',
          'name slug',
        )
        .lean(),
      this.sessionModel.countDocuments({
        userId: user._id,
        isRevoked: false,
        expiresAt: { $gt: new Date() },
      }),
    ]);

    return {
      id: user._id.toString(),
      email: user.email,
      phone: user.phone ?? null,
      status: user.status,
      emailVerified: user.emailVerified,
      emailVerifiedAt: user.emailVerifiedAt,
      profile: user.profile
        ? {
            firstName: user.profile.firstName,
            lastName: user.profile.lastName,
            displayName: user.profile.displayName,
            avatarUrl: user.profile.avatarUrl,
            bio: user.profile.bio,
            location: user.profile.location,
            country: user.profile.country,
          }
        : null,
      roles: (user.roleIds || []).map((r) => ({
        id: r._id.toString(),
        name: r.name,
        description: r.description,
        isSystem: r.isSystem,
      })),
      authorProfile: authorProfile
        ? {
            id: authorProfile._id.toString(),
            displayName: authorProfile.displayName,
            authorType: authorProfile.authorType,
            status: authorProfile.status,
            assignedCategories: (authorProfile.assignedCategoryIds || []).map((c) => ({
              id: c._id.toString(),
              name: c.name,
              slug: c.slug,
            })),
          }
        : null,
      activeSessionCount,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async updateUserRoles(
    userId: string,
    dto: UpdateUserRolesDto,
    currentAdminId: string,
  ) {
    this.assertValidObjectId(userId, 'userId');

    if (userId === currentAdminId) {
      throw new ForbiddenException('You cannot modify your own roles');
    }

    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new NotFoundException(`User with ID '${userId}' not found`);
    }

    const uniqueRoleIds = Array.from(new Set(dto.roleIds));
    const targetRoles = await this.roleModel
      .find({ _id: { $in: uniqueRoleIds } })
      .lean();

    if (targetRoles.length !== uniqueRoleIds.length) {
      throw new BadRequestException('One or more specified roles do not exist');
    }

    const previousIds = new Set(user.roleIds.map((r) => r.toString()));
    const nextIds = new Set(targetRoles.map((r) => r._id.toString()));

    const addedRoleIds = Array.from(nextIds).filter((id) => !previousIds.has(id));
    const removedRoleIds = Array.from(previousIds).filter((id) => !nextIds.has(id));

    if (addedRoleIds.length === 0 && removedRoleIds.length === 0) {
      return {
        message: 'User roles are unchanged',
        roles: targetRoles.map((r) => ({
          id: r._id.toString(),
          name: r.name,
          description: r.description,
        })),
      };
    }

    const superAdminRole = targetRoles.find((r) => r.name === SystemRole.SUPER_ADMIN);
    if (!superAdminRole) {
      await this.ensureNotLastActiveSuperAdmin(user);
    }

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.userModel.updateOne(
          { _id: user._id },
          { $set: { roleIds: targetRoles.map((r) => r._id) } },
          { session },
        );

        await this.sessionModel.updateMany(
          { userId: user._id, isRevoked: false },
          { $set: { isRevoked: true } },
          { session },
        );

        const assignmentDocs = [
          ...addedRoleIds.map((roleId) => ({
            userId: user._id,
            roleId: new Types.ObjectId(roleId),
            action: RoleAssignmentAction.ASSIGNED,
            performedById: new Types.ObjectId(currentAdminId),
            reason: dto.reason?.trim() || null,
          })),
          ...removedRoleIds.map((roleId) => ({
            userId: user._id,
            roleId: new Types.ObjectId(roleId),
            action: RoleAssignmentAction.REVOKED,
            performedById: new Types.ObjectId(currentAdminId),
            reason: dto.reason?.trim() || null,
          })),
        ];

        if (assignmentDocs.length > 0) {
          await this.roleAssignmentModel.create(assignmentDocs, { session });
        }

        await this.auditLogModel.create(
          [
            {
              userId: currentAdminId,
              action: 'ROLES_UPDATED',
              entityType: 'UserRole',
              entityId: user._id.toString(),
              description: `Updated roles for user '${user.email}' to [${targetRoles.map((r) => r.name).join(', ')}]`,
              metadata: {
                targetUserId: userId,
                targetUserEmail: user.email,
                addedRoleIds,
                removedRoleIds,
                newRoleNames: targetRoles.map((r) => r.name),
                performedById: currentAdminId,
                ...(dto.reason?.trim() ? { reason: dto.reason.trim() } : {}),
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
      message: 'User roles updated successfully. Active sessions have been revoked.',
      roles: targetRoles.map((r) => ({
        id: r._id.toString(),
        name: r.name,
        description: r.description,
      })),
    };
  }

  async updateUserStatus(
    userId: string,
    dto: UpdateUserStatusDto,
    currentAdminId: string,
  ) {
    this.assertValidObjectId(userId, 'userId');

    if (userId === currentAdminId) {
      throw new ForbiddenException('You cannot modify your own account status');
    }

    const user = await this.userModel.findById(userId);
    if (!user) {
      throw new NotFoundException(`User with ID '${userId}' not found`);
    }

    if (dto.status !== AccountStatus.ACTIVE) {
      await this.ensureNotLastActiveSuperAdmin(user);
    }

    const previousStatus = user.status;
    if (previousStatus === dto.status) {
      return {
        message: `User account is already ${dto.status}`,
        status: user.status,
      };
    }

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.userModel.updateOne(
          { _id: user._id },
          { $set: { status: dto.status } },
          { session },
        );

        if (dto.status !== AccountStatus.ACTIVE) {
          await this.sessionModel.updateMany(
            { userId: user._id, isRevoked: false },
            { $set: { isRevoked: true } },
            { session },
          );
        }

        await this.auditLogModel.create(
          [
            {
              userId: currentAdminId,
              action: 'USER_STATUS_UPDATED',
              entityType: 'User',
              entityId: user._id.toString(),
              description: `Changed account status for '${user.email}' from '${previousStatus}' to '${dto.status}'`,
              metadata: {
                targetUserId: userId,
                targetUserEmail: user.email,
                previousStatus,
                newStatus: dto.status,
                performedById: currentAdminId,
                ...(dto.reason?.trim() ? { reason: dto.reason.trim() } : {}),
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
      message: `User account status updated to ${dto.status}`,
      status: dto.status,
    };
  }

  async getUserRoleHistory(userId: string) {
    this.assertValidObjectId(userId, 'userId');

    const user = await this.userModel.findById(userId).select('_id email').lean();
    if (!user) {
      throw new NotFoundException(`User with ID '${userId}' not found`);
    }

    const assignments = await this.roleAssignmentModel
      .find({ userId: user._id })
      .populate<{ roleId: RoleDocument | null }>('roleId', 'name description')
      .populate<{ performedById: UserDocument | null }>(
        'performedById',
        'email profile.firstName profile.lastName profile.displayName',
      )
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return {
      userId: user._id.toString(),
      items: assignments.map((entry) => ({
        id: entry._id.toString(),
        action: entry.action,
        role: entry.roleId
          ? {
              id: entry.roleId._id.toString(),
              name: entry.roleId.name,
              description: entry.roleId.description,
            }
          : null,
        performedBy: entry.performedById
          ? {
              id: entry.performedById._id.toString(),
              email: entry.performedById.email,
              displayName:
                entry.performedById.profile?.displayName ||
                [
                  entry.performedById.profile?.firstName,
                  entry.performedById.profile?.lastName,
                ]
                  .filter(Boolean)
                  .join(' ') ||
                entry.performedById.email,
            }
          : null,
        reason: entry.reason ?? null,
        createdAt: entry.createdAt,
      })),
    };
  }
}
