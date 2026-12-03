import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import type { Connection, Model } from 'mongoose';
import { getJwtSecret } from './constants/jwt.config.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import {
  AuthResponseDto,
  TokensResponseDto,
  UserResponseDto,
} from './dto/auth-response.dto.js';
import { AccountStatus } from '../database/enums.js';
import {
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

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
  deviceInfo?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly failedLoginAttempts = new Map<
    string,
    { count: number; lockedUntil: number | null }
  >();
  private static readonly MAX_FAILED_LOGIN_ATTEMPTS = 5;
  private static readonly LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
    @InjectModel(UserSession.name)
    private readonly sessionModel: Model<UserSessionDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly jwtService: JwtService,
    @Optional()
    @InjectModel(RoleAssignment.name)
    private readonly roleAssignmentModel?: Model<RoleAssignmentDocument>,
  ) {}

  private checkLoginLockout(key: string) {
    const record = this.failedLoginAttempts.get(key);
    if (!record?.lockedUntil) return;
    if (Date.now() < record.lockedUntil) {
      throw new HttpException(
        'Too many failed login attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.failedLoginAttempts.delete(key);
  }

  private recordFailedLogin(key: string) {
    const current = this.failedLoginAttempts.get(key) ?? {
      count: 0,
      lockedUntil: null,
    };
    const nextCount = current.count + 1;
    const lockedUntil =
      nextCount >= AuthService.MAX_FAILED_LOGIN_ATTEMPTS
        ? Date.now() + AuthService.LOGIN_LOCKOUT_MS
        : null;
    this.failedLoginAttempts.set(key, { count: nextCount, lockedUntil });
  }

  private clearFailedLogin(key: string) {
    this.failedLoginAttempts.delete(key);
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 2 ** 16,
      timeCost: 3,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async register(
    dto: RegisterDto,
    metadata: RequestMetadata = {},
  ): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase().trim();
    const phone = dto.phone ? dto.phone.trim() : undefined;

    const existingEmail = await this.userModel.findOne({ email }).lean();
    if (existingEmail) {
      throw new ConflictException('Email address is already registered');
    }

    if (phone) {
      const existingPhone = await this.userModel.findOne({ phone }).lean();
      if (existingPhone) {
        throw new ConflictException('Phone number is already registered');
      }
    }

    const passwordHash = await this.hashPassword(dto.password);

    const session = await this.connection.startSession();
    let createdUser!: UserDocument;
    let roleName = 'REGISTERED_USER';

    try {
      await session.withTransaction(async () => {
        const registeredRole = await this.roleModel.findOneAndUpdate(
          { name: 'REGISTERED_USER' },
          {
            $setOnInsert: {
              name: 'REGISTERED_USER',
              description: 'Standard registered user role',
              isSystem: true,
              permissionIds: [],
            },
          },
          { upsert: true, new: true, session },
        );

        roleName = registeredRole.name;

        const [user] = await this.userModel.create(
          [
            {
              email,
              ...(phone ? { phone } : {}),
              passwordHash,
              status: AccountStatus.ACTIVE,
              profile: {
                firstName: dto.firstName?.trim() || null,
                lastName: dto.lastName?.trim() || null,
                displayName:
                  dto.displayName?.trim() ||
                  dto.firstName?.trim() ||
                  email.split('@')[0],
                avatarUrl: null,
                bio: null,
                location: null,
                country: null,
                preferredLanguage: 'en',
                showOnlineStatus: true,
                lastSeenAt: null,
              },
              roleIds: [registeredRole._id],
            },
          ],
          { session },
        );
        createdUser = user;

        if (this.roleAssignmentModel) {
          await this.roleAssignmentModel.create(
            [
              {
                userId: user._id,
                roleId: registeredRole._id,
                action: RoleAssignmentAction.ASSIGNED,
                performedById: null,
                reason: 'Automatic role assignment on registration',
              },
            ],
            { session },
          );
        }
      });
    } finally {
      await session.endSession();
    }

    const roles = [roleName];
    const tokens = await this.createSession(
      createdUser._id.toString(),
      createdUser.email,
      roles,
      metadata,
    );

    return {
      user: this.formatUser(createdUser, roles),
      tokens,
    };
  }

  async login(
    dto: LoginDto,
    metadata: RequestMetadata = {},
  ): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase().trim();
    this.checkLoginLockout(email);

    const user = await this.userModel
      .findOne({ email })
      .populate<{ roleIds: RoleDocument[] }>('roleIds');

    if (!user) {
      this.recordFailedLogin(email);
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await this.verifyPassword(
      user.passwordHash,
      dto.password,
    );
    if (!isPasswordValid) {
      this.recordFailedLogin(email);
      throw new UnauthorizedException('Invalid email or password');
    }

    this.clearFailedLogin(email);

    if (user.status === AccountStatus.SUSPENDED) {
      throw new ForbiddenException(
        'Your account has been suspended. Please contact support.',
      );
    }
    if (user.status === AccountStatus.BANNED) {
      throw new ForbiddenException('Your account has been permanently banned.');
    }
    if (user.status === AccountStatus.DEACTIVATED) {
      throw new ForbiddenException(
        'Your account has been deactivated. Please contact support.',
      );
    }

    const roles = (user.roleIds || []).map((r) => r.name);
    const tokens = await this.createSession(
      user._id.toString(),
      user.email,
      roles,
      metadata,
    );

    return {
      user: this.formatUser(user, roles),
      tokens,
    };
  }

  async refreshTokens(
    refreshToken: string,
    metadata: RequestMetadata = {},
  ): Promise<TokensResponseDto> {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const tokenHash = this.hashToken(refreshToken);

    const sessionRecord = await this.sessionModel.findOne({ tokenHash });
    if (!sessionRecord) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (sessionRecord.isRevoked) {
      this.logger.warn(
        `Refresh token reuse detected for userId=${sessionRecord.userId.toString()}. Revoking all sessions.`,
      );
      await this.sessionModel.updateMany(
        { userId: sessionRecord.userId },
        { $set: { isRevoked: true } },
      );
      throw new UnauthorizedException(
        'Refresh token was revoked. All sessions terminated for security.',
      );
    }

    if (sessionRecord.expiresAt < new Date()) {
      await this.sessionModel.updateOne(
        { _id: sessionRecord._id },
        { $set: { isRevoked: true } },
      );
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = await this.userModel
      .findById(sessionRecord.userId)
      .populate<{ roleIds: RoleDocument[] }>('roleIds');

    if (!user || user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException('User account is not active');
    }

    await this.sessionModel.updateOne(
      { _id: sessionRecord._id },
      { $set: { isRevoked: true } },
    );

    const roles = (user.roleIds || []).map((r) => r.name);
    return this.createSession(user._id.toString(), user.email, roles, metadata);
  }

  async logout(refreshToken: string): Promise<void> {
    if (!refreshToken) {
      return;
    }

    const tokenHash = this.hashToken(refreshToken);
    await this.sessionModel.updateMany(
      { tokenHash, isRevoked: false },
      { $set: { isRevoked: true } },
    );
  }

  async logoutAll(userId: string): Promise<void> {
    await this.sessionModel.updateMany(
      { userId, isRevoked: false },
      { $set: { isRevoked: true } },
    );
  }

  async getMe(userId: string): Promise<UserResponseDto> {
    const user = await this.userModel
      .findById(userId)
      .populate<{ roleIds: RoleDocument[] }>('roleIds');

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const roles = (user.roleIds || []).map((r) => r.name);
    return this.formatUser(user, roles);
  }

  private async createSession(
    userId: string,
    email: string,
    roles: string[],
    metadata: RequestMetadata,
  ): Promise<TokensResponseDto> {
    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const tokenHash = this.hashToken(rawRefreshToken);
    const expiresAt = this.getRefreshTokenExpiration();

    await this.sessionModel.create({
      userId,
      tokenHash,
      deviceInfo: metadata.deviceInfo || null,
      ipAddress: metadata.ipAddress || null,
      userAgent: metadata.userAgent || null,
      expiresAt,
    });

    const accessToken = await this.generateAccessToken(userId, email, roles);

    return {
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  private async generateAccessToken(
    userId: string,
    email: string,
    roles: string[],
  ): Promise<string> {
    const payload = {
      sub: userId,
      email,
      roles,
    };

    const secret = getJwtSecret();
    const expiresIn = process.env.JWT_ACCESS_EXPIRES_IN || '15m';

    return this.jwtService.signAsync(payload, {
      secret,
      expiresIn: expiresIn as any,
    });
  }

  private getRefreshTokenExpiration(): Date {
    const expStr = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
    let days = 7;

    if (expStr.endsWith('d')) {
      const parsed = parseInt(expStr.slice(0, -1), 10);
      if (!isNaN(parsed)) days = parsed;
    } else if (expStr.endsWith('h')) {
      const hours = parseInt(expStr.slice(0, -1), 10);
      if (!isNaN(hours)) {
        return new Date(Date.now() + hours * 60 * 60 * 1000);
      }
    }

    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  private formatUser(user: UserDocument | any, roles: string[]): UserResponseDto {
    const id = user._id?.toString ? user._id.toString() : user.id;
    const profile = user.profile;
    return {
      id,
      email: user.email,
      phone: user.phone ?? null,
      status: user.status,
      emailVerified: Boolean(user.emailVerified),
      roles,
      profile: profile
        ? {
            id: profile._id?.toString ? profile._id.toString() : profile.id || id,
            firstName: profile.firstName ?? null,
            lastName: profile.lastName ?? null,
            displayName: profile.displayName ?? null,
            avatarUrl: profile.avatarUrl ?? null,
          }
        : null,
      createdAt: user.createdAt,
    };
  }
}
