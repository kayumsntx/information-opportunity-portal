import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { GroupsService } from './groups.service.js';
import {
  GroupMemberRole,
  GroupMemberStatus,
  GroupStatus,
  GroupVisibility,
  JoinRequestStatus,
} from '../generated/prisma/enums.js';

function makePrisma() {
  return {
    chatGroup: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'grp-1',
        name: 'Tech Jobs',
        slug: 'tech-jobs',
        visibility: GroupVisibility.PUBLIC,
        status: GroupStatus.ACTIVE,
        allowModRemoveMember: true,
        ownerId: 'owner-1',
        memberCount: 2,
        members: [],
      }),
      create: vi.fn().mockResolvedValue({ id: 'grp-1', name: 'Tech Jobs' }),
      update: vi.fn().mockResolvedValue({ id: 'grp-1' }),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    groupMember: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'gm-1',
        groupId: 'grp-1',
        userId: 'owner-1',
        role: GroupMemberRole.OWNER,
        status: GroupMemberStatus.ACTIVE,
      }),
      create: vi.fn().mockResolvedValue({ id: 'gm-new' }),
      upsert: vi.fn().mockResolvedValue({ id: 'gm-up', status: GroupMemberStatus.ACTIVE }),
      update: vi.fn().mockResolvedValue({ id: 'gm-1' }),
    },
    groupJoinRequest: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'jr-1',
        groupId: 'grp-1',
        userId: 'user-3',
        status: JoinRequestStatus.PENDING,
      }),
      create: vi.fn().mockResolvedValue({ id: 'jr-1', status: JoinRequestStatus.PENDING }),
      update: vi.fn().mockResolvedValue({}),
    },
    groupMessage: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'gmsg-1',
        groupId: 'grp-1',
        senderId: 'user-2',
        isDeleted: false,
      }),
      update: vi.fn().mockResolvedValue({ id: 'gmsg-1', isDeleted: true }),
    },
    groupModerationLog: {
      create: vi.fn().mockResolvedValue({ id: 'log-1' }),
    },
    $transaction: vi.fn().mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return arg({
          chatGroup: { create: vi.fn().mockResolvedValue({ id: 'grp-1' }), update: vi.fn().mockResolvedValue({ id: 'grp-1' }) },
          groupMember: { create: vi.fn().mockResolvedValue({}), upsert: vi.fn().mockResolvedValue({ id: 'gm-1' }), update: vi.fn().mockResolvedValue({}) },
          groupModerationLog: { create: vi.fn().mockResolvedValue({}) },
        });
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
  };
}

describe('GroupsService', () => {
  let service: GroupsService;
  let prisma: ReturnType<typeof makePrisma>;

  beforeEach(() => {
    prisma = makePrisma();
    const mockNotifications = { create: vi.fn().mockResolvedValue({}) };
    service = new GroupsService(prisma as never, mockNotifications as never);
  });

  it('allows registered users to join a public group', async () => {
    prisma.groupMember.findUnique.mockResolvedValueOnce(null);
    const member = await service.joinPublicGroup('grp-1', 'user-2');
    expect(member).toBeDefined();
  });

  it('restricts private group access for non-members', async () => {
    prisma.chatGroup.findUnique.mockResolvedValueOnce({
      id: 'grp-priv',
      visibility: GroupVisibility.PRIVATE,
      status: GroupStatus.ACTIVE,
      members: [],
    });
    await expect(service.getGroupById('grp-priv', 'outsider')).rejects.toThrow(ForbiddenException);
  });

  it('prevents Group Owner from leaving without transferring ownership first', async () => {
    await expect(service.leaveGroup('grp-1', 'owner-1')).rejects.toThrow(BadRequestException);
  });

  it('allows Owner to transfer ownership safely', async () => {
    prisma.groupMember.findUnique
      .mockResolvedValueOnce({ userId: 'owner-1', role: GroupMemberRole.OWNER, status: GroupMemberStatus.ACTIVE })
      .mockResolvedValueOnce({ userId: 'user-2', role: GroupMemberRole.MEMBER, status: GroupMemberStatus.ACTIVE });

    const res = await service.transferOwnership('grp-1', 'owner-1', 'user-2');
    expect(res).toBeDefined();
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('prevents Moderators from banning members or deleting/archiving group', async () => {
    prisma.groupMember.findUnique.mockResolvedValue({
      userId: 'mod-1',
      role: GroupMemberRole.MODERATOR,
      status: GroupMemberStatus.ACTIVE,
    });

    await expect(service.banMember('grp-1', 'mod-1', 'user-2')).rejects.toThrow(ForbiddenException);
    await expect(service.archiveGroup('grp-1', 'mod-1')).rejects.toThrow(ForbiddenException);
    await expect(service.assignModerator('grp-1', 'mod-1', 'user-2')).rejects.toThrow(ForbiddenException);
  });

  it('allows Moderator to remove inappropriate group message and logs moderation action', async () => {
    prisma.groupMember.findUnique.mockResolvedValueOnce({
      userId: 'mod-1',
      role: GroupMemberRole.MODERATOR,
      status: GroupMemberStatus.ACTIVE,
    });

    const deleted = await service.deleteGroupMessage('gmsg-1', 'mod-1');
    expect(deleted.isDeleted).toBe(true);
    expect(prisma.groupModerationLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'MESSAGE_REMOVED', actorId: 'mod-1' }),
      }),
    );
  });

  it('allows Owner/Moderator to approve join requests', async () => {
    const res = await service.reviewJoinRequest('grp-1', 'jr-1', 'owner-1', {
      status: JoinRequestStatus.APPROVED,
    });
    expect(res.status).toBe(JoinRequestStatus.APPROVED);
  });
});
