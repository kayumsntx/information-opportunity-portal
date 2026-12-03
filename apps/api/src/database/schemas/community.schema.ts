import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  GroupMemberRole,
  GroupMemberStatus,
  GroupStatus,
  GroupVisibility,
  InvitationStatus,
  JoinRequestStatus,
  MessageDeliveryStatus,
  ReportStatus,
  ReportTargetType,
} from '../enums.js';

@Schema({ _id: false })
export class ConversationParticipantEmbedded {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Date, default: null })
  lastReadAt!: Date | null;

  @Prop({ type: Date, default: Date.now })
  joinedAt!: Date;
}

@Schema({ collection: 'conversations', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Conversation {
  @Prop({ type: Boolean, default: false })
  isGroup!: boolean;

  @Prop({ type: [ConversationParticipantEmbedded], default: [] })
  participants!: ConversationParticipantEmbedded[];

  @Prop({ type: Date, default: null, index: true })
  lastMessageAt!: Date | null;

  @Prop({ type: String, default: null })
  lastMessagePreview!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ConversationDocument = HydratedDocument<Conversation>;
export const ConversationSchema = SchemaFactory.createForClass(Conversation);
ConversationSchema.index({ 'participants.userId': 1 });

@Schema({ collection: 'message_attachments', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class MessageAttachment {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  uploaderId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Message', default: null, index: true })
  messageId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'GroupMessage', default: null, index: true })
  groupMessageId!: Types.ObjectId | null;

  @Prop({ type: String, required: true })
  fileName!: string;

  @Prop({ type: String, required: true })
  storedKey!: string;

  @Prop({ type: String, required: true })
  mimeType!: string;

  @Prop({ type: Number, required: true })
  fileSize!: number;

  createdAt!: Date;
  updatedAt!: Date;
}

export type MessageAttachmentDocument = HydratedDocument<MessageAttachment>;
export const MessageAttachmentSchema = SchemaFactory.createForClass(MessageAttachment);

@Schema({ _id: false })
export class MessageReadReceiptEmbedded {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Date, default: null })
  deliveredAt!: Date | null;

  @Prop({ type: Date, default: null })
  readAt!: Date | null;
}

@Schema({ collection: 'messages', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class Message {
  @Prop({ type: Types.ObjectId, ref: 'Conversation', required: true })
  conversationId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  senderId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Message', default: null })
  replyToId!: Types.ObjectId | null;

  @Prop({ type: String, default: '' })
  content!: string;

  @Prop({ type: String, enum: MessageDeliveryStatus, default: MessageDeliveryStatus.SENT })
  deliveryStatus!: MessageDeliveryStatus;

  @Prop({ type: Boolean, default: false })
  isEdited!: boolean;

  @Prop({ type: Date, default: null })
  editedAt!: Date | null;

  @Prop({ type: Boolean, default: false })
  isDeleted!: boolean;

  @Prop({ type: [MessageReadReceiptEmbedded], default: [] })
  readReceipts!: MessageReadReceiptEmbedded[];

  @Prop({ type: Date, default: null })
  deletedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type MessageDocument = HydratedDocument<Message>;
export const MessageSchema = SchemaFactory.createForClass(Message);
MessageSchema.index({ conversationId: 1, createdAt: -1 });

@Schema({ collection: 'chat_blocks', timestamps: { createdAt: true, updatedAt: false }, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class ChatBlock {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  blockerId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  blockedId!: Types.ObjectId;

  @Prop({ type: String, default: null })
  reason!: string | null;

  createdAt!: Date;
}

export type ChatBlockDocument = HydratedDocument<ChatBlock>;
export const ChatBlockSchema = SchemaFactory.createForClass(ChatBlock);
ChatBlockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });

@Schema({ collection: 'chat_groups', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class ChatGroup {
  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, required: true, unique: true })
  slug!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: String, default: null })
  avatarUrl!: string | null;

  @Prop({ type: String, default: null })
  imageUrl!: string | null;

  @Prop({ type: String, default: null })
  rules!: string | null;

  @Prop({ type: Boolean, default: true })
  allowModRemoveMember!: boolean;

  @Prop({ type: Number, default: 1 })
  memberCount!: number;

  @Prop({ type: String, enum: GroupVisibility, default: GroupVisibility.PUBLIC, index: true })
  visibility!: GroupVisibility;

  @Prop({ type: String, enum: GroupStatus, default: GroupStatus.ACTIVE, index: true })
  status!: GroupStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  ownerId!: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  requireApproval!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ChatGroupDocument = HydratedDocument<ChatGroup>;
export const ChatGroupSchema = SchemaFactory.createForClass(ChatGroup);

@Schema({ collection: 'group_members', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class GroupMember {
  @Prop({ type: Types.ObjectId, ref: 'ChatGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: GroupMemberRole, default: GroupMemberRole.MEMBER })
  role!: GroupMemberRole;

  @Prop({ type: String, enum: GroupMemberStatus, default: GroupMemberStatus.ACTIVE })
  status!: GroupMemberStatus;

  @Prop({ type: Date, default: null })
  mutedUntil!: Date | null;

  @Prop({ type: String, default: null })
  banReason!: string | null;

  @Prop({ type: Date, default: Date.now })
  joinedAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export type GroupMemberDocument = HydratedDocument<GroupMember>;
export const GroupMemberSchema = SchemaFactory.createForClass(GroupMember);
GroupMemberSchema.index({ groupId: 1, userId: 1 }, { unique: true });
GroupMemberSchema.index({ groupId: 1, role: 1, status: 1 });

@Schema({ collection: 'group_invitations', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class GroupInvitation {
  @Prop({ type: Types.ObjectId, ref: 'ChatGroup', required: true, index: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  inviterId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  inviteeId!: Types.ObjectId;

  @Prop({ type: String, enum: InvitationStatus, default: InvitationStatus.PENDING, index: true })
  status!: InvitationStatus;

  @Prop({ type: Date, default: null })
  expiresAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type GroupInvitationDocument = HydratedDocument<GroupInvitation>;
export const GroupInvitationSchema = SchemaFactory.createForClass(GroupInvitation);

@Schema({ collection: 'group_join_requests', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class GroupJoinRequest {
  @Prop({ type: Types.ObjectId, ref: 'ChatGroup', required: true, index: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  requesterId!: Types.ObjectId;

  @Prop({ type: String, default: null })
  message!: string | null;

  @Prop({ type: String, enum: JoinRequestStatus, default: JoinRequestStatus.PENDING, index: true })
  status!: JoinRequestStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  reviewedById!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type GroupJoinRequestDocument = HydratedDocument<GroupJoinRequest>;
export const GroupJoinRequestSchema = SchemaFactory.createForClass(GroupJoinRequest);

@Schema({ collection: 'group_messages', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class GroupMessage {
  @Prop({ type: Types.ObjectId, ref: 'ChatGroup', required: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  senderId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'GroupMessage', default: null })
  replyToId!: Types.ObjectId | null;

  @Prop({ type: String, default: '' })
  content!: string;

  @Prop({ type: Boolean, default: false })
  isEdited!: boolean;

  @Prop({ type: Date, default: null })
  editedAt!: Date | null;

  @Prop({ type: Boolean, default: false })
  isDeleted!: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  deletedById!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  deletedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type GroupMessageDocument = HydratedDocument<GroupMessage>;
export const GroupMessageSchema = SchemaFactory.createForClass(GroupMessage);
GroupMessageSchema.index({ groupId: 1, createdAt: -1 });

@Schema({ collection: 'group_moderation_logs', timestamps: { createdAt: true, updatedAt: false }, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class GroupModerationLog {
  @Prop({ type: Types.ObjectId, ref: 'ChatGroup', required: true, index: true })
  groupId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  actorId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  targetUserId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'GroupMessage', default: null })
  targetMessageId!: Types.ObjectId | null;

  @Prop({ type: String, required: true })
  action!: string;

  @Prop({ type: String, default: null })
  reason!: string | null;

  @Prop({ type: Object, default: null })
  metadata!: Record<string, unknown> | null;

  createdAt!: Date;
}

export type GroupModerationLogDocument = HydratedDocument<GroupModerationLog>;
export const GroupModerationLogSchema = SchemaFactory.createForClass(GroupModerationLog);

@Schema({ collection: 'chat_reports', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class ChatReport {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  reporterId!: Types.ObjectId;

  @Prop({ type: String, enum: ReportTargetType, required: true, index: true })
  targetType!: ReportTargetType;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  reportedUserId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'Message', default: null })
  messageId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'GroupMessage', default: null })
  groupMessageId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'ChatGroup', default: null })
  groupId!: Types.ObjectId | null;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: String, default: null })
  details!: string | null;

  @Prop({ type: String, enum: ReportStatus, default: ReportStatus.PENDING, index: true })
  status!: ReportStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  reviewedById!: Types.ObjectId | null;

  @Prop({ type: String, default: null })
  resolutionNotes!: string | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type ChatReportDocument = HydratedDocument<ChatReport>;
export const ChatReportSchema = SchemaFactory.createForClass(ChatReport);
