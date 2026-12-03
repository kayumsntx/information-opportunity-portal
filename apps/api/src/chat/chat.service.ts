import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import * as path from 'path';
import * as fs from 'fs';
import { Types, type Connection, type Model } from 'mongoose';
import { STORAGE_SERVICE } from '../storage/storage.interface.js';
import type { IStorageService, UploadedFile } from '../storage/storage.interface.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  AccountStatus,
  MessageDeliveryStatus,
  NotificationType,
  ReportTargetType,
} from '../database/enums.js';
import {
  ChatBlock,
  ChatBlockDocument,
  ChatReport,
  ChatReportDocument,
  Conversation,
  ConversationDocument,
  GroupMember,
  GroupMemberDocument,
  Message,
  MessageAttachment,
  MessageAttachmentDocument,
  MessageDocument,
} from '../database/schemas/community.schema.js';
import { User, UserDocument } from '../database/schemas/auth.schema.js';
import {
  CreateChatReportDto,
  EditMessageDto,
  QueryMessagesDto,
  SendPrivateMessageDto,
} from './dto/chat.dto.js';

const ALLOWED_ATTACHMENT_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.txt', '.docx']);
const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_DOC_BYTES = 20 * 1024 * 1024;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class ChatService {
  constructor(
    @InjectModel(Conversation.name)
    private readonly conversationModel: Model<ConversationDocument>,
    @InjectModel(Message.name)
    private readonly messageModel: Model<MessageDocument>,
    @InjectModel(MessageAttachment.name)
    private readonly attachmentModel: Model<MessageAttachmentDocument>,
    @InjectModel(ChatBlock.name)
    private readonly chatBlockModel: Model<ChatBlockDocument>,
    @InjectModel(ChatReport.name)
    private readonly chatReportModel: Model<ChatReportDocument>,
    @InjectModel(GroupMember.name)
    private readonly groupMemberModel: Model<GroupMemberDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
    @Inject(STORAGE_SERVICE) private readonly storage: IStorageService,
    private readonly notifications: NotificationsService,
  ) {}

  private formatPublicUser(u: any) {
    if (!u || !u._id) return null;
    return {
      id: u._id.toString(),
      email: u.email,
      profile: u.profile
        ? {
            displayName: u.profile.displayName ?? null,
            firstName: u.profile.firstName ?? null,
            lastName: u.profile.lastName ?? null,
            avatarUrl: u.profile.avatarUrl ?? null,
            showOnlineStatus: u.profile.showOnlineStatus ?? true,
            lastSeenAt: u.profile.lastSeenAt ?? null,
          }
        : null,
    };
  }

  private formatConversation(conv: any, currentUserId?: string) {
    const id = conv._id.toString();
    const members = (conv.participants || []).map((p: any) => {
      const userObj = this.formatPublicUser(p.userId);
      const uid = userObj ? userObj.id : String(p.userId);
      if (
        currentUserId &&
        uid !== currentUserId &&
        userObj?.profile &&
        !userObj.profile.showOnlineStatus
      ) {
        userObj.profile.lastSeenAt = null;
      }
      return {
        userId: uid,
        lastReadAt: p.lastReadAt ?? null,
        joinedAt: p.joinedAt ?? conv.createdAt,
        user: userObj,
      };
    });

    return {
      ...conv,
      id,
      members,
    };
  }

  private async formatMessage(msg: any) {
    if (!msg) return null;
    const id = msg._id.toString();
    const senderObj = this.formatPublicUser(msg.senderId);
    const attachments = await this.attachmentModel
      .find({ messageId: msg._id })
      .lean();

    return {
      ...msg,
      id,
      conversationId: msg.conversationId.toString(),
      senderId: senderObj ? senderObj.id : String(msg.senderId),
      sender: senderObj,
      replyTo: msg.replyToId && msg.replyToId._id
        ? {
            id: msg.replyToId._id.toString(),
            content: msg.replyToId.content,
            senderId: msg.replyToId.senderId?.toString(),
            isDeleted: Boolean(msg.replyToId.isDeleted),
          }
        : null,
      attachments: attachments.map((a) => ({ ...a, id: a._id.toString() })),
    };
  }

  async assertParticipant(conversationId: string, userId: string) {
    const conv = await this.conversationModel
      .findOne({
        _id: conversationId,
        'participants.userId': new Types.ObjectId(userId),
      })
      .lean();
    if (!conv) {
      throw new ForbiddenException('You are not a participant in this conversation');
    }
    return conv.participants.find((p) => p.userId.toString() === userId)!;
  }

  async assertNotBlocked(userA: string, userB: string) {
    const block = await this.chatBlockModel
      .findOne({
        $or: [
          { blockerId: userA, blockedId: userB },
          { blockerId: userB, blockedId: userA },
        ],
      })
      .lean();
    if (block) {
      throw new ForbiddenException('Interaction blocked between these users');
    }
  }

  async startOrGetConversation(userId: string, recipientId: string) {
    if (userId === recipientId) {
      throw new BadRequestException('Cannot start a conversation with yourself');
    }

    const recipient = await this.userModel
      .findById(recipientId)
      .select('status')
      .lean();
    if (!recipient || recipient.status !== AccountStatus.ACTIVE) {
      throw new NotFoundException('Recipient user not found or inactive');
    }

    await this.assertNotBlocked(userId, recipientId);

    const u1 = new Types.ObjectId(userId);
    const u2 = new Types.ObjectId(recipientId);

    const existing = await this.conversationModel
      .findOne({
        isGroup: false,
        'participants.userId': { $all: [u1, u2] },
      })
      .populate('participants.userId', 'email profile')
      .lean();

    if (existing) {
      return this.formatConversation(existing, userId);
    }

    const created = await this.conversationModel.create({
      isGroup: false,
      participants: [{ userId: u1 }, { userId: u2 }],
    });

    const populated = await this.conversationModel
      .findById(created._id)
      .populate('participants.userId', 'email profile')
      .lean();

    return this.formatConversation(populated, userId);
  }

  async listConversations(userId: string) {
    const uid = new Types.ObjectId(userId);
    const conversations = await this.conversationModel
      .find({ 'participants.userId': uid })
      .populate('participants.userId', 'email profile')
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean();

    return Promise.all(
      conversations.map(async (conv) => {
        const myMembership = conv.participants.find(
          (p) =>
            (p.userId as any)._id?.toString() === userId ||
            String(p.userId) === userId,
        );
        const [lastMessageDoc, unreadCount] = await Promise.all([
          this.messageModel
            .findOne({ conversationId: conv._id })
            .select('content senderId isDeleted deliveryStatus createdAt')
            .sort({ createdAt: -1 })
            .lean(),
          this.messageModel.countDocuments({
            conversationId: conv._id,
            senderId: { $ne: uid },
            isDeleted: false,
            ...(myMembership?.lastReadAt
              ? { createdAt: { $gt: myMembership.lastReadAt } }
              : {}),
          }),
        ]);

        return {
          ...this.formatConversation(conv, userId),
          lastMessage: lastMessageDoc
            ? {
                ...lastMessageDoc,
                id: lastMessageDoc._id.toString(),
                senderId: lastMessageDoc.senderId.toString(),
              }
            : null,
          unreadCount,
        };
      }),
    );
  }

  async getMessages(
    conversationId: string,
    userId: string,
    query: QueryMessagesDto,
  ) {
    await this.assertParticipant(conversationId, userId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = { conversationId };
    if (query.q) {
      filter.isDeleted = false;
      filter.content = new RegExp(escapeRegex(query.q.trim()), 'i');
    }

    const [rows, total] = await Promise.all([
      this.messageModel
        .find(filter)
        .populate('senderId', 'email profile')
        .populate('replyToId', 'content senderId isDeleted')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.messageModel.countDocuments(filter),
    ]);

    const items = await Promise.all(
      rows.reverse().map((r) => this.formatMessage(r)),
    );

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async sendMessage(
    conversationId: string,
    userId: string,
    dto: SendPrivateMessageDto,
  ) {
    await this.assertParticipant(conversationId, userId);

    const conv = await this.conversationModel
      .findById(conversationId)
      .select('participants.userId')
      .lean();
    const otherMember = conv?.participants.find(
      (p) => p.userId.toString() !== userId,
    );
    if (otherMember) {
      await this.assertNotBlocked(userId, otherMember.userId.toString());
    }

    if (dto.replyToId) {
      const parent = await this.messageModel
        .findOne({ _id: dto.replyToId, conversationId })
        .lean();
      if (!parent) {
        throw new BadRequestException(
          'Reply target message not found in this conversation',
        );
      }
    }

    const session = await this.connection.startSession();
    let createdId = '';

    try {
      await session.withTransaction(async () => {
        const [created] = await this.messageModel.create(
          [
            {
              conversationId,
              senderId: userId,
              replyToId: dto.replyToId ?? null,
              content: dto.content.trim(),
              deliveryStatus: MessageDeliveryStatus.SENT,
            },
          ],
          { session },
        );
        createdId = created._id.toString();

        if (dto.attachmentIds && dto.attachmentIds.length > 0) {
          await this.attachmentModel.updateMany(
            {
              _id: { $in: dto.attachmentIds },
              uploaderId: userId,
              messageId: null,
              groupMessageId: null,
            },
            { $set: { messageId: created._id } },
            { session },
          );
        }

        await this.conversationModel.updateOne(
          {
            _id: conversationId,
            'participants.userId': new Types.ObjectId(userId),
          },
          {
            $set: {
              lastMessageAt: new Date(),
              lastMessagePreview: dto.content.trim().slice(0, 100),
              'participants.$.lastReadAt': new Date(),
            },
          },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    const populated = await this.messageModel
      .findById(createdId)
      .populate('senderId', 'email profile')
      .populate('replyToId', 'content senderId isDeleted')
      .lean();

    const message = await this.formatMessage(populated);

    if (otherMember && message) {
      await this.notifications.create({
        userId: otherMember.userId.toString(),
        type: NotificationType.PRIVATE_MESSAGE,
        title: 'New Private Message',
        body: message.content.slice(0, 120),
        data: { conversationId, messageId: message.id, senderId: userId },
      });
    }

    return message;
  }

  async editMessage(messageId: string, userId: string, dto: EditMessageDto) {
    const msg = await this.messageModel.findById(messageId);
    if (!msg) throw new NotFoundException('Message not found');
    if (msg.senderId.toString() !== userId) {
      throw new ForbiddenException('You can only edit your own messages');
    }
    if (msg.isDeleted) {
      throw new BadRequestException('Cannot edit a deleted message');
    }

    const updated = await this.messageModel
      .findByIdAndUpdate(
        messageId,
        {
          $set: {
            content: dto.content.trim(),
            isEdited: true,
            editedAt: new Date(),
          },
        },
        { new: true },
      )
      .populate('senderId', 'email profile')
      .lean();

    return this.formatMessage(updated);
  }

  async deleteMessage(messageId: string, userId: string) {
    const msg = await this.messageModel.findById(messageId);
    if (!msg) throw new NotFoundException('Message not found');
    if (msg.senderId.toString() !== userId) {
      throw new ForbiddenException('You can only delete your own messages');
    }

    const updated = await this.messageModel
      .findByIdAndUpdate(
        messageId,
        {
          $set: {
            isDeleted: true,
            deletedAt: new Date(),
            content: '[Message deleted]',
          },
        },
        { new: true },
      )
      .lean();

    return {
      ...updated,
      id: updated!._id.toString(),
      conversationId: updated!.conversationId.toString(),
    };
  }

  async markDelivered(messageId: string, userId: string) {
    const msg = await this.messageModel.findById(messageId);
    if (!msg) throw new NotFoundException('Message not found');
    await this.assertParticipant(msg.conversationId.toString(), userId);

    if (msg.senderId.toString() === userId) {
      return {
        ...msg.toJSON(),
        conversationId: msg.conversationId.toString(),
      };
    }

    const uid = new Types.ObjectId(userId);
    const now = new Date();
    const existing = msg.readReceipts.find((r) => r.userId.toString() === userId);
    if (existing) {
      existing.deliveredAt = now;
    } else {
      msg.readReceipts.push({ userId: uid, deliveredAt: now, readAt: null });
    }
    if (msg.deliveryStatus === MessageDeliveryStatus.SENT) {
      msg.deliveryStatus = MessageDeliveryStatus.DELIVERED;
    }
    await msg.save();

    return {
      ...msg.toJSON(),
      conversationId: msg.conversationId.toString(),
    };
  }

  async markRead(messageId: string, userId: string) {
    const msg = await this.messageModel.findById(messageId);
    if (!msg) throw new NotFoundException('Message not found');
    await this.assertParticipant(msg.conversationId.toString(), userId);

    const now = new Date();
    const uid = new Types.ObjectId(userId);
    const existing = msg.readReceipts.find((r) => r.userId.toString() === userId);
    if (existing) {
      existing.readAt = now;
      if (!existing.deliveredAt) existing.deliveredAt = now;
    } else {
      msg.readReceipts.push({ userId: uid, deliveredAt: now, readAt: now });
    }
    if (msg.senderId.toString() !== userId) {
      msg.deliveryStatus = MessageDeliveryStatus.READ;
    }
    await msg.save();

    await this.conversationModel.updateOne(
      { _id: msg.conversationId, 'participants.userId': uid },
      { $set: { 'participants.$.lastReadAt': now } },
    );

    return { messageId, readAt: now };
  }

  async blockUser(blockerId: string, blockedId: string, reason?: string) {
    if (blockerId === blockedId) {
      throw new BadRequestException('Cannot block yourself');
    }
    return this.chatBlockModel.findOneAndUpdate(
      { blockerId, blockedId },
      { $set: { reason: reason ?? null }, $setOnInsert: { blockerId, blockedId } },
      { upsert: true, new: true },
    );
  }

  async unblockUser(blockerId: string, blockedId: string) {
    await this.chatBlockModel.deleteMany({ blockerId, blockedId });
    return { message: 'User unblocked' };
  }

  async listBlockedUsers(userId: string) {
    const blocks = await this.chatBlockModel
      .find({ blockerId: userId })
      .populate('blockedId', 'email profile')
      .sort({ createdAt: -1 })
      .lean();
    return blocks.map((b: any) => ({
      ...b,
      id: b._id.toString(),
      blocked: this.formatPublicUser(b.blockedId),
    }));
  }

  async createReport(reporterId: string, dto: CreateChatReportDto) {
    if (dto.targetType === ReportTargetType.USER && !dto.reportedUserId) {
      throw new BadRequestException('reportedUserId is required for USER report');
    }
    if (dto.targetType === ReportTargetType.PRIVATE_MESSAGE && !dto.messageId) {
      throw new BadRequestException('messageId is required for PRIVATE_MESSAGE report');
    }
    if (dto.targetType === ReportTargetType.GROUP_MESSAGE && !dto.groupMessageId) {
      throw new BadRequestException('groupMessageId is required for GROUP_MESSAGE report');
    }
    if (dto.targetType === ReportTargetType.GROUP && !dto.groupId) {
      throw new BadRequestException('groupId is required for GROUP report');
    }

    const report = await this.chatReportModel.create({
      reporterId,
      targetType: dto.targetType,
      reportedUserId: dto.reportedUserId ?? null,
      messageId: dto.messageId ?? null,
      groupMessageId: dto.groupMessageId ?? null,
      groupId: dto.groupId ?? null,
      reason: dto.reason,
      details: dto.details ?? null,
    });
    return report.toJSON();
  }

  private verifyFileSignature(buffer: Buffer, ext: string): boolean {
    if (!buffer || buffer.length === 0) return false;
    if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) return false;
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x7f &&
      buffer[1] === 0x45 &&
      buffer[2] === 0x4c &&
      buffer[3] === 0x46
    ) {
      return false;
    }

    if (ext === '.jpg' || ext === '.jpeg') {
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (ext === '.png') {
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    }
    if (ext === '.webp') {
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    if (ext === '.pdf') {
      return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
    }
    if (ext === '.docx') {
      return buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    }
    if (ext === '.txt') return true;
    return false;
  }

  async uploadChatAttachment(file: UploadedFile | undefined, userId: string) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_ATTACHMENT_EXTS.has(ext) || !ALLOWED_ATTACHMENT_MIMES.has(file.mimetype)) {
      throw new BadRequestException(`Unsupported or unsafe file type: ${ext || file.mimetype}`);
    }

    if (!this.verifyFileSignature(file.buffer, ext)) {
      throw new BadRequestException('File contents do not match the declared file type');
    }

    const isImage = file.mimetype.startsWith('image/');
    const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_DOC_BYTES;
    if (file.size > maxBytes) {
      throw new BadRequestException(
        `File exceeds maximum allowed size (${maxBytes / (1024 * 1024)}MB)`,
      );
    }

    const storedKey = await this.storage.uploadFile(file, 'chat-attachments');

    const created = await this.attachmentModel.create({
      uploaderId: userId,
      fileName: path.basename(file.originalname),
      storedKey,
      mimeType: file.mimetype,
      fileSize: file.size,
    });
    return created.toJSON();
  }

  async getAuthorizedAttachment(
    attachmentId: string,
    userId: string,
  ): Promise<{
    attachment: { id: string; fileName: string; mimeType: string; [key: string]: unknown };
    fullPath: string;
  }> {
    const attachment = await this.attachmentModel
      .findById(attachmentId)
      .populate<{ messageId: { conversationId: Types.ObjectId } | null }>('messageId', 'conversationId')
      .populate<{ groupMessageId: { groupId: Types.ObjectId } | null }>('groupMessageId', 'groupId')
      .lean();

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    let authorized = attachment.uploaderId.toString() === userId;

    if (!authorized && attachment.messageId?.conversationId) {
      const conv = await this.conversationModel
        .findOne({
          _id: attachment.messageId.conversationId,
          'participants.userId': new Types.ObjectId(userId),
        })
        .lean();
      authorized = Boolean(conv);
    }

    if (!authorized && attachment.groupMessageId?.groupId) {
      const groupMember = await this.groupMemberModel
        .findOne({
          groupId: attachment.groupMessageId.groupId,
          userId,
        })
        .lean();
      authorized = Boolean(
        groupMember && groupMember.status !== 'BANNED' && groupMember.status !== 'LEFT',
      );
    }

    if (!authorized) {
      throw new ForbiddenException('You are not authorized to access this attachment');
    }

    const relative = attachment.storedKey.replace(/^\/uploads\//, '');
    const uploadRoot = path.resolve(process.cwd(), 'uploads');
    const fullPath = path.join(uploadRoot, relative);
    if (!fullPath.startsWith(uploadRoot) || !fs.existsSync(fullPath)) {
      throw new NotFoundException('Attachment file not found on storage');
    }

    return {
      attachment: { ...attachment, id: attachment._id.toString() },
      fullPath,
    };
  }
}
