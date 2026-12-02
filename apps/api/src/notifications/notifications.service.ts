import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AccountStatus, NotificationType } from '../generated/prisma/enums.js';
import { QueryNotificationsDto, UpdateNotificationPreferencesDto } from './dto/notifications.dto.js';

export interface NotificationRealtimeEmitter {
  emitToUser(userId: string, event: string, payload: unknown): void;
}

export interface CreateNotificationParams {
  userId: string;
  actorId?: string;
  type: NotificationType;
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
  actionUrl?: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  private realtimeEmitter: NotificationRealtimeEmitter | null = null;

  constructor(private readonly prisma: PrismaService) {}

  registerRealtimeEmitter(emitter: NotificationRealtimeEmitter) {
    this.realtimeEmitter = emitter;
  }

  private async emitUnreadCount(userId: string) {
    if (!this.realtimeEmitter) return;
    const unreadCount = await this.prisma.notification.count({
      where: { userId, isRead: false },
    });
    this.realtimeEmitter.emitToUser(userId, 'notification:unread-count', { unreadCount });
  }

  async create(params: CreateNotificationParams) {
    if (this.prisma.notificationPreference) {
      const pref = await this.prisma.notificationPreference.findUnique({
        where: {
          userId_notificationType: {
            userId: params.userId,
            notificationType: params.type,
          },
        },
      });
      if (pref && !pref.inAppEnabled) {
        return null;
      }
    }

    if (params.entityId) {
      const recentDuplicate = await this.prisma.notification.findFirst({
        where: {
          userId: params.userId,
          type: params.type,
          entityId: params.entityId,
          isRead: false,
          createdAt: { gte: new Date(Date.now() - 5000) },
        },
      });
      if (recentDuplicate) {
        return recentDuplicate;
      }
    }

    const created = await this.prisma.notification.create({
      data: {
        userId: params.userId,
        actorId: params.actorId,
        type: params.type,
        title: params.title,
        body: params.body,
        entityType: params.entityType,
        entityId: params.entityId,
        actionUrl: params.actionUrl,
        data: params.data ? (params.data as Prisma.InputJsonValue) : undefined,
      },
    });

    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(params.userId, 'notification:new', created);
      await this.emitUnreadCount(params.userId);
    }

    return created;
  }

  async notifyAdmins(params: Omit<CreateNotificationParams, 'userId'>) {
    try {
      const admins = await this.prisma.user.findMany({
        where: {
          status: AccountStatus.ACTIVE,
          userRoles: { some: { role: { name: 'SUPER_ADMIN' } } },
        },
        select: { id: true },
      });

      await Promise.all(
        admins
          .filter((a) => a.id !== params.actorId)
          .map((admin) => this.create({ ...params, userId: admin.id })),
      );
    } catch {
      // Non-blocking
    }
  }

  async findForUser(userId: string, query: QueryNotificationsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = {
      userId,
      ...(query.type ? { type: query.type } : {}),
      ...(query.isRead !== undefined ? { isRead: query.isRead } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items,
      total,
      unreadCount,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getUnreadCount(userId: string) {
    const unreadCount = await this.prisma.notification.count({
      where: { userId, isRead: false },
    });
    return { unreadCount };
  }

  async findOneForUser(notificationId: string, userId: string) {
    const notif = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notif) throw new NotFoundException('Notification not found');
    if (notif.userId !== userId) throw new ForbiddenException('Access denied');
    return notif;
  }

  async markAsRead(notificationId: string, userId: string) {
    const notif = await this.findOneForUser(notificationId, userId);

    const updated = await this.prisma.notification.update({
      where: { id: notif.id },
      data: { isRead: true, readAt: notif.readAt ?? new Date() },
    });

    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(userId, 'notification:read', { id: updated.id });
      await this.emitUnreadCount(userId);
    }

    return updated;
  }

  async markAllAsRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(userId, 'notification:read', { all: true });
      this.realtimeEmitter.emitToUser(userId, 'notification:unread-count', { unreadCount: 0 });
    }

    return { message: 'All notifications marked as read' };
  }

  async deleteOne(notificationId: string, userId: string) {
    await this.findOneForUser(notificationId, userId);
    await this.prisma.notification.delete({ where: { id: notificationId } });
    await this.emitUnreadCount(userId);
    return { message: 'Notification deleted' };
  }

  async deleteAll(userId: string) {
    await this.prisma.notification.deleteMany({ where: { userId } });
    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(userId, 'notification:unread-count', { unreadCount: 0 });
    }
    return { message: 'All notifications deleted' };
  }

  async getPreferences(userId: string) {
    const existing = await this.prisma.notificationPreference.findMany({
      where: { userId },
    });
    const map = new Map(existing.map((p) => [p.notificationType, p]));

    return Object.values(NotificationType).map((notificationType) => {
      const saved = map.get(notificationType);
      return {
        notificationType,
        inAppEnabled: saved ? saved.inAppEnabled : true,
        emailEnabled: saved ? saved.emailEnabled : false,
      };
    });
  }

  async updatePreferences(userId: string, dto: UpdateNotificationPreferencesDto) {
    await this.prisma.$transaction(
      dto.preferences.map((pref) =>
        this.prisma.notificationPreference.upsert({
          where: {
            userId_notificationType: {
              userId,
              notificationType: pref.notificationType,
            },
          },
          create: {
            userId,
            notificationType: pref.notificationType,
            inAppEnabled: pref.inAppEnabled,
            emailEnabled: pref.emailEnabled,
          },
          update: {
            inAppEnabled: pref.inAppEnabled,
            emailEnabled: pref.emailEnabled,
          },
        }),
      ),
    );

    return this.getPreferences(userId);
  }
}
