import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  GroupVisibility,
  GroupStatus,
  GroupMemberRole,
  GroupMemberStatus,
  JoinRequestStatus,
  InvitationStatus,
  NotificationType,
} from '../generated/prisma/enums.js';
import {
  CreateGroupDto,
  UpdateGroupDto,
  GroupQueryDto,
  ReviewJoinRequestDto,
  MuteMemberDto,
  SendGroupMessageDto,
  EditGroupMessageDto,
} from './dto/group.dto.js';

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  profile: {
    select: {
      displayName: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
    },
  },
};

@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private async uniqueSlug(base: string): Promise<string> {
    const slug = this.slugify(base) || 'group';
    let counter = 0;
    while (true) {
      const candidate = counter === 0 ? slug : `${slug}-${counter}`;
      const existing = await this.prisma.chatGroup.findUnique({ where: { slug: candidate } });
      if (!existing) return candidate;
      counter++;
    }
  }

  // ─── Permission Helpers ─────────────────────────────────────────────────────

  async getActiveMembership(groupId: string, userId: string) {
    return this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
    });
  }

  async assertActiveMember(groupId: string, userId: string) {
    const member = await this.getActiveMembership(groupId, userId);
    if (!member || member.status === GroupMemberStatus.BANNED || member.status === GroupMemberStatus.LEFT) {
      throw new ForbiddenException('You are not an active member of this group');
    }
    return member;
  }

  async assertOwner(groupId: string, userId: string) {
    const member = await this.assertActiveMember(groupId, userId);
    if (member.role !== GroupMemberRole.OWNER) {
      throw new ForbiddenException('Only the Group Owner can perform this action');
    }
    return member;
  }

  async assertOwnerOrModerator(groupId: string, userId: string) {
    const member = await this.assertActiveMember(groupId, userId);
    if (member.role !== GroupMemberRole.OWNER && member.role !== GroupMemberRole.MODERATOR) {
      throw new ForbiddenException('Only Group Owner or Moderator can perform this action');
    }
    return member;
  }

  // ─── Group CRUD ─────────────────────────────────────────────────────────────

  async createGroup(dto: CreateGroupDto, userId: string) {
    const slug = await this.uniqueSlug(dto.slug || dto.name);

    return this.prisma.$transaction(async (tx) => {
      const group = await tx.chatGroup.create({
        data: {
          name: dto.name.trim(),
          slug,
          description: dto.description,
          imageUrl: dto.imageUrl,
          visibility: dto.visibility ?? GroupVisibility.PUBLIC,
          status: GroupStatus.ACTIVE,
          rules: dto.rules,
          allowModRemoveMember: dto.allowModRemoveMember ?? true,
          ownerId: userId,
          memberCount: 1,
        },
      });

      await tx.groupMember.create({
        data: {
          groupId: group.id,
          userId,
          role: GroupMemberRole.OWNER,
          status: GroupMemberStatus.ACTIVE,
        },
      });

      return group;
    });
  }

  async discoverGroups(query: GroupQueryDto, userId: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = {
      status: GroupStatus.ACTIVE,
      OR: [
        { visibility: GroupVisibility.PUBLIC },
        {
          visibility: GroupVisibility.PRIVATE,
          members: {
            some: {
              userId,
              status: { in: [GroupMemberStatus.ACTIVE, GroupMemberStatus.MUTED] },
            },
          },
        },
      ],
      ...(query.visibility ? { visibility: query.visibility } : {}),
      ...(query.q
        ? {
            name: { contains: query.q.trim(), mode: 'insensitive' as const },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.chatGroup.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ memberCount: 'desc' }, { createdAt: 'desc' }],
        include: {
          owner: { select: USER_PUBLIC_SELECT },
          members: {
            where: { userId },
            select: { role: true, status: true },
          },
        },
      }),
      this.prisma.chatGroup.count({ where }),
    ]);

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getGroupById(groupId: string, userId: string) {
    const group = await this.prisma.chatGroup.findUnique({
      where: { id: groupId },
      include: {
        owner: { select: USER_PUBLIC_SELECT },
        members: {
          where: { userId },
          select: { role: true, status: true, mutedUntil: true },
        },
      },
    });
    if (!group || group.status === GroupStatus.SUSPENDED) {
      throw new NotFoundException('Group not found');
    }

    const myMembership = group.members[0];
    if (
      group.visibility === GroupVisibility.PRIVATE &&
      (!myMembership ||
        myMembership.status === GroupMemberStatus.BANNED ||
        myMembership.status === GroupMemberStatus.LEFT)
    ) {
      throw new ForbiddenException('You do not have access to this private group');
    }

    return group;
  }

  async updateGroup(groupId: string, dto: UpdateGroupDto, userId: string) {
    await this.assertOwner(groupId, userId);

    return this.prisma.chatGroup.update({
      where: { id: groupId },
      data: {
        name: dto.name?.trim(),
        description: dto.description,
        imageUrl: dto.imageUrl,
        visibility: dto.visibility,
        rules: dto.rules,
        allowModRemoveMember: dto.allowModRemoveMember,
      },
    });
  }

  async archiveGroup(groupId: string, userId: string) {
    await this.assertOwner(groupId, userId);

    return this.prisma.chatGroup.update({
      where: { id: groupId },
      data: { status: GroupStatus.ARCHIVED },
    });
  }

  // ─── Ownership Transfer Safeguard ───────────────────────────────────────────

  async transferOwnership(groupId: string, currentOwnerId: string, newOwnerId: string) {
    if (currentOwnerId === newOwnerId) {
      throw new BadRequestException('You already own this group');
    }
    await this.assertOwner(groupId, currentOwnerId);

    const targetMember = await this.assertActiveMember(groupId, newOwnerId);
    if (targetMember.status !== GroupMemberStatus.ACTIVE) {
      throw new BadRequestException('New owner must be an active group member');
    }

    const transferred = await this.prisma.$transaction(async (tx) => {
      await tx.groupMember.update({
        where: { groupId_userId: { groupId, userId: currentOwnerId } },
        data: { role: GroupMemberRole.MEMBER },
      });
      await tx.groupMember.update({
        where: { groupId_userId: { groupId, userId: newOwnerId } },
        data: { role: GroupMemberRole.OWNER },
      });
      const updatedGroup = await tx.chatGroup.update({
        where: { id: groupId },
        data: { ownerId: newOwnerId },
      });
      await tx.groupModerationLog.create({
        data: {
          groupId,
          actorId: currentOwnerId,
          targetUserId: newOwnerId,
          action: 'OWNERSHIP_TRANSFERRED',
        },
      });
      return updatedGroup;
    });

    await this.notifications.create({
      userId: newOwnerId,
      actorId: currentOwnerId,
      type: NotificationType.GROUP_OWNERSHIP_TRANSFERRED,
      title: 'Group Ownership Transferred',
      body: `You are now the owner of "${transferred.name}".`,
      entityType: 'ChatGroup',
      entityId: groupId,
      actionUrl: `/community/groups/${groupId}`,
    });

    return transferred;
  }

  // ─── Membership (Join / Leave / Members) ────────────────────────────────────

  async joinPublicGroup(groupId: string, userId: string) {
    const group = await this.prisma.chatGroup.findUnique({ where: { id: groupId } });
    if (!group || group.status !== GroupStatus.ACTIVE) {
      throw new NotFoundException('Active group not found');
    }
    if (group.visibility !== GroupVisibility.PUBLIC) {
      throw new ForbiddenException('Private groups require an invitation or approved join request');
    }

    const existing = await this.getActiveMembership(groupId, userId);
    if (existing?.status === GroupMemberStatus.BANNED) {
      throw new ForbiddenException('You are banned from this group');
    }
    if (existing && (existing.status === GroupMemberStatus.ACTIVE || existing.status === GroupMemberStatus.MUTED)) {
      return existing;
    }

    return this.prisma.$transaction(async (tx) => {
      const member = await tx.groupMember.upsert({
        where: { groupId_userId: { groupId, userId } },
        create: {
          groupId,
          userId,
          role: GroupMemberRole.MEMBER,
          status: GroupMemberStatus.ACTIVE,
        },
        update: {
          status: GroupMemberStatus.ACTIVE,
          role: GroupMemberRole.MEMBER,
        },
      });

      await tx.chatGroup.update({
        where: { id: groupId },
        data: { memberCount: { increment: 1 } },
      });

      return member;
    });
  }

  async leaveGroup(groupId: string, userId: string) {
    const member = await this.assertActiveMember(groupId, userId);

    if (member.role === GroupMemberRole.OWNER) {
      throw new BadRequestException(
        'Group Owner cannot leave without transferring ownership first or archiving the group',
      );
    }

    await this.prisma.$transaction([
      this.prisma.groupMember.update({
        where: { groupId_userId: { groupId, userId } },
        data: { status: GroupMemberStatus.LEFT, role: GroupMemberRole.MEMBER },
      }),
      this.prisma.chatGroup.update({
        where: { id: groupId },
        data: { memberCount: { decrement: 1 } },
      }),
    ]);

    return { message: 'Left group successfully' };
  }

  async getMembers(groupId: string, userId: string) {
    const group = await this.prisma.chatGroup.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Group not found');

    if (group.visibility === GroupVisibility.PRIVATE) {
      await this.assertActiveMember(groupId, userId);
    }

    return this.prisma.groupMember.findMany({
      where: {
        groupId,
        status: { in: [GroupMemberStatus.ACTIVE, GroupMemberStatus.MUTED] },
      },
      include: { user: { select: USER_PUBLIC_SELECT } },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    });
  }

  // ─── Invitations & Join Requests ────────────────────────────────────────────

  async inviteUser(groupId: string, inviterId: string, inviteeId: string) {
    await this.assertOwnerOrModerator(groupId, inviterId);

    const existingMember = await this.getActiveMembership(groupId, inviteeId);
    if (existingMember?.status === GroupMemberStatus.BANNED) {
      throw new BadRequestException('Cannot invite a banned user');
    }
    if (existingMember?.status === GroupMemberStatus.ACTIVE) {
      throw new BadRequestException('User is already a member');
    }

    const invitation = await this.prisma.groupInvitation.create({
      data: {
        groupId,
        inviterId,
        inviteeId,
        status: InvitationStatus.PENDING,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await this.notifications.create({
      userId: inviteeId,
      type: NotificationType.GROUP_INVITATION,
      title: 'Group Invitation',
      body: 'You have been invited to join a community group.',
      data: { groupId, invitationId: invitation.id },
    });

    return invitation;
  }

  async acceptInvitation(invitationId: string, userId: string) {
    const invitation = await this.prisma.groupInvitation.findUnique({ where: { id: invitationId } });
    if (!invitation || invitation.inviteeId !== userId) {
      throw new NotFoundException('Invitation not found');
    }
    if (invitation.status !== InvitationStatus.PENDING) {
      throw new BadRequestException('Invitation is no longer pending');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.groupInvitation.update({
        where: { id: invitationId },
        data: { status: InvitationStatus.ACCEPTED },
      });

      const member = await tx.groupMember.upsert({
        where: { groupId_userId: { groupId: invitation.groupId, userId } },
        create: {
          groupId: invitation.groupId,
          userId,
          role: GroupMemberRole.MEMBER,
          status: GroupMemberStatus.ACTIVE,
        },
        update: { status: GroupMemberStatus.ACTIVE },
      });

      await tx.chatGroup.update({
        where: { id: invitation.groupId },
        data: { memberCount: { increment: 1 } },
      });

      return member;
    });
  }

  async requestJoinPrivateGroup(groupId: string, userId: string, message?: string) {
    const group = await this.prisma.chatGroup.findUnique({ where: { id: groupId } });
    if (!group || group.status !== GroupStatus.ACTIVE) {
      throw new NotFoundException('Active group not found');
    }

    const existingMember = await this.getActiveMembership(groupId, userId);
    if (existingMember?.status === GroupMemberStatus.BANNED) {
      throw new ForbiddenException('You are banned from this group');
    }
    if (existingMember?.status === GroupMemberStatus.ACTIVE) {
      throw new BadRequestException('You are already a member');
    }

    const pending = await this.prisma.groupJoinRequest.findFirst({
      where: { groupId, userId, status: JoinRequestStatus.PENDING },
    });
    if (pending) return pending;

    const req = await this.prisma.groupJoinRequest.create({
      data: { groupId, userId, message, status: JoinRequestStatus.PENDING },
    });

    await this.notifications.create({
      userId: group.ownerId,
      type: NotificationType.JOIN_REQUEST,
      title: 'New Join Request',
      body: `A user requested to join ${group.name}.`,
      data: { groupId, requestId: req.id },
    });

    return req;
  }

  async listJoinRequests(groupId: string, actorId: string) {
    await this.assertOwnerOrModerator(groupId, actorId);
    return this.prisma.groupJoinRequest.findMany({
      where: { groupId, status: JoinRequestStatus.PENDING },
      include: { user: { select: USER_PUBLIC_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async reviewJoinRequest(
    groupId: string,
    requestId: string,
    actorId: string,
    dto: ReviewJoinRequestDto,
  ) {
    await this.assertOwnerOrModerator(groupId, actorId);

    const joinReq = await this.prisma.groupJoinRequest.findFirst({
      where: { id: requestId, groupId },
    });
    if (!joinReq) throw new NotFoundException('Join request not found');
    if (joinReq.status !== JoinRequestStatus.PENDING) {
      throw new BadRequestException('Join request already reviewed');
    }

    if (dto.status === JoinRequestStatus.APPROVED) {
      await this.prisma.$transaction([
        this.prisma.groupJoinRequest.update({
          where: { id: requestId },
          data: {
            status: JoinRequestStatus.APPROVED,
            reviewedById: actorId,
            reviewedAt: new Date(),
          },
        }),
        this.prisma.groupMember.upsert({
          where: { groupId_userId: { groupId, userId: joinReq.userId } },
          create: {
            groupId,
            userId: joinReq.userId,
            role: GroupMemberRole.MEMBER,
            status: GroupMemberStatus.ACTIVE,
          },
          update: { status: GroupMemberStatus.ACTIVE },
        }),
        this.prisma.chatGroup.update({
          where: { id: groupId },
          data: { memberCount: { increment: 1 } },
        }),
      ]);

      await this.notifications.create({
        userId: joinReq.userId,
        type: NotificationType.JOIN_REQUEST_APPROVED,
        title: 'Join Request Approved',
        body: 'Your request to join the group has been approved.',
        data: { groupId },
      });
    } else {
      await this.prisma.groupJoinRequest.update({
        where: { id: requestId },
        data: {
          status: JoinRequestStatus.REJECTED,
          reviewedById: actorId,
          reviewedAt: new Date(),
        },
      });

      await this.notifications.create({
        userId: joinReq.userId,
        type: NotificationType.JOIN_REQUEST_REJECTED,
        title: 'Join Request Rejected',
        body: 'Your request to join the group was declined.',
        data: { groupId },
      });
    }

    return { requestId, status: dto.status };
  }

  // ─── Moderators, Mute, Remove, Ban ──────────────────────────────────────────

  async assignModerator(groupId: string, ownerId: string, targetUserId: string) {
    await this.assertOwner(groupId, ownerId);
    const target = await this.assertActiveMember(groupId, targetUserId);
    if (target.role === GroupMemberRole.OWNER) {
      throw new BadRequestException('Owner already has full permissions');
    }

    const updated = await this.prisma.groupMember.update({
      where: { groupId_userId: { groupId, userId: targetUserId } },
      data: { role: GroupMemberRole.MODERATOR },
    });

    await this.prisma.groupModerationLog.create({
      data: {
        groupId,
        actorId: ownerId,
        targetUserId,
        action: 'MODERATOR_ASSIGNED',
      },
    });

    await this.notifications.create({
      userId: targetUserId,
      type: NotificationType.MODERATOR_ASSIGNED,
      title: 'Moderator Role Assigned',
      body: 'You have been assigned as a Moderator in a group.',
      data: { groupId },
    });

    return updated;
  }

  async removeModerator(groupId: string, ownerId: string, targetUserId: string) {
    await this.assertOwner(groupId, ownerId);
    const updated = await this.prisma.groupMember.update({
      where: { groupId_userId: { groupId, userId: targetUserId } },
      data: { role: GroupMemberRole.MEMBER },
    });

    await this.prisma.groupModerationLog.create({
      data: {
        groupId,
        actorId: ownerId,
        targetUserId,
        action: 'MODERATOR_REMOVED',
      },
    });

    await this.notifications.create({
      userId: targetUserId,
      actorId: ownerId,
      type: NotificationType.MODERATOR_REMOVED,
      title: 'Moderator Role Removed',
      body: 'Your moderator role in a community group has been removed.',
      entityType: 'ChatGroup',
      entityId: groupId,
      actionUrl: `/community/groups/${groupId}`,
    });

    return updated;
  }

  async muteMember(groupId: string, actorId: string, dto: MuteMemberDto) {
    await this.assertOwnerOrModerator(groupId, actorId);
    const target = await this.assertActiveMember(groupId, dto.userId);
    if (target.role === GroupMemberRole.OWNER) {
      throw new ForbiddenException('Cannot mute the Group Owner');
    }

    const mutedUntil = new Date(Date.now() + dto.durationMinutes * 60 * 1000);
    const updated = await this.prisma.groupMember.update({
      where: { groupId_userId: { groupId, userId: dto.userId } },
      data: { status: GroupMemberStatus.MUTED, mutedUntil },
    });

    await this.prisma.groupModerationLog.create({
      data: {
        groupId,
        actorId,
        targetUserId: dto.userId,
        action: 'MEMBER_MUTED',
        reason: dto.reason,
        metadata: { durationMinutes: dto.durationMinutes, mutedUntil: mutedUntil.toISOString() },
      },
    });

    await this.notifications.create({
      userId: dto.userId,
      actorId,
      type: NotificationType.MODERATION_ACTION,
      title: 'Muted in Group',
      body: `You have been muted for ${dto.durationMinutes} minutes.${dto.reason ? ` Reason: ${dto.reason}` : ''}`,
      entityType: 'ChatGroup',
      entityId: groupId,
      actionUrl: `/community/groups/${groupId}`,
    });

    return updated;
  }

  async removeMember(groupId: string, actorId: string, targetUserId: string) {
    const actor = await this.assertOwnerOrModerator(groupId, actorId);
    const group = await this.prisma.chatGroup.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Group not found');

    if (actor.role === GroupMemberRole.MODERATOR && !group.allowModRemoveMember) {
      throw new ForbiddenException('Group settings do not allow moderators to remove members');
    }

    const target = await this.assertActiveMember(groupId, targetUserId);
    if (target.role === GroupMemberRole.OWNER) {
      throw new ForbiddenException('Cannot remove the Group Owner');
    }
    if (actor.role === GroupMemberRole.MODERATOR && target.role === GroupMemberRole.MODERATOR) {
      throw new ForbiddenException('Moderators cannot remove other moderators');
    }

    await this.prisma.$transaction([
      this.prisma.groupMember.update({
        where: { groupId_userId: { groupId, userId: targetUserId } },
        data: { status: GroupMemberStatus.LEFT, role: GroupMemberRole.MEMBER },
      }),
      this.prisma.chatGroup.update({
        where: { id: groupId },
        data: { memberCount: { decrement: 1 } },
      }),
      this.prisma.groupModerationLog.create({
        data: {
          groupId,
          actorId,
          targetUserId,
          action: 'MEMBER_REMOVED',
        },
      }),
    ]);

    await this.notifications.create({
      userId: targetUserId,
      type: NotificationType.MEMBER_REMOVED,
      title: 'Removed from Group',
      body: `You were removed from ${group.name}.`,
      data: { groupId },
    });

    return { message: 'Member removed' };
  }

  async banMember(groupId: string, ownerId: string, targetUserId: string, reason?: string) {
    await this.assertOwner(groupId, ownerId);
    const target = await this.getActiveMembership(groupId, targetUserId);
    if (target?.role === GroupMemberRole.OWNER) {
      throw new ForbiddenException('Cannot ban the Group Owner');
    }

    const wasCounted =
      target && (target.status === GroupMemberStatus.ACTIVE || target.status === GroupMemberStatus.MUTED);

    await this.prisma.$transaction([
      this.prisma.groupMember.upsert({
        where: { groupId_userId: { groupId, userId: targetUserId } },
        create: {
          groupId,
          userId: targetUserId,
          role: GroupMemberRole.MEMBER,
          status: GroupMemberStatus.BANNED,
          banReason: reason,
        },
        update: {
          status: GroupMemberStatus.BANNED,
          role: GroupMemberRole.MEMBER,
          banReason: reason,
        },
      }),
      ...(wasCounted
        ? [
            this.prisma.chatGroup.update({
              where: { id: groupId },
              data: { memberCount: { decrement: 1 } },
            }),
          ]
        : []),
      this.prisma.groupModerationLog.create({
        data: {
          groupId,
          actorId: ownerId,
          targetUserId,
          action: 'MEMBER_BANNED',
          reason,
        },
      }),
    ]);

    await this.notifications.create({
      userId: targetUserId,
      type: NotificationType.MEMBER_BANNED,
      title: 'Banned from Group',
      body: 'You have been banned from a community group.',
      data: { groupId, reason },
    });

    return { message: 'Member banned' };
  }

  async unbanMember(groupId: string, ownerId: string, targetUserId: string) {
    await this.assertOwner(groupId, ownerId);

    await this.prisma.$transaction([
      this.prisma.groupMember.update({
        where: { groupId_userId: { groupId, userId: targetUserId } },
        data: { status: GroupMemberStatus.LEFT, banReason: null },
      }),
      this.prisma.groupModerationLog.create({
        data: {
          groupId,
          actorId: ownerId,
          targetUserId,
          action: 'MEMBER_UNBANNED',
        },
      }),
    ]);

    return { message: 'Member unbanned' };
  }

  async getModerationLogs(groupId: string, actorId: string) {
    await this.assertOwnerOrModerator(groupId, actorId);
    return this.prisma.groupModerationLog.findMany({
      where: { groupId },
      include: {
        actor: { select: USER_PUBLIC_SELECT },
        targetUser: { select: USER_PUBLIC_SELECT },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  // ─── Group Messages ─────────────────────────────────────────────────────────

  async getGroupMessages(groupId: string, userId: string, page = 1, limit = 30) {
    await this.assertActiveMember(groupId, userId);

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.groupMessage.findMany({
        where: { groupId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          sender: { select: USER_PUBLIC_SELECT },
          replyTo: {
            select: { id: true, content: true, senderId: true, isDeleted: true },
          },
          attachments: true,
        },
      }),
      this.prisma.groupMessage.count({ where: { groupId } }),
    ]);

    return {
      items: items.reverse(),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async sendGroupMessage(groupId: string, userId: string, dto: SendGroupMessageDto) {
    const member = await this.assertActiveMember(groupId, userId);

    if (member.status === GroupMemberStatus.MUTED) {
      if (!member.mutedUntil || member.mutedUntil > new Date()) {
        throw new ForbiddenException('You are currently muted in this group');
      }
      // Mute expired -> restore ACTIVE
      await this.prisma.groupMember.update({
        where: { groupId_userId: { groupId, userId } },
        data: { status: GroupMemberStatus.ACTIVE, mutedUntil: null },
      });
    }

    if (dto.replyToId) {
      const parent = await this.prisma.groupMessage.findFirst({
        where: { id: dto.replyToId, groupId },
      });
      if (!parent) {
        throw new BadRequestException('Reply target message not found in this group');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.groupMessage.create({
        data: {
          groupId,
          senderId: userId,
          replyToId: dto.replyToId,
          content: dto.content.trim(),
        },
      });

      if (dto.attachmentIds && dto.attachmentIds.length > 0) {
        await tx.messageAttachment.updateMany({
          where: {
            id: { in: dto.attachmentIds },
            uploaderId: userId,
            messageId: null,
            groupMessageId: null,
          },
          data: { groupMessageId: created.id },
        });
      }

      return tx.groupMessage.findUnique({
        where: { id: created.id },
        include: {
          sender: { select: USER_PUBLIC_SELECT },
          replyTo: {
            select: { id: true, content: true, senderId: true, isDeleted: true },
          },
          attachments: true,
        },
      });
    });
  }

  async editGroupMessage(messageId: string, userId: string, dto: EditGroupMessageDto) {
    const msg = await this.prisma.groupMessage.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException('Group message not found');
    if (msg.senderId !== userId) {
      throw new ForbiddenException('You can only edit your own messages');
    }
    if (msg.isDeleted) {
      throw new BadRequestException('Cannot edit a deleted message');
    }

    return this.prisma.groupMessage.update({
      where: { id: messageId },
      data: {
        content: dto.content.trim(),
        isEdited: true,
        editedAt: new Date(),
      },
      include: {
        sender: { select: USER_PUBLIC_SELECT },
        attachments: true,
      },
    });
  }

  async deleteGroupMessage(messageId: string, actorId: string) {
    const msg = await this.prisma.groupMessage.findUnique({ where: { id: messageId } });
    if (!msg) throw new NotFoundException('Group message not found');

    const member = await this.assertActiveMember(msg.groupId, actorId);
    const isOwnerOrMod =
      member.role === GroupMemberRole.OWNER || member.role === GroupMemberRole.MODERATOR;

    if (msg.senderId !== actorId && !isOwnerOrMod) {
      throw new ForbiddenException('You are not authorized to delete this message');
    }

    const updated = await this.prisma.groupMessage.update({
      where: { id: messageId },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
        deletedById: actorId,
        content: '[Message removed]',
      },
    });

    if (msg.senderId !== actorId) {
      await this.prisma.groupModerationLog.create({
        data: {
          groupId: msg.groupId,
          actorId,
          targetUserId: msg.senderId,
          targetMessageId: msg.id,
          action: 'MESSAGE_REMOVED',
        },
      });

      await this.notifications.create({
        userId: msg.senderId,
        actorId,
        type: NotificationType.CONTENT_REMOVED,
        title: 'Group Message Removed',
        body: 'One of your group messages was removed by a moderator.',
        entityType: 'GroupMessage',
        entityId: msg.id,
        actionUrl: `/community/groups/${msg.groupId}`,
      });
    }

    return updated;
  }
}
