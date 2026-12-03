import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AccountStatus, NotificationType } from '../database/enums.js';
import {
  Notification,
  NotificationDocument,
  NotificationPreference,
  NotificationPreferenceDocument,
} from '../database/schemas/notifications.schema.js';
import {
  Role,
  RoleDocument,
  User,
  UserDocument,
} from '../database/schemas/auth.schema.js';
import {
  QueryNotificationsDto,
  UpdateNotificationPreferencesDto,
} from './dto/notifications.dto.js';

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

  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(NotificationPreference.name)
    private readonly notificationPrefModel: Model<NotificationPreferenceDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Role.name) private readonly roleModel: Model<RoleDocument>,
  ) {}

  registerRealtimeEmitter(emitter: NotificationRealtimeEmitter) {
    this.realtimeEmitter = emitter;
  }

  private async emitUnreadCount(userId: string) {
    if (!this.realtimeEmitter) return;
    const unreadCount = await this.notificationModel.countDocuments({
      userId,
      isRead: false,
    });
    this.realtimeEmitter.emitToUser(userId, 'notification:unread-count', {
      unreadCount,
    });
  }

  async create(params: CreateNotificationParams) {
    const pref = await this.notificationPrefModel
      .findOne({
        userId: params.userId,
        notificationType: params.type,
      })
      .lean();
    if (pref && !pref.inAppEnabled) {
      return null;
    }

    if (params.entityId) {
      const recentDuplicate = await this.notificationModel
        .findOne({
          userId: params.userId,
          type: params.type,
          entityId: params.entityId,
          isRead: false,
          createdAt: { $gte: new Date(Date.now() - 5000) },
        })
        .lean();
      if (recentDuplicate) {
        return { ...recentDuplicate, id: recentDuplicate._id.toString() };
      }
    }

    const createdDoc = await this.notificationModel.create({
      userId: params.userId,
      actorId: params.actorId ?? null,
      type: params.type,
      title: params.title,
      body: params.body,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
      actionUrl: params.actionUrl ?? null,
      data: params.data ?? null,
    });
    const created = createdDoc.toJSON();

    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(params.userId, 'notification:new', created);
      await this.emitUnreadCount(params.userId);
    }

    return created;
  }

  async notifyAdmins(params: Omit<CreateNotificationParams, 'userId'>) {
    try {
      const adminRole = await this.roleModel
        .findOne({ name: 'SUPER_ADMIN' })
        .select('_id')
        .lean();
      if (!adminRole) return;

      const admins = await this.userModel
        .find({
          status: AccountStatus.ACTIVE,
          roleIds: adminRole._id,
        })
        .select('_id')
        .lean();

      await Promise.all(
        admins
          .map((a) => a._id.toString())
          .filter((id) => id !== params.actorId)
          .map((adminId) => this.create({ ...params, userId: adminId })),
      );
    } catch {
      // Non-blocking
    }
  }

  async findForUser(userId: string, query: QueryNotificationsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = { userId };
    if (query.type) filter.type = query.type;
    if (query.isRead !== undefined) filter.isRead = query.isRead;

    const [items, total, unreadCount] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.notificationModel.countDocuments(filter),
      this.notificationModel.countDocuments({ userId, isRead: false }),
    ]);

    return {
      items: items.map((i) => ({ ...i, id: i._id.toString() })),
      total,
      unreadCount,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getUnreadCount(userId: string) {
    const unreadCount = await this.notificationModel.countDocuments({
      userId,
      isRead: false,
    });
    return { unreadCount };
  }

  async findOneForUser(notificationId: string, userId: string) {
    const notif = await this.notificationModel.findById(notificationId).lean();
    if (!notif) throw new NotFoundException('Notification not found');
    if (notif.userId.toString() !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return { ...notif, id: notif._id.toString() };
  }

  async markAsRead(notificationId: string, userId: string) {
    const notif = await this.findOneForUser(notificationId, userId);

    const updated = await this.notificationModel
      .findByIdAndUpdate(
        notif.id,
        { $set: { isRead: true, readAt: notif.readAt ?? new Date() } },
        { new: true },
      )
      .lean();

    const formatted = { ...updated, id: updated!._id.toString() };

    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(userId, 'notification:read', {
        id: formatted.id,
      });
      await this.emitUnreadCount(userId);
    }

    return formatted;
  }

  async markAllAsRead(userId: string) {
    await this.notificationModel.updateMany(
      { userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    );

    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(userId, 'notification:read', { all: true });
      this.realtimeEmitter.emitToUser(userId, 'notification:unread-count', {
        unreadCount: 0,
      });
    }

    return { message: 'All notifications marked as read' };
  }

  async deleteOne(notificationId: string, userId: string) {
    await this.findOneForUser(notificationId, userId);
    await this.notificationModel.deleteOne({ _id: notificationId });
    await this.emitUnreadCount(userId);
    return { message: 'Notification deleted' };
  }

  async deleteAll(userId: string) {
    await this.notificationModel.deleteMany({ userId });
    if (this.realtimeEmitter) {
      this.realtimeEmitter.emitToUser(userId, 'notification:unread-count', {
        unreadCount: 0,
      });
    }
    return { message: 'All notifications deleted' };
  }

  async getPreferences(userId: string) {
    const existing = await this.notificationPrefModel.find({ userId }).lean();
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

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    await Promise.all(
      dto.preferences.map((pref) =>
        this.notificationPrefModel.findOneAndUpdate(
          { userId, notificationType: pref.notificationType },
          {
            $set: {
              inAppEnabled: pref.inAppEnabled,
              emailEnabled: pref.emailEnabled,
            },
            $setOnInsert: {
              userId,
              notificationType: pref.notificationType,
            },
          },
          { upsert: true, new: true },
        ),
      ),
    );

    return this.getPreferences(userId);
  }
}
