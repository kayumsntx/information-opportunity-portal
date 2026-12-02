import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service.js';
import { NotificationType } from '../generated/prisma/enums.js';

const mockNotif = {
  id: 'notif-1',
  userId: 'user-1',
  actorId: 'admin-1',
  type: NotificationType.POST_APPROVED,
  title: 'Post Approved',
  body: 'Your post was approved.',
  entityType: 'Post',
  entityId: 'post-1',
  actionUrl: '/author/posts/post-1/edit',
  data: null,
  isRead: false,
  readAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makePrisma() {
  return {
    notification: {
      create: vi.fn().mockResolvedValue(mockNotif),
      findMany: vi.fn().mockResolvedValue([mockNotif]),
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue(mockNotif),
      count: vi.fn().mockResolvedValue(1),
      update: vi.fn().mockResolvedValue({ ...mockNotif, isRead: true, readAt: new Date() }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      delete: vi.fn().mockResolvedValue(mockNotif),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    notificationPreference: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
    },
    user: {
      findMany: vi.fn().mockResolvedValue([{ id: 'admin-1' }, { id: 'admin-2' }]),
    },
    $transaction: vi.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
}

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: ReturnType<typeof makePrisma>;
  let emitter: { emitToUser: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = makePrisma();
    emitter = { emitToUser: vi.fn() };
    service = new NotificationsService(prisma as never);
    service.registerRealtimeEmitter(emitter);
  });

  it('creates a notification and emits notification:new and notification:unread-count', async () => {
    const res = await service.create({
      userId: 'user-1',
      actorId: 'admin-1',
      type: NotificationType.POST_APPROVED,
      title: 'Post Approved',
      body: 'Your post was approved.',
      entityType: 'Post',
      entityId: 'post-1',
    });

    expect(res?.id).toBe('notif-1');
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:new', mockNotif);
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:unread-count', {
      unreadCount: 1,
    });
  });

  it('respects NotificationPreference when inAppEnabled is false', async () => {
    prisma.notificationPreference.findUnique.mockResolvedValueOnce({ inAppEnabled: false });

    const res = await service.create({
      userId: 'user-1',
      type: NotificationType.POST_APPROVED,
      title: 'Post Approved',
      body: 'Your post was approved.',
    });

    expect(res).toBeNull();
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('prevents duplicate unread notifications for the same entity within 5 seconds', async () => {
    prisma.notification.findFirst.mockResolvedValueOnce(mockNotif);

    const res = await service.create({
      userId: 'user-1',
      type: NotificationType.POST_APPROVED,
      title: 'Post Approved',
      body: 'Duplicate',
      entityId: 'post-1',
    });

    expect(res).toEqual(mockNotif);
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('supports pagination and filtering by type and isRead', async () => {
    const res = await service.findForUser('user-1', {
      page: 2,
      limit: 10,
      type: NotificationType.POST_APPROVED,
      isRead: false,
    });

    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', type: NotificationType.POST_APPROVED, isRead: false },
        skip: 10,
        take: 10,
      }),
    );
    expect(res.totalPages).toBe(1);
  });

  it('enforces user ownership on get, markAsRead, and deleteOne', async () => {
    await expect(service.findOneForUser('notif-1', 'other-user')).rejects.toThrow(ForbiddenException);
    await expect(service.markAsRead('notif-1', 'other-user')).rejects.toThrow(ForbiddenException);
    await expect(service.deleteOne('notif-1', 'other-user')).rejects.toThrow(ForbiddenException);

    prisma.notification.findUnique.mockResolvedValueOnce(null);
    await expect(service.findOneForUser('missing', 'user-1')).rejects.toThrow(NotFoundException);
  });

  it('marks single notification as read and emits notification:read and unread-count', async () => {
    prisma.notification.count.mockResolvedValueOnce(0);
    const res = await service.markAsRead('notif-1', 'user-1');

    expect(res.isRead).toBe(true);
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:read', { id: 'notif-1' });
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:unread-count', {
      unreadCount: 0,
    });
  });

  it('marks all notifications as read', async () => {
    await service.markAllAsRead('user-1');
    expect(prisma.notification.updateMany).toHaveBeenCalled();
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:read', { all: true });
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:unread-count', {
      unreadCount: 0,
    });
  });

  it('returns default preferences and updates them in a transaction', async () => {
    const defaults = await service.getPreferences('user-1');
    expect(defaults.length).toBe(Object.values(NotificationType).length);
    expect(defaults[0].inAppEnabled).toBe(true);

    await service.updatePreferences('user-1', {
      preferences: [
        { notificationType: NotificationType.POST_APPROVED, inAppEnabled: false, emailEnabled: true },
      ],
    });
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('notifies all active SUPER_ADMIN users except the actor', async () => {
    await service.notifyAdmins({
      actorId: 'admin-1',
      type: NotificationType.POST_SUBMITTED,
      title: 'New Post',
      body: 'Review needed',
    });

    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: 'admin-2' }) }),
    );
  });
});
