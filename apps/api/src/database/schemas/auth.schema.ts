import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AccountStatus } from '../enums.js';

@Schema({ _id: true, timestamps: true })
export class EmbeddedUserProfile {
  _id!: Types.ObjectId;

  @Prop({ type: String, default: null })
  firstName!: string | null;

  @Prop({ type: String, default: null })
  lastName!: string | null;

  @Prop({ type: String, default: null })
  displayName!: string | null;

  @Prop({ type: String, default: null })
  avatarUrl!: string | null;

  @Prop({ type: String, default: null })
  bio!: string | null;

  @Prop({ type: String, default: null })
  location!: string | null;

  @Prop({ type: String, default: null })
  country!: string | null;

  @Prop({ type: String, default: 'en' })
  preferredLanguage!: string;

  @Prop({ type: Boolean, default: true })
  showOnlineStatus!: boolean;

  @Prop({ type: Date, default: null })
  lastSeenAt!: Date | null;
}

export const EmbeddedUserProfileSchema = SchemaFactory.createForClass(EmbeddedUserProfile);
EmbeddedUserProfileSchema.set('toJSON', { virtuals: true });
EmbeddedUserProfileSchema.set('toObject', { virtuals: true });

@Schema({ collection: 'users', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class User {
  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ type: String, unique: true, sparse: true, default: undefined })
  phone?: string;

  @Prop({ type: String, required: true })
  passwordHash!: string;

  @Prop({ type: String, enum: AccountStatus, default: AccountStatus.ACTIVE })
  status!: AccountStatus;

  @Prop({ type: Boolean, default: false })
  emailVerified!: boolean;

  @Prop({ type: Date, default: null })
  emailVerifiedAt!: Date | null;

  @Prop({ type: Boolean, default: false })
  phoneVerified!: boolean;

  @Prop({ type: Date, default: null })
  phoneVerifiedAt!: Date | null;

  @Prop({ type: EmbeddedUserProfileSchema, default: null })
  profile!: EmbeddedUserProfile | null;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Role' }], default: [] })
  roleIds!: Types.ObjectId[];

  createdAt!: Date;
  updatedAt!: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ status: 1 });
UserSchema.index({ createdAt: -1 });

@Schema({ collection: 'user_sessions', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class UserSession {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  tokenHash!: string;

  @Prop({ type: String, default: null })
  deviceInfo!: string | null;

  @Prop({ type: String, default: null })
  ipAddress!: string | null;

  @Prop({ type: String, default: null })
  userAgent!: string | null;

  @Prop({ type: Boolean, default: false })
  isRevoked!: boolean;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export type UserSessionDocument = HydratedDocument<UserSession>;
export const UserSessionSchema = SchemaFactory.createForClass(UserSession);
UserSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

@Schema({ collection: 'permissions', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Permission {
  @Prop({ type: String, required: true, unique: true })
  name!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: String, default: null, index: true })
  module!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type PermissionDocument = HydratedDocument<Permission>;
export const PermissionSchema = SchemaFactory.createForClass(Permission);

@Schema({ collection: 'roles', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Role {
  @Prop({ type: String, required: true, unique: true })
  name!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: Boolean, default: false })
  isSystem!: boolean;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Permission' }], default: [] })
  permissionIds!: Types.ObjectId[];

  createdAt!: Date;
  updatedAt!: Date;
}

export type RoleDocument = HydratedDocument<Role>;
export const RoleSchema = SchemaFactory.createForClass(Role);

@Schema({ collection: 'audit_logs', timestamps: { createdAt: true, updatedAt: false }, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AuditLog {
  @Prop({ type: Types.ObjectId, ref: 'User', default: null, index: true })
  userId!: Types.ObjectId | null;

  @Prop({ type: String, required: true, index: true })
  action!: string;

  @Prop({ type: String, default: null })
  entityType!: string | null;

  @Prop({ type: String, default: null })
  entityId!: string | null;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: Object, default: null })
  metadata!: Record<string, unknown> | null;

  @Prop({ type: String, default: null })
  ipAddress!: string | null;

  @Prop({ type: String, default: null })
  userAgent!: string | null;

  createdAt!: Date;
}

export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ entityType: 1, entityId: 1 });
AuditLogSchema.index({ createdAt: -1 });

export enum RoleAssignmentAction {
  ASSIGNED = 'ASSIGNED',
  REVOKED = 'REVOKED',
}

@Schema({ collection: 'role_assignments', timestamps: { createdAt: true, updatedAt: false }, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class RoleAssignment {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Role', required: true, index: true })
  roleId!: Types.ObjectId;

  @Prop({ type: String, enum: RoleAssignmentAction, required: true })
  action!: RoleAssignmentAction;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  performedById!: Types.ObjectId | null;

  @Prop({ type: String, default: null, trim: true, maxlength: 500 })
  reason!: string | null;

  createdAt!: Date;
}

export type RoleAssignmentDocument = HydratedDocument<RoleAssignment>;
export const RoleAssignmentSchema = SchemaFactory.createForClass(RoleAssignment);
RoleAssignmentSchema.index({ userId: 1, createdAt: -1 });
RoleAssignmentSchema.index({ roleId: 1, createdAt: -1 });
RoleAssignmentSchema.index({ performedById: 1, createdAt: -1 });
