import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service.js';
import { NotificationType } from '../database/enums.js';

const mockNotifDoc: any = {
  _id: 'notif-1',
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
mockNotifDoc.toJSON = () => ({ ...mockNotifDoc, id: 'notif-1' });

function chainable<T>(result: T) {
  const q: any = {
    select: vi.fn(() => q),
    sort: vi.fn(() => q),
    skip: vi.fn(() => q),
    limit: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('NotificationsService', () => {
  let service: NotificationsService;
  let notificationModel: any;
  let notificationPrefModel: any;
  let userModel: any;
  let roleModel: any;
  let emitter: { emitToUser: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    notificationModel = {
      create: vi.fn().mockResolvedValue(mockNotifDoc),
      find: vi.fn(() => chainable([mockNotifDoc])),
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() => chainable(mockNotifDoc)),
      countDocuments: vi.fn().mockResolvedValue(1),
      findByIdAndUpdate: vi.fn(() =>
        chainable({ ...mockNotifDoc, isRead: true, readAt: new Date() }),
      ),
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
      deleteOne: vi.fn().mockResolvedValue({ deletedCount: 1 }),
      deleteMany: vi.fn().mockResolvedValue({ deletedCount: 1 }),
    };
    notificationPrefModel = {
      findOne: vi.fn(() => chainable(null)),
      find: vi.fn(() => chainable([])),
      findOneAndUpdate: vi.fn().mockResolvedValue({}),
    };
    userModel = {
      find: vi.fn(() => chainable([{ _id: 'admin-1' }, { _id: 'admin-2' }])),
    };
    roleModel = {
      findOne: vi.fn(() => chainable({ _id: 'role-sa', name: 'SUPER_ADMIN' })),
    };

    emitter = { emitToUser: vi.fn() };
    service = new NotificationsService(
      notificationModel,
      notificationPrefModel,
      userModel,
      roleModel,
    );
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
    expect(emitter.emitToUser).toHaveBeenCalledWith(
      'user-1',
      'notification:new',
      expect.objectContaining({ id: 'notif-1' }),
    );
    expect(emitter.emitToUser).toHaveBeenCalledWith(
      'user-1',
      'notification:unread-count',
      { unreadCount: 1 },
    );
  });

  it('respects NotificationPreference when inAppEnabled is false', async () => {
    notificationPrefModel.findOne.mockReturnValueOnce(
      chainable({ inAppEnabled: false }),
    );

    const res = await service.create({
      userId: 'user-1',
      type: NotificationType.POST_APPROVED,
      title: 'Post Approved',
      body: 'Your post was approved.',
    });

    expect(res).toBeNull();
    expect(notificationModel.create).not.toHaveBeenCalled();
  });

  it('prevents duplicate unread notifications for the same entity within 5 seconds', async () => {
    notificationModel.findOne.mockReturnValueOnce(chainable(mockNotifDoc));

    const res = await service.create({
      userId: 'user-1',
      type: NotificationType.POST_APPROVED,
      title: 'Post Approved',
      body: 'Duplicate',
      entityId: 'post-1',
    });

    expect(res?.id).toBe('notif-1');
    expect(notificationModel.create).not.toHaveBeenCalled();
  });

  it('supports pagination and filtering by type and isRead', async () => {
    const res = await service.findForUser('user-1', {
      page: 2,
      limit: 10,
      type: NotificationType.POST_APPROVED,
      isRead: false,
    });

    expect(notificationModel.find).toHaveBeenCalledWith({
      userId: 'user-1',
      type: NotificationType.POST_APPROVED,
      isRead: false,
    });
    expect(res.totalPages).toBe(1);
  });

  it('enforces user ownership on get, markAsRead, and deleteOne', async () => {
    await expect(
      service.findOneForUser('notif-1', 'other-user'),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.markAsRead('notif-1', 'other-user')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.deleteOne('notif-1', 'other-user')).rejects.toThrow(
      ForbiddenException,
    );

    notificationModel.findById.mockReturnValueOnce(chainable(null));
    await expect(service.findOneForUser('missing', 'user-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('marks single notification as read and emits notification:read and unread-count', async () => {
    notificationModel.countDocuments.mockResolvedValueOnce(0);
    const res = await service.markAsRead('notif-1', 'user-1');

    expect(res.isRead).toBe(true);
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:read', {
      id: 'notif-1',
    });
    expect(emitter.emitToUser).toHaveBeenCalledWith(
      'user-1',
      'notification:unread-count',
      { unreadCount: 0 },
    );
  });

  it('marks all notifications as read', async () => {
    await service.markAllAsRead('user-1');
    expect(notificationModel.updateMany).toHaveBeenCalled();
    expect(emitter.emitToUser).toHaveBeenCalledWith('user-1', 'notification:read', {
      all: true,
    });
  });

  it('returns default preferences and updates them', async () => {
    const defaults = await service.getPreferences('user-1');
    expect(defaults.length).toBe(Object.values(NotificationType).length);
    expect(defaults[0].inAppEnabled).toBe(true);

    await service.updatePreferences('user-1', {
      preferences: [
        {
          notificationType: NotificationType.POST_APPROVED,
          inAppEnabled: false,
          emailEnabled: true,
        },
      ],
    });
    expect(notificationPrefModel.findOneAndUpdate).toHaveBeenCalled();
  });

  it('notifies all active SUPER_ADMIN users except the actor', async () => {
    await service.notifyAdmins({
      actorId: 'admin-1',
      type: NotificationType.POST_SUBMITTED,
      title: 'Submitted',
      body: 'New post',
    });
    expect(notificationModel.create).toHaveBeenCalledTimes(1);
    expect(notificationModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'admin-2' }),
    );
  });
});
