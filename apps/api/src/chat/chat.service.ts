import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';
import { PrismaService } from '../database/prisma.service.js';
import { STORAGE_SERVICE } from '../storage/storage.interface.js';
import type { IStorageService, UploadedFile } from '../storage/storage.interface.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  AccountStatus,
  MessageDeliveryStatus,
  NotificationType,
  ReportTargetType,
} from '../generated/prisma/enums.js';
import {
  SendPrivateMessageDto,
  EditMessageDto,
  QueryMessagesDto,
  CreateChatReportDto,
} from './dto/chat.dto.js';

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  profile: {
    select: {
      displayName: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
      showOnlineStatus: true,
      lastSeenAt: true,
    },
  },
};

const ALLOWED_ATTACHMENT_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.txt', '.docx']);
const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_DOC_BYTES = 20 * 1024 * 1024;   // 20MB

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storage: IStorageService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Authorization & Block Helpers ──────────────────────────────────────────

  async assertParticipant(conversationId: string, userId: string) {
    const member = await this.prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!member) {
      throw new ForbiddenException('You are not a participant in this conversation');
    }
    return member;
  }

  async assertNotBlocked(userA: string, userB: string) {
    const block = await this.prisma.chatBlock.findFirst({
      where: {
        OR: [
          { blockerId: userA, blockedId: userB },
          { blockerId: userB, blockedId: userA },
        ],
      },
    });
    if (block) {
      throw new ForbiddenException('Interaction blocked between these users');
    }
  }

  // ─── Conversations ──────────────────────────────────────────────────────────

  async startOrGetConversation(userId: string, recipientId: string) {
    if (userId === recipientId) {
      throw new BadRequestException('Cannot start a conversation with yourself');
    }

    const recipient = await this.prisma.user.findUnique({
      where: { id: recipientId },
      select: { id: true, status: true },
    });
    if (!recipient || recipient.status !== AccountStatus.ACTIVE) {
      throw new NotFoundException('Recipient user not found or inactive');
    }

    await this.assertNotBlocked(userId, recipientId);

    // Check if 1-to-1 conversation already exists between these two users
    const existing = await this.prisma.conversation.findFirst({
      where: {
        AND: [
          { members: { some: { userId } } },
          { members: { some: { userId: recipientId } } },
        ],
      },
      include: {
        members: { include: { user: { select: USER_PUBLIC_SELECT } } },
      },
    });

    if (existing) {
      return existing;
    }

    return this.prisma.conversation.create({
      data: {
        members: {
          create: [{ userId }, { userId: recipientId }],
        },
      },
      include: {
        members: { include: { user: { select: USER_PUBLIC_SELECT } } },
      },
    });
  }

  async listConversations(userId: string) {
    const conversations = await this.prisma.conversation.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: { include: { user: { select: USER_PUBLIC_SELECT } } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            content: true,
            senderId: true,
            isDeleted: true,
            deliveryStatus: true,
            createdAt: true,
          },
        },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
    });

    const results = await Promise.all(
      conversations.map(async (conv) => {
        const myMembership = conv.members.find((m) => m.userId === userId);
        const unreadCount = await this.prisma.message.count({
          where: {
            conversationId: conv.id,
            senderId: { not: userId },
            isDeleted: false,
            ...(myMembership?.lastReadAt
              ? { createdAt: { gt: myMembership.lastReadAt } }
              : {}),
          },
        });

        // Respect privacy setting for lastSeenAt on other participants
        const sanitizedMembers = conv.members.map((m) => {
          if (m.userId !== userId && m.user.profile && !m.user.profile.showOnlineStatus) {
            return {
              ...m,
              user: {
                ...m.user,
                profile: { ...m.user.profile, lastSeenAt: null },
              },
            };
          }
          return m;
        });

        return {
          ...conv,
          members: sanitizedMembers,
          lastMessage: conv.messages[0] ?? null,
          unreadCount,
        };
      }),
    );

    return results;
  }

  // ─── Messages ───────────────────────────────────────────────────────────────

  async getMessages(conversationId: string, userId: string, query: QueryMessagesDto) {
    await this.assertParticipant(conversationId, userId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const skip = (page - 1) * limit;

    const where = {
      conversationId,
      ...(query.q
        ? {
            isDeleted: false,
            content: { contains: query.q.trim(), mode: 'insensitive' as const },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.message.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          sender: { select: USER_PUBLIC_SELECT },
          replyTo: {
            select: { id: true, content: true, senderId: true, isDeleted: true },
          },
          attachments: true,
          readReceipts: true,
        },
      }),
      this.prisma.message.count({ where }),
    ]);

    return {
      items: items.reverse(),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async sendMessage(conversationId: string, userId: string, dto: SendPrivateMessageDto) {
    await this.assertParticipant(conversationId, userId);

    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    const otherMember = members.find((m) => m.userId !== userId);
    if (otherMember) {
      await this.assertNotBlocked(userId, otherMember.userId);
    }

    if (dto.replyToId) {
      const parent = await this.prisma.message.findFirst({
        where: { id: dto.replyToId, conversationId },
      });
      if (!parent) {
        throw new BadRequestException('Reply target message not found in this conversation');
      }
    }

    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          conversationId,
          senderId: userId,
          replyToId: dto.replyToId,
          content: dto.content.trim(),
          deliveryStatus: MessageDeliveryStatus.SENT,
        },
      });

      if (dto.attachmentIds && dto.attachmentIds.length > 0) {
        await tx.messageAttachment.updateMany({
          where: {
            id: { in: dto.attachmentIds },
            uploaderId: userId,
            messageId: null,
            groupMessageId: null,
          },
          data: { messageId: created.id },
        });
      }

      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: new Date() },
      });

      await tx.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastReadAt: new Date() },
      });

      return tx.message.findUnique({
        where: { id: created.id },
        include: {
          sender: { select: USER_PUBLIC_SELECT },
          replyTo: {
            select: { id: true, content: true, senderId: true, isDeleted: true },
          },
          attachments: true,
          readReceipts: true,
        },
      });
    });

    if (otherMember && message) {
      await this.notifications.create({
        userId: otherMember.userId,
        type: NotificationType.PRIVATE_MESSAGE,
        title: 'New Private Message',
        body: message.content.slice(0, 120),
        data: { conversationId, messageId: message.id, senderId: userId },
      });
    }

    return message;
  }

  async editMessage(messageId: string, userId: string, dto: EditMessageDto) {
    const msg = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException('Message not found');
    if (msg.senderId !== userId) {
      throw new ForbiddenException('You can only edit your own messages');
    }
    if (msg.isDeleted) {
      throw new BadRequestException('Cannot edit a deleted message');
    }

    return this.prisma.message.update({
      where: { id: messageId },
      data: {
        content: dto.content.trim(),
        isEdited: true,
        editedAt: new Date(),
      },
      include: {
        sender: { select: USER_PUBLIC_SELECT },
        attachments: true,
        readReceipts: true,
      },
    });
  }

  async deleteMessage(messageId: string, userId: string) {
    const msg = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException('Message not found');
    if (msg.senderId !== userId) {
      throw new ForbiddenException('You can only delete your own messages');
    }

    return this.prisma.message.update({
      where: { id: messageId },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
        content: '[Message deleted]',
      },
    });
  }

  async markDelivered(messageId: string, userId: string) {
    const msg = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException('Message not found');
    await this.assertParticipant(msg.conversationId, userId);

    if (msg.senderId === userId) return msg;

    await this.prisma.messageReadReceipt.upsert({
      where: { messageId_userId: { messageId, userId } },
      create: { messageId, userId, deliveredAt: new Date() },
      update: { deliveredAt: new Date() },
    });

    if (msg.deliveryStatus === MessageDeliveryStatus.SENT) {
      return this.prisma.message.update({
        where: { id: messageId },
        data: { deliveryStatus: MessageDeliveryStatus.DELIVERED },
      });
    }
    return msg;
  }

  async markRead(messageId: string, userId: string) {
    const msg = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException('Message not found');
    await this.assertParticipant(msg.conversationId, userId);

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.messageReadReceipt.upsert({
        where: { messageId_userId: { messageId, userId } },
        create: { messageId, userId, deliveredAt: now, readAt: now },
        update: { readAt: now },
      }),
      this.prisma.conversationMember.update({
        where: { conversationId_userId: { conversationId: msg.conversationId, userId } },
        data: { lastReadAt: now },
      }),
      ...(msg.senderId !== userId
        ? [
            this.prisma.message.update({
              where: { id: messageId },
              data: { deliveryStatus: MessageDeliveryStatus.READ },
            }),
          ]
        : []),
    ]);

    return { messageId, readAt: now };
  }

  // ─── Blocking & Reporting ───────────────────────────────────────────────────

  async blockUser(blockerId: string, blockedId: string, reason?: string) {
    if (blockerId === blockedId) {
      throw new BadRequestException('Cannot block yourself');
    }
    return this.prisma.chatBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId, reason },
      update: { reason },
    });
  }

  async unblockUser(blockerId: string, blockedId: string) {
    await this.prisma.chatBlock.deleteMany({
      where: { blockerId, blockedId },
    });
    return { message: 'User unblocked' };
  }

  async listBlockedUsers(userId: string) {
    return this.prisma.chatBlock.findMany({
      where: { blockerId: userId },
      include: { blocked: { select: USER_PUBLIC_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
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

    return this.prisma.chatReport.create({
      data: {
        reporterId,
        targetType: dto.targetType,
        reportedUserId: dto.reportedUserId,
        messageId: dto.messageId,
        groupMessageId: dto.groupMessageId,
        groupId: dto.groupId,
        reason: dto.reason,
        details: dto.details,
      },
    });
  }

  // ─── Secure Private Attachments ─────────────────────────────────────────────

  private verifyFileSignature(buffer: Buffer, ext: string): boolean {
    if (!buffer || buffer.length === 0) return false;

    // Reject Windows PE / ELF / Mach-O executables immediately
    if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) return false; // MZ (.exe/.dll)
    if (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) return false; // ELF

    if (ext === '.jpg' || ext === '.jpeg') {
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (ext === '.png') {
      return buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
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
      return buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b; // PK zip header
    }
    if (ext === '.txt') {
      return true;
    }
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
      throw new BadRequestException(`File exceeds maximum allowed size (${maxBytes / (1024 * 1024)}MB)`);
    }

    const storedKey = await this.storage.uploadFile(file, 'chat-attachments');

    return this.prisma.messageAttachment.create({
      data: {
        uploaderId: userId,
        fileName: path.basename(file.originalname),
        storedKey,
        mimeType: file.mimetype,
        fileSize: file.size,
      },
    });
  }

  async getAuthorizedAttachment(attachmentId: string, userId: string) {
    const attachment = await this.prisma.messageAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        message: { select: { conversationId: true } },
        groupMessage: { select: { groupId: true } },
      },
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    let authorized = attachment.uploaderId === userId;

    if (!authorized && attachment.message?.conversationId) {
      const member = await this.prisma.conversationMember.findUnique({
        where: {
          conversationId_userId: {
            conversationId: attachment.message.conversationId,
            userId,
          },
        },
      });
      authorized = Boolean(member);
    }

    if (!authorized && attachment.groupMessage?.groupId) {
      const groupMember = await this.prisma.groupMember.findUnique({
        where: {
          groupId_userId: {
            groupId: attachment.groupMessage.groupId,
            userId,
          },
        },
      });
      authorized = Boolean(groupMember && groupMember.status !== 'BANNED' && groupMember.status !== 'LEFT');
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

    return { attachment, fullPath };
  }
}
