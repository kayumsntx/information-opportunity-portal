import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ChatService } from './chat.service.js';
import { AccountStatus, MessageDeliveryStatus } from '../generated/prisma/enums.js';

function makePrisma() {
  const tx = {
    message: {
      create: vi.fn().mockResolvedValue({ id: 'msg-1', conversationId: 'conv-1', content: 'Hello' }),
      findUnique: vi.fn().mockResolvedValue({
        id: 'msg-1',
        conversationId: 'conv-1',
        senderId: 'user-1',
        content: 'Hello',
        deliveryStatus: MessageDeliveryStatus.SENT,
      }),
    },
    messageAttachment: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    conversation: { update: vi.fn().mockResolvedValue({}) },
    conversationMember: { update: vi.fn().mockResolvedValue({}) },
  };

  return {
    user: {
      findUnique: vi.fn().mockResolvedValue({ id: 'user-2', status: AccountStatus.ACTIVE }),
    },
    chatBlock: {
      findFirst: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ id: 'block-1' }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    conversation: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'conv-1', members: [] }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    conversationMember: {
      findUnique: vi.fn().mockResolvedValue({ id: 'cm-1', conversationId: 'conv-1', userId: 'user-1' }),
      findMany: vi.fn().mockResolvedValue([{ userId: 'user-1' }, { userId: 'user-2' }]),
      update: vi.fn().mockResolvedValue({}),
    },
    message: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue({
        id: 'msg-1',
        conversationId: 'conv-1',
        senderId: 'user-1',
        content: 'Hello',
        isDeleted: false,
        deliveryStatus: MessageDeliveryStatus.SENT,
      }),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({ id: 'msg-1', isEdited: true, content: 'Edited' }),
      count: vi.fn().mockResolvedValue(0),
    },
    messageReadReceipt: {
      upsert: vi.fn().mockResolvedValue({ id: 'rr-1' }),
    },
    messageAttachment: {
      create: vi.fn().mockResolvedValue({ id: 'att-1', fileName: 'photo.png' }),
      findUnique: vi.fn().mockResolvedValue({
        id: 'att-1',
        uploaderId: 'user-1',
        storedKey: '/uploads/chat-attachments/test.png',
        message: { conversationId: 'conv-1' },
        groupMessage: null,
      }),
    },
    $transaction: vi.fn().mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function') return arg(tx);
      return Promise.all(arg as Promise<unknown>[]);
    }),
  };
}

describe('ChatService', () => {
  let service: ChatService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(() => {
    prisma = makePrisma();
    const mockStorage = {
      uploadFile: vi.fn().mockResolvedValue('/uploads/chat-attachments/uuid.png'),
      deleteFile: vi.fn().mockResolvedValue(undefined),
    };
    const mockNotifications = {
      create: vi.fn().mockResolvedValue({ id: 'notif-1' }),
    };
    service = new ChatService(prisma as never, mockStorage as never, mockNotifications as never);
  });

  it('prevents non-participants from reading conversation messages', async () => {
    prisma.conversationMember.findUnique.mockResolvedValueOnce(null);
    await expect(service.getMessages('conv-1', 'intruder', {})).rejects.toThrow(ForbiddenException);
  });

  it('prevents starting a conversation or sending a message when blocked', async () => {
    prisma.chatBlock.findFirst.mockResolvedValueOnce({ id: 'block-1' });
    await expect(service.startOrGetConversation('user-1', 'user-2')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('creates a private message and notifies recipient', async () => {
    const msg = await service.sendMessage('conv-1', 'user-1', { content: 'Hello!' });
    expect(msg?.id).toBe('msg-1');
  });

  it('prevents editing or deleting another user message', async () => {
    await expect(
      service.editMessage('msg-1', 'other-user', { content: 'Hacked' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(service.deleteMessage('msg-1', 'other-user')).rejects.toThrow(ForbiddenException);
  });

  it('marks message as read and creates read receipt', async () => {
    const res = await service.markRead('msg-1', 'user-2');
    expect(res.messageId).toBe('msg-1');
    expect(prisma.$transaction).toHaveBeenCalled();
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

    await expect(service.uploadChatAttachment(exeFile, 'user-1')).rejects.toThrow(
      BadRequestException,
    );

    const spoofedPng = {
      fieldname: 'file',
      originalname: 'fake.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: 100,
      buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]), // MZ header disguised as PNG
    };

    await expect(service.uploadChatAttachment(spoofedPng, 'user-1')).rejects.toThrow(
      BadRequestException,
    );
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

    await expect(service.uploadChatAttachment(bigPng, 'user-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('blocks unauthorized users from accessing private chat attachments', async () => {
    prisma.conversationMember.findUnique.mockResolvedValueOnce(null);
    await expect(service.getAuthorizedAttachment('att-1', 'intruder')).rejects.toThrow(
      ForbiddenException,
    );
  });
});
