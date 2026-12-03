import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { GroupsService } from './groups.service.js';
import {
  GroupMemberRole,
  GroupMemberStatus,
  GroupStatus,
  GroupVisibility,
  JoinRequestStatus,
} from '../database/enums.js';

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

describe('GroupsService', () => {
  let service: GroupsService;
  let chatGroupModel: any;
  let groupMemberModel: any;
  let groupInvitationModel: any;
  let groupJoinRequestModel: any;
  let groupMessageModel: any;
  let moderationLogModel: any;
  let attachmentModel: any;
  let connection: any;

  beforeEach(() => {
    chatGroupModel = {
      findOne: vi.fn(() => chainable(null)),
      findById: vi.fn(() =>
        chainable({
          _id: 'grp-1',
          name: 'Tech Jobs',
          slug: 'tech-jobs',
          visibility: GroupVisibility.PUBLIC,
          status: GroupStatus.ACTIVE,
          allowModRemoveMember: true,
          ownerId: 'owner-1',
          memberCount: 2,
        }),
      ),
      find: vi.fn(() => chainable([])),
      create: vi.fn().mockResolvedValue([
        { _id: 'grp-1', name: 'Tech Jobs', toJSON: () => ({ id: 'grp-1', name: 'Tech Jobs' }) },
      ]),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
      findByIdAndUpdate: vi.fn(() => chainable({ _id: 'grp-1', name: 'Tech Jobs' })),
      countDocuments: vi.fn().mockResolvedValue(0),
    };

    groupMemberModel = {
      findOne: vi.fn(() =>
        chainable({
          _id: 'gm-1',
          groupId: 'grp-1',
          userId: 'owner-1',
          role: GroupMemberRole.OWNER,
          status: GroupMemberStatus.ACTIVE,
        }),
      ),
      find: vi.fn(() => chainable([])),
      create: vi.fn().mockResolvedValue([{ _id: 'gm-new' }]),
      findOneAndUpdate: vi.fn(() =>
        chainable({ _id: 'gm-up', status: GroupMemberStatus.ACTIVE }),
      ),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };

    groupInvitationModel = {
      create: vi.fn().mockResolvedValue({ _id: 'inv-1', toJSON: () => ({ id: 'inv-1' }) }),
      findById: vi.fn(),
      updateOne: vi.fn(),
    };

    groupJoinRequestModel = {
      findOne: vi.fn(() =>
        chainable({
          _id: 'jr-1',
          groupId: 'grp-1',
          requesterId: 'user-3',
          status: JoinRequestStatus.PENDING,
        }),
      ),
      create: vi.fn().mockResolvedValue({ toJSON: () => ({ id: 'jr-1', status: JoinRequestStatus.PENDING }) }),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
      find: vi.fn(() => chainable([])),
    };

    groupMessageModel = {
      findById: vi.fn(() =>
        chainable({
          _id: 'gmsg-1',
          groupId: 'grp-1',
          senderId: 'user-2',
          isDeleted: false,
        }),
      ),
      findByIdAndUpdate: vi.fn(() =>
        chainable({ _id: 'gmsg-1', groupId: 'grp-1', isDeleted: true }),
      ),
      find: vi.fn(() => chainable([])),
      countDocuments: vi.fn().mockResolvedValue(0),
    };

    moderationLogModel = {
      create: vi.fn().mockResolvedValue({ _id: 'log-1' }),
      find: vi.fn(() => chainable([])),
    };

    attachmentModel = {
      find: vi.fn(() => chainable([])),
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 0 }),
    };

    const mockSession = {
      withTransaction: vi.fn(async (cb: () => Promise<void>) => cb()),
      endSession: vi.fn(),
    };
    connection = {
      startSession: vi.fn().mockResolvedValue(mockSession),
    };

    const mockNotifications = { create: vi.fn().mockResolvedValue({}) };
    service = new GroupsService(
      chatGroupModel,
      groupMemberModel,
      groupInvitationModel,
      groupJoinRequestModel,
      groupMessageModel,
      moderationLogModel,
      attachmentModel,
      connection,
      mockNotifications as never,
    );
  });

  it('allows registered users to join a public group', async () => {
    groupMemberModel.findOne.mockReturnValueOnce(chainable(null));
    const member = await service.joinPublicGroup('grp-1', 'user-2');
    expect(member).toBeDefined();
  });

  it('restricts private group access for non-members', async () => {
    chatGroupModel.findById.mockReturnValueOnce(
      chainable({
        _id: 'grp-priv',
        visibility: GroupVisibility.PRIVATE,
        status: GroupStatus.ACTIVE,
      }),
    );
    groupMemberModel.findOne.mockReturnValueOnce(chainable(null));

    await expect(service.getGroupById('grp-priv', 'outsider')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('prevents Group Owner from leaving without transferring ownership first', async () => {
    await expect(service.leaveGroup('grp-1', 'owner-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('allows Owner to transfer ownership safely', async () => {
    groupMemberModel.findOne
      .mockReturnValueOnce(
        chainable({
          userId: 'owner-1',
          role: GroupMemberRole.OWNER,
          status: GroupMemberStatus.ACTIVE,
        }),
      )
      .mockReturnValueOnce(
        chainable({
          userId: 'user-2',
          role: GroupMemberRole.MEMBER,
          status: GroupMemberStatus.ACTIVE,
        }),
      );

    const res = await service.transferOwnership('grp-1', 'owner-1', 'user-2');
    expect(res).toBeDefined();
    expect(connection.startSession).toHaveBeenCalled();
  });

  it('prevents Moderators from banning members or deleting/archiving group', async () => {
    groupMemberModel.findOne.mockReturnValue(
      chainable({
        userId: 'mod-1',
        role: GroupMemberRole.MODERATOR,
        status: GroupMemberStatus.ACTIVE,
      }),
    );

    await expect(service.banMember('grp-1', 'mod-1', 'user-2')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.archiveGroup('grp-1', 'mod-1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.assignModerator('grp-1', 'mod-1', 'user-2'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows Moderator to remove inappropriate group message and logs moderation action', async () => {
    groupMemberModel.findOne.mockReturnValueOnce(
      chainable({
        userId: 'mod-1',
        role: GroupMemberRole.MODERATOR,
        status: GroupMemberStatus.ACTIVE,
      }),
    );

    const deleted = await service.deleteGroupMessage('gmsg-1', 'mod-1');
    expect(deleted.isDeleted).toBe(true);
    expect(moderationLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'MESSAGE_REMOVED',
        actorId: 'mod-1',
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
