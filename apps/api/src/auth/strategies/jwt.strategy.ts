import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Model } from 'mongoose';
import { getJwtSecret } from '../constants/jwt.config.js';
import { AccountStatus } from '../../database/enums.js';
import {
  PermissionDocument,
  RoleDocument,
  User,
  UserDocument,
} from '../../database/schemas/auth.schema.js';

export interface JwtPayload {
  sub: string;
  email: string;
  roles: string[];
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload || !payload.sub) {
      throw new UnauthorizedException('Invalid token payload');
    }

    const user = await this.userModel.findById(payload.sub).populate({
      path: 'roleIds',
      populate: { path: 'permissionIds' },
    });

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (user.status !== AccountStatus.ACTIVE) {
      throw new UnauthorizedException('User account is not active');
    }

    const populatedRoles = (user.roleIds || []) as unknown as Array<
      Omit<RoleDocument, 'permissionIds'> & { permissionIds?: PermissionDocument[] }
    >;

    const roles = populatedRoles.map((r) => r.name);
    const permissions = Array.from(
      new Set(
        populatedRoles.flatMap((r) =>
          (r.permissionIds || []).map((p) => p.name),
        ),
      ),
    );

    return {
      id: user._id.toString(),
      email: user.email,
      phone: user.phone ?? null,
      status: user.status,
      emailVerified: user.emailVerified,
      roles,
      permissions,
      profile: user.profile,
      createdAt: user.createdAt,
    };
  }
}
