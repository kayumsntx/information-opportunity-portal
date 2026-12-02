import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger, OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../database/prisma.service.js';
import { ChatService } from '../chat/chat.service.js';
import { GroupsService } from '../groups/groups.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AccountStatus } from '../generated/prisma/enums.js';
import { getJwtSecret } from '../auth/constants/jwt.config.js';

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL
      ? Array.from(
          new Set([
            ...process.env.FRONTEND_URL.split(',').map((o) => o.trim()).filter(Boolean),
            'http://localhost:3000',
          ]),
        )
      : ['http://localhost:3000'],
    credentials: true,
  },
  namespace: '/realtime',
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(ChatGateway.name);
  private readonly onlineUsers = new Map<string, Set<string>>();
  private readonly eventTimestamps = new Map<string, number[]>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly chatService: ChatService,
    private readonly groupsService: GroupsService,
    private readonly notificationsService?: NotificationsService,
  ) {}

  onModuleInit() {
    this.notificationsService?.registerRealtimeEmitter({
      emitToUser: (userId: string, event: string, payload: unknown) => {
        this.server?.to(`user:${userId}`).emit(event, payload);
      },
    });
  }

  // ─── Authentication & Presence ──────────────────────────────────────────────

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const header = client.handshake.headers?.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    return null;
  }

  private checkRateLimit(userId: string): boolean {
    const now = Date.now();
    const windowMs = 10_000;
    const maxEvents = 30;
    const timestamps = (this.eventTimestamps.get(userId) ?? []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxEvents) {
      return false;
    }
    timestamps.push(now);
    this.eventTimestamps.set(userId, timestamps);
    return true;
  }

  private getAuthenticatedUserId(client: Socket): string | null {
    const userId = client.data?.userId;
    return typeof userId === 'string' ? userId : null;
  }

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      if (!token) {
        client.disconnect(true);
        return;
      }

      const secret = getJwtSecret();
      const payload = await this.jwtService.verifyAsync<{ sub: string }>(token, { secret });
      if (!payload?.sub) {
        client.disconnect(true);
        return;
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          status: true,
          profile: { select: { showOnlineStatus: true } },
        },
      });

      if (!user || user.status !== AccountStatus.ACTIVE) {
        client.disconnect(true);
        return;
      }

      client.data.userId = user.id;
      client.data.showOnlineStatus = user.profile?.showOnlineStatus ?? true;

      await client.join(`user:${user.id}`);

      const sockets = this.onlineUsers.get(user.id) ?? new Set<string>();
      const wasOffline = sockets.size === 0;
      sockets.add(client.id);
      this.onlineUsers.set(user.id, sockets);

      if (wasOffline && client.data.showOnlineStatus) {
        this.server.emit('presence:online', { userId: user.id });
      }
      client.emit('presence:update', {
        onlineUserIds: Array.from(this.onlineUsers.keys()),
      });

      if (this.notificationsService) {
        const { unreadCount } = await this.notificationsService.getUnreadCount(user.id);
        client.emit('notification:unread-count', { unreadCount });
      }
    } catch {
      this.logger.warn(`Rejected unauthenticated socket connection: ${client.id}`);
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId) return;

    const sockets = this.onlineUsers.get(userId);
    if (sockets) {
      sockets.delete(client.id);
      if (sockets.size === 0) {
        this.onlineUsers.delete(userId);
        await this.prisma.userProfile.updateMany({
          where: { userId },
          data: { lastSeenAt: new Date() },
        });
        if (client.data.showOnlineStatus) {
          this.server.emit('presence:offline', { userId, lastSeenAt: new Date().toISOString() });
        }
      }
    }
  }

  // ─── Private Chat Events ────────────────────────────────────────────────────

  @SubscribeMessage('conversation:join')
  async handleJoinConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversationId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    await this.chatService.assertParticipant(payload.conversationId, userId);
    await client.join(`conversation:${payload.conversationId}`);
    return { ok: true };
  }

  @SubscribeMessage('conversation:leave')
  async handleLeaveConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversationId: string },
  ) {
    await client.leave(`conversation:${payload.conversationId}`);
    return { ok: true };
  }

  @SubscribeMessage('message:send')
  async handlePrivateMessageSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversationId: string; content: string; replyToId?: string; attachmentIds?: string[] },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    const msg = await this.chatService.sendMessage(payload.conversationId, userId, {
      content: payload.content,
      replyToId: payload.replyToId,
      attachmentIds: payload.attachmentIds,
    });

    this.server.to(`conversation:${payload.conversationId}`).emit('message:new', msg);

    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId: payload.conversationId },
      select: { userId: true },
    });
    for (const m of members) {
      if (m.userId !== userId) {
        this.server.to(`user:${m.userId}`).emit('notification:new', {
          type: 'PRIVATE_MESSAGE',
          conversationId: payload.conversationId,
          message: msg,
        });
      }
    }

    return { ok: true, data: msg };
  }

  @SubscribeMessage('message:edit')
  async handlePrivateMessageEdit(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { messageId: string; content: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    const updated = await this.chatService.editMessage(payload.messageId, userId, {
      content: payload.content,
    });
    this.server.to(`conversation:${updated.conversationId}`).emit('message:edit', updated);
    return { ok: true, data: updated };
  }

  @SubscribeMessage('message:delete')
  async handlePrivateMessageDelete(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { messageId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    const deleted = await this.chatService.deleteMessage(payload.messageId, userId);
    this.server.to(`conversation:${deleted.conversationId}`).emit('message:delete', {
      id: deleted.id,
      conversationId: deleted.conversationId,
    });
    return { ok: true };
  }

  @SubscribeMessage('message:delivered')
  async handleMessageDelivered(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { messageId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId) return { ok: false };

    const updated = await this.chatService.markDelivered(payload.messageId, userId);
    this.server.to(`conversation:${updated.conversationId}`).emit('message:delivered', {
      messageId: payload.messageId,
      userId,
    });
    return { ok: true };
  }

  @SubscribeMessage('message:read')
  async handleMessageRead(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { messageId: string; conversationId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId) return { ok: false };

    const res = await this.chatService.markRead(payload.messageId, userId);
    this.server.to(`conversation:${payload.conversationId}`).emit('message:read', {
      messageId: payload.messageId,
      userId,
      readAt: res.readAt,
    });
    return { ok: true };
  }

  @SubscribeMessage('typing:start')
  async handleTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversationId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId) return;
    await this.chatService.assertParticipant(payload.conversationId, userId);
    client.to(`conversation:${payload.conversationId}`).emit('typing:start', {
      conversationId: payload.conversationId,
      userId,
    });
  }

  @SubscribeMessage('typing:stop')
  async handleTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { conversationId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId) return;
    await this.chatService.assertParticipant(payload.conversationId, userId);
    client.to(`conversation:${payload.conversationId}`).emit('typing:stop', {
      conversationId: payload.conversationId,
      userId,
    });
  }

  // ─── Group Chat Events ──────────────────────────────────────────────────────

  @SubscribeMessage('group:join')
  async handleJoinGroupRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { groupId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    await this.groupsService.assertActiveMember(payload.groupId, userId);
    await client.join(`group:${payload.groupId}`);
    this.server.to(`group:${payload.groupId}`).emit('group:member:joined', {
      groupId: payload.groupId,
      userId,
    });
    return { ok: true };
  }

  @SubscribeMessage('group:leave')
  async handleLeaveGroupRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { groupId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    await client.leave(`group:${payload.groupId}`);
    if (userId) {
      this.server.to(`group:${payload.groupId}`).emit('group:member:left', {
        groupId: payload.groupId,
        userId,
      });
    }
    return { ok: true };
  }

  @SubscribeMessage('group:message:send')
  async handleGroupMessageSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { groupId: string; content: string; replyToId?: string; attachmentIds?: string[] },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    const msg = await this.groupsService.sendGroupMessage(payload.groupId, userId, {
      content: payload.content,
      replyToId: payload.replyToId,
      attachmentIds: payload.attachmentIds,
    });

    this.server.to(`group:${payload.groupId}`).emit('group:message:new', msg);
    return { ok: true, data: msg };
  }

  @SubscribeMessage('group:message:edit')
  async handleGroupMessageEdit(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { messageId: string; content: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    const updated = await this.groupsService.editGroupMessage(payload.messageId, userId, {
      content: payload.content,
    });
    this.server.to(`group:${updated.groupId}`).emit('group:message:edit', updated);
    return { ok: true, data: updated };
  }

  @SubscribeMessage('group:message:delete')
  async handleGroupMessageDelete(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { messageId: string },
  ) {
    const userId = this.getAuthenticatedUserId(client);
    if (!userId || !this.checkRateLimit(userId)) return { ok: false, error: 'Unauthorized or rate-limited' };

    const deleted = await this.groupsService.deleteGroupMessage(payload.messageId, userId);
    this.server.to(`group:${deleted.groupId}`).emit('group:message:delete', {
      id: deleted.id,
      groupId: deleted.groupId,
    });
    return { ok: true };
  }
}
