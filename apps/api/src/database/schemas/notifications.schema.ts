import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { NotificationType } from '../enums.js';

@Schema({ collection: 'notifications', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Notification {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  actorId!: Types.ObjectId | null;

  @Prop({ type: String, enum: NotificationType, required: true })
  type!: NotificationType;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  body!: string;

  @Prop({ type: String, default: null })
  entityType!: string | null;

  @Prop({ type: String, default: null })
  entityId!: string | null;

  @Prop({ type: String, default: null })
  actionUrl!: string | null;

  @Prop({ type: Object, default: null })
  data!: Record<string, unknown> | null;

  @Prop({ type: Boolean, default: false })
  isRead!: boolean;

  @Prop({ type: Date, default: null })
  readAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

@Schema({ collection: 'notification_preferences', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class NotificationPreference {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: NotificationType, required: true })
  notificationType!: NotificationType;

  @Prop({ type: Boolean, default: true })
  inAppEnabled!: boolean;

  @Prop({ type: Boolean, default: false })
  emailEnabled!: boolean;

  @Prop({ type: Boolean, default: false })
  pushEnabled!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type NotificationPreferenceDocument = HydratedDocument<NotificationPreference>;
export const NotificationPreferenceSchema = SchemaFactory.createForClass(NotificationPreference);
NotificationPreferenceSchema.index({ userId: 1, notificationType: 1 }, { unique: true });
