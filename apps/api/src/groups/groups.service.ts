import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, type Model } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  GroupMemberRole,
  GroupMemberStatus,
  GroupStatus,
  GroupVisibility,
  InvitationStatus,
  JoinRequestStatus,
  NotificationType,
} from '../database/enums.js';
import {
  ChatGroup,
  ChatGroupDocument,
  GroupInvitation,
  GroupInvitationDocument,
  GroupJoinRequest,
  GroupJoinRequestDocument,
  GroupMember,
  GroupMemberDocument,
  GroupMessage,
  GroupMessageDocument,
  GroupModerationLog,
  GroupModerationLogDocument,
  MessageAttachment,
  MessageAttachmentDocument,
} from '../database/schemas/community.schema.js';
import {
  EditGroupMessageDto,
  GroupQueryDto,
  MuteMemberDto,
  ReviewJoinRequestDto,
  SendGroupMessageDto,
  CreateGroupDto,
  UpdateGroupDto,
} from './dto/group.dto.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class GroupsService {
  constructor(
    @InjectModel(ChatGroup.name)
    private readonly chatGroupModel: Model<ChatGroupDocument>,
    @InjectModel(GroupMember.name)
    private readonly groupMemberModel: Model<GroupMemberDocument>,
    @InjectModel(GroupInvitation.name)
    private readonly groupInvitationModel: Model<GroupInvitationDocument>,
    @InjectModel(GroupJoinRequest.name)
    private readonly groupJoinRequestModel: Model<GroupJoinRequestDocument>,
    @InjectModel(GroupMessage.name)
    private readonly groupMessageModel: Model<GroupMessageDocument>,
    @InjectModel(GroupModerationLog.name)
    private readonly moderationLogModel: Model<GroupModerationLogDocument>,
    @InjectModel(MessageAttachment.name)
    private readonly attachmentModel: Model<MessageAttachmentDocument>,
    @InjectConnection() private readonly connection: Connection,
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
      const existing = await this.chatGroupModel
        .findOne({ slug: candidate })
        .select('_id')
        .lean();
      if (!existing) return candidate;
      counter++;
    }
  }

  private formatPublicUser(u: any) {
    if (!u || !u._id) return null;
    return {
      id: u._id.toString(),
      email: u.email,
      profile: u.profile
        ? {
            displayName: u.profile.displayName ?? null,
            firstName: u.profile.firstName ?? null,
            lastName: u.profile.lastName ?? null,
            avatarUrl: u.profile.avatarUrl ?? null,
          }
        : null,
    };
  }

  private async formatGroupMessage(msg: any) {
    if (!msg) return null;
    const attachments = await this.attachmentModel
      .find({ groupMessageId: msg._id })
      .lean();
    return {
      ...msg,
      id: msg._id.toString(),
      groupId: msg.groupId.toString(),
      senderId: msg.senderId?._id ? msg.senderId._id.toString() : String(msg.senderId),
      sender: this.formatPublicUser(msg.senderId),
      replyTo:
        msg.replyToId && msg.replyToId._id
          ? {
              id: msg.replyToId._id.toString(),
              content: msg.replyToId.content,
              senderId: msg.replyToId.senderId?.toString(),
              isDeleted: Boolean(msg.replyToId.isDeleted),
            }
          : null,
      attachments: attachments.map((a) => ({ ...a, id: a._id.toString() })),
    };
  }

  async getActiveMembership(groupId: string, userId: string) {
    return this.groupMemberModel.findOne({ groupId, userId }).lean();
  }

  async assertActiveMember(groupId: string, userId: string) {
    const member = await this.getActiveMembership(groupId, userId);
    if (
      !member ||
      member.status === GroupMemberStatus.BANNED ||
      member.status === GroupMemberStatus.LEFT
    ) {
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
    if (
      member.role !== GroupMemberRole.OWNER &&
      member.role !== GroupMemberRole.MODERATOR
    ) {
      throw new ForbiddenException(
        'Only Group Owner or Moderator can perform this action',
      );
    }
    return member;
  }

  async createGroup(dto: CreateGroupDto, userId: string) {
    const slug = await this.uniqueSlug(dto.slug || dto.name);
    const session = await this.connection.startSession();
    let createdGroup: any;

    try {
      await session.withTransaction(async () => {
        const [group] = await this.chatGroupModel.create(
          [
            {
              name: dto.name.trim(),
              slug,
              description: dto.description ?? null,
              imageUrl: dto.imageUrl ?? null,
              avatarUrl: dto.imageUrl ?? null,
              visibility: dto.visibility ?? GroupVisibility.PUBLIC,
              status: GroupStatus.ACTIVE,
              rules: dto.rules ?? null,
              allowModRemoveMember: dto.allowModRemoveMember ?? true,
              ownerId: userId,
              memberCount: 1,
            },
          ],
          { session },
        );

        await this.groupMemberModel.create(
          [
            {
              groupId: group._id,
              userId,
              role: GroupMemberRole.OWNER,
              status: GroupMemberStatus.ACTIVE,
            },
          ],
          { session },
        );

        createdGroup = group.toJSON();
      });
    } finally {
      await session.endSession();
    }

    return createdGroup;
  }

  async discoverGroups(query: GroupQueryDto, userId: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const myMemberships = await this.groupMemberModel
      .find({
        userId,
        status: { $in: [GroupMemberStatus.ACTIVE, GroupMemberStatus.MUTED] },
      })
      .select('groupId role status')
      .lean();

    const myGroupMap = new Map(
      myMemberships.map((m) => [m.groupId.toString(), m]),
    );
    const myGroupIds = myMemberships.map((m) => m.groupId);

    const filter: Record<string, unknown> = {
      status: GroupStatus.ACTIVE,
      $or: [
        { visibility: GroupVisibility.PUBLIC },
        { visibility: GroupVisibility.PRIVATE, _id: { $in: myGroupIds } },
      ],
    };
    if (query.visibility) filter.visibility = query.visibility;
    if (query.q) filter.name = new RegExp(escapeRegex(query.q.trim()), 'i');

    const [rows, total] = await Promise.all([
      this.chatGroupModel
        .find(filter)
        .populate('ownerId', 'email profile')
        .sort({ memberCount: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.chatGroupModel.countDocuments(filter),
    ]);

    const items = rows.map((g: any) => {
      const gid = g._id.toString();
      const m = myGroupMap.get(gid);
      return {
        ...g,
        id: gid,
        owner: this.formatPublicUser(g.ownerId),
        members: m ? [{ role: m.role, status: m.status }] : [],
      };
    });

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getGroupById(groupId: string, userId: string) {
    const group = await this.chatGroupModel
      .findById(groupId)
      .populate('ownerId', 'email profile')
      .lean();
    if (!group || group.status === GroupStatus.SUSPENDED) {
      throw new NotFoundException('Group not found');
    }

    const myMembership = await this.groupMemberModel
      .findOne({ groupId, userId })
      .select('role status mutedUntil')
      .lean();

    if (
      group.visibility === GroupVisibility.PRIVATE &&
      (!myMembership ||
        myMembership.status === GroupMemberStatus.BANNED ||
        myMembership.status === GroupMemberStatus.LEFT)
    ) {
      throw new ForbiddenException('You do not have access to this private group');
    }

    return {
      ...group,
      id: group._id.toString(),
      owner: this.formatPublicUser(group.ownerId),
      members: myMembership
        ? [
            {
              role: myMembership.role,
              status: myMembership.status,
              mutedUntil: myMembership.mutedUntil ?? null,
            },
          ]
        : [],
    };
  }

  async updateGroup(groupId: string, dto: UpdateGroupDto, userId: string) {
    await this.assertOwner(groupId, userId);
    const updated = await this.chatGroupModel
      .findByIdAndUpdate(
        groupId,
        {
          $set: {
            ...(dto.name !== undefined && { name: dto.name.trim() }),
            ...(dto.description !== undefined && { description: dto.description }),
            ...(dto.imageUrl !== undefined && {
              imageUrl: dto.imageUrl,
              avatarUrl: dto.imageUrl,
            }),
            ...(dto.visibility !== undefined && { visibility: dto.visibility }),
            ...(dto.rules !== undefined && { rules: dto.rules }),
            ...(dto.allowModRemoveMember !== undefined && {
              allowModRemoveMember: dto.allowModRemoveMember,
            }),
          },
        },
        { new: true },
      )
      .lean();
    return { ...updated, id: updated!._id.toString() };
  }

  async archiveGroup(groupId: string, userId: string) {
    await this.assertOwner(groupId, userId);
    const updated = await this.chatGroupModel
      .findByIdAndUpdate(
        groupId,
        { $set: { status: GroupStatus.ARCHIVED } },
        { new: true },
      )
      .lean();
    return { ...updated, id: updated!._id.toString() };
  }

  async transferOwnership(
    groupId: string,
    currentOwnerId: string,
    newOwnerId: string,
  ) {
    if (currentOwnerId === newOwnerId) {
      throw new BadRequestException('You already own this group');
    }
    await this.assertOwner(groupId, currentOwnerId);

    const targetMember = await this.assertActiveMember(groupId, newOwnerId);
    if (targetMember.status !== GroupMemberStatus.ACTIVE) {
      throw new BadRequestException('New owner must be an active group member');
    }

    const session = await this.connection.startSession();
    let updatedGroup: any;

    try {
      await session.withTransaction(async () => {
        await this.groupMemberModel.updateOne(
          { groupId, userId: currentOwnerId },
          { $set: { role: GroupMemberRole.MEMBER } },
          { session },
        );
        await this.groupMemberModel.updateOne(
          { groupId, userId: newOwnerId },
          { $set: { role: GroupMemberRole.OWNER } },
          { session },
        );
        updatedGroup = await this.chatGroupModel
          .findByIdAndUpdate(
            groupId,
            { $set: { ownerId: newOwnerId } },
            { new: true, session },
          )
          .lean();
        await this.moderationLogModel.create(
          [
            {
              groupId,
              actorId: currentOwnerId,
              targetUserId: newOwnerId,
              action: 'OWNERSHIP_TRANSFERRED',
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId: newOwnerId,
      actorId: currentOwnerId,
      type: NotificationType.GROUP_OWNERSHIP_TRANSFERRED,
      title: 'Group Ownership Transferred',
      body: `You are now the owner of "${updatedGroup.name}".`,
      entityType: 'ChatGroup',
      entityId: groupId,
      actionUrl: `/community/groups/${groupId}`,
    });

    return { ...updatedGroup, id: updatedGroup._id.toString() };
  }

  async joinPublicGroup(groupId: string, userId: string) {
    const group = await this.chatGroupModel.findById(groupId).lean();
    if (!group || group.status !== GroupStatus.ACTIVE) {
      throw new NotFoundException('Active group not found');
    }
    if (group.visibility !== GroupVisibility.PUBLIC) {
      throw new ForbiddenException(
        'Private groups require an invitation or approved join request',
      );
    }

    const existing = await this.getActiveMembership(groupId, userId);
    if (existing?.status === GroupMemberStatus.BANNED) {
      throw new ForbiddenException('You are banned from this group');
    }
    if (
      existing &&
      (existing.status === GroupMemberStatus.ACTIVE ||
        existing.status === GroupMemberStatus.MUTED)
    ) {
      return { ...existing, id: existing._id.toString() };
    }

    const session = await this.connection.startSession();
    let memberDoc: any;

    try {
      await session.withTransaction(async () => {
        memberDoc = await this.groupMemberModel
          .findOneAndUpdate(
            { groupId, userId },
            {
              $set: {
                status: GroupMemberStatus.ACTIVE,
                role: GroupMemberRole.MEMBER,
                joinedAt: new Date(),
              },
              $setOnInsert: { groupId, userId },
            },
            { upsert: true, new: true, session },
          )
          .lean();

        await this.chatGroupModel.updateOne(
          { _id: groupId },
          { $inc: { memberCount: 1 } },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    return { ...memberDoc, id: memberDoc._id.toString() };
  }

  async leaveGroup(groupId: string, userId: string) {
    const member = await this.assertActiveMember(groupId, userId);
    if (member.role === GroupMemberRole.OWNER) {
      throw new BadRequestException(
        'Group Owner cannot leave without transferring ownership first or archiving the group',
      );
    }

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.groupMemberModel.updateOne(
          { groupId, userId },
          {
            $set: {
              status: GroupMemberStatus.LEFT,
              role: GroupMemberRole.MEMBER,
            },
          },
          { session },
        );
        await this.chatGroupModel.updateOne(
          { _id: groupId },
          { $inc: { memberCount: -1 } },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    return { message: 'Left group successfully' };
  }

  async getMembers(groupId: string, userId: string) {
    const group = await this.chatGroupModel.findById(groupId).lean();
    if (!group) throw new NotFoundException('Group not found');

    if (group.visibility === GroupVisibility.PRIVATE) {
      await this.assertActiveMember(groupId, userId);
    }

    const members = await this.groupMemberModel
      .find({
        groupId,
        status: { $in: [GroupMemberStatus.ACTIVE, GroupMemberStatus.MUTED] },
      })
      .populate('userId', 'email profile')
      .sort({ role: 1, joinedAt: 1 })
      .lean();

    return members.map((m: any) => ({
      ...m,
      id: m._id.toString(),
      userId: m.userId?._id ? m.userId._id.toString() : String(m.userId),
      user: this.formatPublicUser(m.userId),
    }));
  }

  async inviteUser(groupId: string, inviterId: string, inviteeId: string) {
    await this.assertOwnerOrModerator(groupId, inviterId);

    const existingMember = await this.getActiveMembership(groupId, inviteeId);
    if (existingMember?.status === GroupMemberStatus.BANNED) {
      throw new BadRequestException('Cannot invite a banned user');
    }
    if (existingMember?.status === GroupMemberStatus.ACTIVE) {
      throw new BadRequestException('User is already a member');
    }

    const invitation = await this.groupInvitationModel.create({
      groupId,
      inviterId,
      inviteeId,
      status: InvitationStatus.PENDING,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await this.notifications.create({
      userId: inviteeId,
      type: NotificationType.GROUP_INVITATION,
      title: 'Group Invitation',
      body: 'You have been invited to join a community group.',
      data: { groupId, invitationId: invitation._id.toString() },
    });

    return invitation.toJSON();
  }

  async acceptInvitation(invitationId: string, userId: string) {
    const invitation = await this.groupInvitationModel.findById(invitationId);
    if (!invitation || invitation.inviteeId.toString() !== userId) {
      throw new NotFoundException('Invitation not found');
    }
    if (invitation.status !== InvitationStatus.PENDING) {
      throw new BadRequestException('Invitation is no longer pending');
    }

    const session = await this.connection.startSession();
    let memberDoc: any;

    try {
      await session.withTransaction(async () => {
        await this.groupInvitationModel.updateOne(
          { _id: invitationId },
          { $set: { status: InvitationStatus.ACCEPTED } },
          { session },
        );

        memberDoc = await this.groupMemberModel
          .findOneAndUpdate(
            { groupId: invitation.groupId, userId },
            {
              $set: { status: GroupMemberStatus.ACTIVE },
              $setOnInsert: {
                groupId: invitation.groupId,
                userId,
                role: GroupMemberRole.MEMBER,
              },
            },
            { upsert: true, new: true, session },
          )
          .lean();

        await this.chatGroupModel.updateOne(
          { _id: invitation.groupId },
          { $inc: { memberCount: 1 } },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    return { ...memberDoc, id: memberDoc._id.toString() };
  }

  async requestJoinPrivateGroup(
    groupId: string,
    userId: string,
    message?: string,
  ) {
    const group = await this.chatGroupModel.findById(groupId).lean();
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

    const pending = await this.groupJoinRequestModel
      .findOne({ groupId, requesterId: userId, status: JoinRequestStatus.PENDING })
      .lean();
    if (pending) return { ...pending, id: pending._id.toString() };

    const req = await this.groupJoinRequestModel.create({
      groupId,
      requesterId: userId,
      message: message ?? null,
      status: JoinRequestStatus.PENDING,
    });

    await this.notifications.create({
      userId: group.ownerId.toString(),
      type: NotificationType.JOIN_REQUEST,
      title: 'New Join Request',
      body: `A user requested to join ${group.name}.`,
      data: { groupId, requestId: req._id.toString() },
    });

    return req.toJSON();
  }

  async listJoinRequests(groupId: string, actorId: string) {
    await this.assertOwnerOrModerator(groupId, actorId);
    const reqs = await this.groupJoinRequestModel
      .find({ groupId, status: JoinRequestStatus.PENDING })
      .populate('requesterId', 'email profile')
      .sort({ createdAt: 1 })
      .lean();

    return reqs.map((r: any) => ({
      ...r,
      id: r._id.toString(),
      userId: r.requesterId?._id ? r.requesterId._id.toString() : String(r.requesterId),
      user: this.formatPublicUser(r.requesterId),
    }));
  }

  async reviewJoinRequest(
    groupId: string,
    requestId: string,
    actorId: string,
    dto: ReviewJoinRequestDto,
  ) {
    await this.assertOwnerOrModerator(groupId, actorId);

    const joinReq = await this.groupJoinRequestModel.findOne({
      _id: requestId,
      groupId,
    });
    if (!joinReq) throw new NotFoundException('Join request not found');
    if (joinReq.status !== JoinRequestStatus.PENDING) {
      throw new BadRequestException('Join request already reviewed');
    }

    const requesterIdStr = joinReq.requesterId.toString();

    if (dto.status === JoinRequestStatus.APPROVED) {
      const session = await this.connection.startSession();
      try {
        await session.withTransaction(async () => {
          await this.groupJoinRequestModel.updateOne(
            { _id: requestId },
            {
              $set: {
                status: JoinRequestStatus.APPROVED,
                reviewedById: actorId,
                reviewedAt: new Date(),
              },
            },
            { session },
          );
          await this.groupMemberModel.findOneAndUpdate(
            { groupId, userId: joinReq.requesterId },
            {
              $set: { status: GroupMemberStatus.ACTIVE },
              $setOnInsert: {
                groupId,
                userId: joinReq.requesterId,
                role: GroupMemberRole.MEMBER,
              },
            },
            { upsert: true, session },
          );
          await this.chatGroupModel.updateOne(
            { _id: groupId },
            { $inc: { memberCount: 1 } },
            { session },
          );
        });
      } finally {
        await session.endSession();
      }

      await this.notifications.create({
        userId: requesterIdStr,
        type: NotificationType.JOIN_REQUEST_APPROVED,
        title: 'Join Request Approved',
        body: 'Your request to join the group has been approved.',
        data: { groupId },
      });
    } else {
      await this.groupJoinRequestModel.updateOne(
        { _id: requestId },
        {
          $set: {
            status: JoinRequestStatus.REJECTED,
            reviewedById: actorId,
            reviewedAt: new Date(),
          },
        },
      );

      await this.notifications.create({
        userId: requesterIdStr,
        type: NotificationType.JOIN_REQUEST_REJECTED,
        title: 'Join Request Rejected',
        body: 'Your request to join the group was declined.',
        data: { groupId },
      });
    }

    return { requestId, status: dto.status };
  }

  async assignModerator(groupId: string, ownerId: string, targetUserId: string) {
    await this.assertOwner(groupId, ownerId);
    const target = await this.assertActiveMember(groupId, targetUserId);
    if (target.role === GroupMemberRole.OWNER) {
      throw new BadRequestException('Owner already has full permissions');
    }

    const updated = await this.groupMemberModel
      .findOneAndUpdate(
        { groupId, userId: targetUserId },
        { $set: { role: GroupMemberRole.MODERATOR } },
        { new: true },
      )
      .lean();

    await this.moderationLogModel.create({
      groupId,
      actorId: ownerId,
      targetUserId,
      action: 'MODERATOR_ASSIGNED',
    });

    await this.notifications.create({
      userId: targetUserId,
      type: NotificationType.MODERATOR_ASSIGNED,
      title: 'Moderator Role Assigned',
      body: 'You have been assigned as a Moderator in a group.',
      data: { groupId },
    });

    return { ...updated, id: updated!._id.toString() };
  }

  async removeModerator(groupId: string, ownerId: string, targetUserId: string) {
    await this.assertOwner(groupId, ownerId);
    const updated = await this.groupMemberModel
      .findOneAndUpdate(
        { groupId, userId: targetUserId },
        { $set: { role: GroupMemberRole.MEMBER } },
        { new: true },
      )
      .lean();

    await this.moderationLogModel.create({
      groupId,
      actorId: ownerId,
      targetUserId,
      action: 'MODERATOR_REMOVED',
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

    return { ...updated, id: updated!._id.toString() };
  }

  async muteMember(groupId: string, actorId: string, dto: MuteMemberDto) {
    await this.assertOwnerOrModerator(groupId, actorId);
    const target = await this.assertActiveMember(groupId, dto.userId);
    if (target.role === GroupMemberRole.OWNER) {
      throw new ForbiddenException('Cannot mute the Group Owner');
    }

    const mutedUntil = new Date(Date.now() + dto.durationMinutes * 60 * 1000);
    const updated = await this.groupMemberModel
      .findOneAndUpdate(
        { groupId, userId: dto.userId },
        { $set: { status: GroupMemberStatus.MUTED, mutedUntil } },
        { new: true },
      )
      .lean();

    await this.moderationLogModel.create({
      groupId,
      actorId,
      targetUserId: dto.userId,
      action: 'MEMBER_MUTED',
      reason: dto.reason ?? null,
      metadata: {
        durationMinutes: dto.durationMinutes,
        mutedUntil: mutedUntil.toISOString(),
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

    return { ...updated, id: updated!._id.toString() };
  }

  async removeMember(groupId: string, actorId: string, targetUserId: string) {
    const actor = await this.assertOwnerOrModerator(groupId, actorId);
    const group = await this.chatGroupModel.findById(groupId).lean();
    if (!group) throw new NotFoundException('Group not found');

    if (actor.role === GroupMemberRole.MODERATOR && !group.allowModRemoveMember) {
      throw new ForbiddenException(
        'Group settings do not allow moderators to remove members',
      );
    }

    const target = await this.assertActiveMember(groupId, targetUserId);
    if (target.role === GroupMemberRole.OWNER) {
      throw new ForbiddenException('Cannot remove the Group Owner');
    }
    if (
      actor.role === GroupMemberRole.MODERATOR &&
      target.role === GroupMemberRole.MODERATOR
    ) {
      throw new ForbiddenException('Moderators cannot remove other moderators');
    }

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.groupMemberModel.updateOne(
          { groupId, userId: targetUserId },
          {
            $set: {
              status: GroupMemberStatus.LEFT,
              role: GroupMemberRole.MEMBER,
            },
          },
          { session },
        );
        await this.chatGroupModel.updateOne(
          { _id: groupId },
          { $inc: { memberCount: -1 } },
          { session },
        );
        await this.moderationLogModel.create(
          [
            {
              groupId,
              actorId,
              targetUserId,
              action: 'MEMBER_REMOVED',
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId: targetUserId,
      type: NotificationType.MEMBER_REMOVED,
      title: 'Removed from Group',
      body: `You were removed from ${group.name}.`,
      data: { groupId },
    });

    return { message: 'Member removed' };
  }

  async banMember(
    groupId: string,
    ownerId: string,
    targetUserId: string,
    reason?: string,
  ) {
    await this.assertOwner(groupId, ownerId);
    const target = await this.getActiveMembership(groupId, targetUserId);
    if (target?.role === GroupMemberRole.OWNER) {
      throw new ForbiddenException('Cannot ban the Group Owner');
    }

    const wasCounted =
      target &&
      (target.status === GroupMemberStatus.ACTIVE ||
        target.status === GroupMemberStatus.MUTED);

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.groupMemberModel.findOneAndUpdate(
          { groupId, userId: targetUserId },
          {
            $set: {
              status: GroupMemberStatus.BANNED,
              role: GroupMemberRole.MEMBER,
              banReason: reason ?? null,
            },
            $setOnInsert: { groupId, userId: targetUserId },
          },
          { upsert: true, session },
        );
        if (wasCounted) {
          await this.chatGroupModel.updateOne(
            { _id: groupId },
            { $inc: { memberCount: -1 } },
            { session },
          );
        }
        await this.moderationLogModel.create(
          [
            {
              groupId,
              actorId: ownerId,
              targetUserId,
              action: 'MEMBER_BANNED',
              reason: reason ?? null,
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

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

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.groupMemberModel.updateOne(
          { groupId, userId: targetUserId },
          { $set: { status: GroupMemberStatus.LEFT, banReason: null } },
          { session },
        );
        await this.moderationLogModel.create(
          [
            {
              groupId,
              actorId: ownerId,
              targetUserId,
              action: 'MEMBER_UNBANNED',
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    return { message: 'Member unbanned' };
  }

  async getModerationLogs(groupId: string, actorId: string) {
    await this.assertOwnerOrModerator(groupId, actorId);
    const logs = await this.moderationLogModel
      .find({ groupId })
      .populate('actorId', 'email profile')
      .populate('targetUserId', 'email profile')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return logs.map((l: any) => ({
      ...l,
      id: l._id.toString(),
      actor: this.formatPublicUser(l.actorId),
      targetUser: this.formatPublicUser(l.targetUserId),
    }));
  }

  async getGroupMessages(groupId: string, userId: string, page = 1, limit = 30) {
    await this.assertActiveMember(groupId, userId);
    const skip = (page - 1) * limit;

    const [rows, total] = await Promise.all([
      this.groupMessageModel
        .find({ groupId })
        .populate('senderId', 'email profile')
        .populate('replyToId', 'content senderId isDeleted')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.groupMessageModel.countDocuments({ groupId }),
    ]);

    const items = await Promise.all(
      rows.reverse().map((r) => this.formatGroupMessage(r)),
    );

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async sendGroupMessage(
    groupId: string,
    userId: string,
    dto: SendGroupMessageDto,
  ) {
    const member = await this.assertActiveMember(groupId, userId);

    if (member.status === GroupMemberStatus.MUTED) {
      if (!member.mutedUntil || member.mutedUntil > new Date()) {
        throw new ForbiddenException('You are currently muted in this group');
      }
      await this.groupMemberModel.updateOne(
        { groupId, userId },
        { $set: { status: GroupMemberStatus.ACTIVE, mutedUntil: null } },
      );
    }

    if (dto.replyToId) {
      const parent = await this.groupMessageModel
        .findOne({ _id: dto.replyToId, groupId })
        .lean();
      if (!parent) {
        throw new BadRequestException('Reply target message not found in this group');
      }
    }

    const session = await this.connection.startSession();
    let createdId = '';

    try {
      await session.withTransaction(async () => {
        const [created] = await this.groupMessageModel.create(
          [
            {
              groupId,
              senderId: userId,
              replyToId: dto.replyToId ?? null,
              content: dto.content.trim(),
            },
          ],
          { session },
        );
        createdId = created._id.toString();

        if (dto.attachmentIds && dto.attachmentIds.length > 0) {
          await this.attachmentModel.updateMany(
            {
              _id: { $in: dto.attachmentIds },
              uploaderId: userId,
              messageId: null,
              groupMessageId: null,
            },
            { $set: { groupMessageId: created._id } },
            { session },
          );
        }
      });
    } finally {
      await session.endSession();
    }

    const populated = await this.groupMessageModel
      .findById(createdId)
      .populate('senderId', 'email profile')
      .populate('replyToId', 'content senderId isDeleted')
      .lean();

    return this.formatGroupMessage(populated);
  }

  async editGroupMessage(
    messageId: string,
    userId: string,
    dto: EditGroupMessageDto,
  ) {
    const msg = await this.groupMessageModel.findById(messageId);
    if (!msg) throw new NotFoundException('Group message not found');
    if (msg.senderId.toString() !== userId) {
      throw new ForbiddenException('You can only edit your own messages');
    }
    if (msg.isDeleted) {
      throw new BadRequestException('Cannot edit a deleted message');
    }

    const updated = await this.groupMessageModel
      .findByIdAndUpdate(
        messageId,
        {
          $set: {
            content: dto.content.trim(),
            isEdited: true,
            editedAt: new Date(),
          },
        },
        { new: true },
      )
      .populate('senderId', 'email profile')
      .lean();

    return this.formatGroupMessage(updated);
  }

  async deleteGroupMessage(messageId: string, actorId: string) {
    const msg = await this.groupMessageModel.findById(messageId);
    if (!msg) throw new NotFoundException('Group message not found');

    const groupIdStr = msg.groupId.toString();
    const senderIdStr = msg.senderId.toString();
    const member = await this.assertActiveMember(groupIdStr, actorId);
    const isOwnerOrMod =
      member.role === GroupMemberRole.OWNER ||
      member.role === GroupMemberRole.MODERATOR;

    if (senderIdStr !== actorId && !isOwnerOrMod) {
      throw new ForbiddenException(
        'You are not authorized to delete this message',
      );
    }

    const updated = await this.groupMessageModel
      .findByIdAndUpdate(
        messageId,
        {
          $set: {
            isDeleted: true,
            deletedAt: new Date(),
            deletedById: actorId,
            content: '[Message removed]',
          },
        },
        { new: true },
      )
      .lean();

    if (senderIdStr !== actorId) {
      await this.moderationLogModel.create({
        groupId: msg.groupId,
        actorId,
        targetUserId: msg.senderId,
        targetMessageId: msg._id,
        action: 'MESSAGE_REMOVED',
      });

      await this.notifications.create({
        userId: senderIdStr,
        actorId,
        type: NotificationType.CONTENT_REMOVED,
        title: 'Group Message Removed',
        body: 'One of your group messages was removed by a moderator.',
        entityType: 'GroupMessage',
        entityId: messageId,
        actionUrl: `/community/groups/${groupIdStr}`,
      });
    }

    return {
      ...updated,
      id: updated!._id.toString(),
      groupId: groupIdStr,
    };
  }
}
