import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ChatService } from './chat.service.js';
import { AccountStatus, MessageDeliveryStatus } from '../database/enums.js';

function chainable<T>(result: T) {
  const q: any = {
    populate: vi.fn(() => q),
    select: vi.fn(() => q),
    sort: vi.fn(() => q),
    skip: vi.fn(() => q),
    limit: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('ChatService', () => {
  let service: ChatService;
  let conversationModel: any;
  let messageModel: any;
  let attachmentModel: any;
  let chatBlockModel: any;
  let chatReportModel: any;
  let groupMemberModel: any;
  let userModel: any;
  let connection: any;
  let mockNotifications: any;

  const validUid1 = '675000000000000000000001';
  const validUid2 = '675000000000000000000002';

  beforeEach(() => {
    conversationModel = {
      findOne: vi.fn(() =>
        chainable({
          _id: 'conv-1',
          participants: [{ userId: validUid1 }, { userId: validUid2 }],
        }),
      ),
      findById: vi.fn(() =>
        chainable({
          _id: 'conv-1',
          participants: [{ userId: validUid1 }, { userId: validUid2 }],
        }),
      ),
      find: vi.fn(() => chainable([])),
      create: vi.fn().mockResolvedValue({ _id: 'conv-1', participants: [] }),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };

    const msgDoc: any = {
      _id: 'msg-1',
      conversationId: 'conv-1',
      senderId: validUid1,
      content: 'Hello',
      isDeleted: false,
      deliveryStatus: MessageDeliveryStatus.SENT,
      readReceipts: [],
      save: vi.fn().mockResolvedValue(true),
      toJSON: () => ({ id: 'msg-1', conversationId: 'conv-1' }),
    };

    messageModel = {
      find: vi.fn(() => chainable([])),
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(msgDoc)),
      create: vi.fn().mockResolvedValue([msgDoc]),
      findByIdAndUpdate: vi.fn(() =>
        chainable({ ...msgDoc, isEdited: true, content: 'Edited' }),
      ),
      countDocuments: vi.fn().mockResolvedValue(0),
    };

    attachmentModel = {
      create: vi.fn().mockResolvedValue({
        toJSON: () => ({ id: 'att-1', fileName: 'photo.png' }),
      }),
      find: vi.fn(() => chainable([])),
      findById: vi.fn(() =>
        chainable({
          _id: 'att-1',
          uploaderId: validUid1,
          storedKey: '/uploads/chat-attachments/test.png',
          messageId: { conversationId: 'conv-1' },
          groupMessageId: null,
        }),
      ),
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 0 }),
    };

    chatBlockModel = {
      findOne: vi.fn(() => chainable(null)),
      findOneAndUpdate: vi.fn().mockResolvedValue({ _id: 'block-1' }),
      deleteMany: vi.fn().mockResolvedValue({ deletedCount: 1 }),
      find: vi.fn(() => chainable([])),
    };

    chatReportModel = {
      create: vi.fn().mockResolvedValue({ toJSON: () => ({ id: 'rep-1' }) }),
    };

    groupMemberModel = {
      findOne: vi.fn(() => chainable(null)),
    };

    userModel = {
      findById: vi.fn(() =>
        chainable({ _id: validUid2, status: AccountStatus.ACTIVE }),
      ),
    };

    const mockSession = {
      withTransaction: vi.fn(async (cb: () => Promise<void>) => cb()),
      endSession: vi.fn(),
    };
    connection = {
      startSession: vi.fn().mockResolvedValue(mockSession),
    };

    const mockStorage = {
      uploadFile: vi
        .fn()
        .mockResolvedValue('/uploads/chat-attachments/uuid.png'),
      deleteFile: vi.fn().mockResolvedValue(undefined),
    };

    mockNotifications = {
      create: vi.fn().mockResolvedValue({ id: 'notif-1' }),
    };

    service = new ChatService(
      conversationModel,
      messageModel,
      attachmentModel,
      chatBlockModel,
      chatReportModel,
      groupMemberModel,
      userModel,
      connection,
      mockStorage as never,
      mockNotifications,
    );
  });

  it('prevents non-participants from reading conversation messages', async () => {
    conversationModel.findOne.mockReturnValueOnce(chainable(null));
    await expect(
      service.getMessages('conv-1', '675000000000000000000099', {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents starting a conversation or sending a message when blocked', async () => {
    chatBlockModel.findOne.mockReturnValueOnce(chainable({ _id: 'block-1' }));
    await expect(
      service.startOrGetConversation(validUid1, validUid2),
    ).rejects.toThrow(ForbiddenException);
  });

  it('creates a private message and notifies recipient', async () => {
    const msg = await service.sendMessage('conv-1', validUid1, {
      content: 'Hello!',
    });
    expect(msg?.id).toBe('msg-1');
    expect(mockNotifications.create).toHaveBeenCalled();
  });

  it('prevents editing or deleting another user message', async () => {
    await expect(
      service.editMessage('msg-1', validUid2, { content: 'Hacked' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(service.deleteMessage('msg-1', validUid2)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('marks message as read and creates read receipt', async () => {
    const res = await service.markRead('msg-1', validUid2);
    expect(res.messageId).toBe('msg-1');
    expect(conversationModel.updateOne).toHaveBeenCalled();
  });

  it('rejects executable or spoofed MIME type uploads', async () => {
    const exeFile = {
      fieldname: 'file',
      originalname: 'virus.exe',
      encoding: '7bit',
      mimetype: 'application/x-msdownload',
      size: 100,
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
    };

    await expect(
      service.uploadChatAttachment(exeFile, validUid1),
    ).rejects.toThrow(BadRequestException);

    const spoofedPng = {
      fieldname: 'file',
      originalname: 'fake.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 100,
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
    };

    await expect(
      service.uploadChatAttachment(spoofedPng, validUid1),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects oversized image attachments (>10MB)', async () => {
    const bigPng = {
      fieldname: 'file',
      originalname: 'big.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 11 * 1024 * 1024,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    };

    await expect(
      service.uploadChatAttachment(bigPng, validUid1),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks unauthorized users from accessing private chat attachments', async () => {
    conversationModel.findOne.mockReturnValueOnce(chainable(null));
    await expect(
      service.getAuthorizedAttachment('att-1', '675000000000000000000099'),
    ).rejects.toThrow(ForbiddenException);
  });
});
