import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { ChatGateway } from './chat.gateway.js';
import { AccountStatus } from '../generated/prisma/enums.js';

describe('ChatGateway Security & Authorization', () => {
  let gateway: ChatGateway;
  let mockJwt: { verifyAsync: ReturnType<typeof vi.fn> };
  let mockPrisma: { user: { findUnique: ReturnType<typeof vi.fn> }; userProfile: { updateMany: ReturnType<typeof vi.fn> } };
  let mockChatService: { assertParticipant: ReturnType<typeof vi.fn> };
  let mockGroupsService: { assertActiveMember: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    mockJwt = {
      verifyAsync: vi.fn().mockResolvedValue({ sub: 'user-1' }),
    };
    mockPrisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'user-1',
          status: AccountStatus.ACTIVE,
          profile: { showOnlineStatus: true },
        }),
      },
      userProfile: { updateMany: vi.fn().mockResolvedValue({}) },
    };
    mockChatService = {
      assertParticipant: vi.fn().mockResolvedValue({}),
    };
    mockGroupsService = {
      assertActiveMember: vi.fn().mockResolvedValue({}),
    };

    gateway = new ChatGateway(
      mockJwt as never,
      mockPrisma as never,
      mockChatService as never,
      mockGroupsService as never,
    );
    gateway.server = { emit: vi.fn(), to: vi.fn().mockReturnValue({ emit: vi.fn() }) } as never;
  });

  it('disconnects unauthenticated socket connections without a token', async () => {
    const client = {
      id: 'sock-1',
      handshake: { auth: {}, headers: {} },
      data: {},
      disconnect: vi.fn(),
      join: vi.fn(),
      emit: vi.fn(),
    };

    await gateway.handleConnection(client as never);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('disconnects socket connections with invalid or expired JWT tokens', async () => {
    mockJwt.verifyAsync.mockRejectedValueOnce(new Error('jwt expired'));
    const client = {
      id: 'sock-2',
      handshake: { auth: { token: 'expired.jwt.token' }, headers: {} },
      data: {},
      disconnect: vi.fn(),
      join: vi.fn(),
      emit: vi.fn(),
    };

    await gateway.handleConnection(client as never);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('authenticates valid token and derives userId from verified token', async () => {
    const client = {
      id: 'sock-3',
      handshake: { auth: { token: 'valid.jwt.token' }, headers: {} },
      data: {} as Record<string, unknown>,
      disconnect: vi.fn(),
      join: vi.fn(),
      emit: vi.fn(),
    };

    await gateway.handleConnection(client as never);
    expect(client.disconnect).not.toHaveBeenCalled();
    expect(client.data.userId).toBe('user-1');
    expect(client.join).toHaveBeenCalledWith('user:user-1');
  });

  it('blocks non-participants from joining private conversation rooms', async () => {
    mockChatService.assertParticipant.mockRejectedValueOnce(new ForbiddenException('Not a participant'));
    const client = {
      data: { userId: 'user-1' },
      join: vi.fn(),
    };

    await expect(
      gateway.handleJoinConversation(client as never, { conversationId: 'conv-secret' }),
    ).rejects.toThrow(ForbiddenException);
    expect(client.join).not.toHaveBeenCalled();
  });

  it('rate-limits flooded socket events per user', async () => {
    const client = {
      data: { userId: 'flood-user' },
      join: vi.fn(),
    };

    for (let i = 0; i < 30; i++) {
      const ok = await gateway.handleJoinConversation(client as never, { conversationId: 'conv-1' });
      expect(ok).toEqual({ ok: true });
    }

    const blocked = await gateway.handleJoinConversation(client as never, { conversationId: 'conv-1' });
    expect(blocked).toEqual({ ok: false, error: 'Unauthorized or rate-limited' });
  });
});
