import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { GroupsService } from './groups.service.js';
import {
  CreateGroupDto,
  UpdateGroupDto,
  GroupQueryDto,
  InviteUserDto,
  JoinRequestDto,
  ReviewJoinRequestDto,
  AssignModeratorDto,
  MuteMemberDto,
  BanMemberDto,
  TransferOwnershipDto,
  SendGroupMessageDto,
  EditGroupMessageDto,
} from './dto/group.dto.js';

@Controller('api/v1/groups')
@UseGuards(JwtAuthGuard)
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Post()
  create(@Body() dto: CreateGroupDto, @CurrentUser() user: { id: string }) {
    return this.groupsService.createGroup(dto, user.id);
  }

  @Get()
  discover(@Query() query: GroupQueryDto, @CurrentUser() user: { id: string }) {
    return this.groupsService.discoverGroups(query, user.id);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.groupsService.getGroupById(id, user.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateGroupDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.updateGroup(id, dto, user.id);
  }

  @Delete(':id')
  archive(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.groupsService.archiveGroup(id, user.id);
  }

  @Post(':id/transfer-ownership')
  transferOwnership(
    @Param('id') id: string,
    @Body() dto: TransferOwnershipDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.transferOwnership(id, user.id, dto.newOwnerId);
  }

  @Post(':id/join')
  join(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.groupsService.joinPublicGroup(id, user.id);
  }

  @Post(':id/leave')
  leave(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.groupsService.leaveGroup(id, user.id);
  }

  @Get(':id/members')
  getMembers(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.groupsService.getMembers(id, user.id);
  }

  @Delete(':id/members/:userId')
  removeMember(
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.removeMember(id, user.id, targetUserId);
  }

  @Post(':id/invitations')
  invite(
    @Param('id') id: string,
    @Body() dto: InviteUserDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.inviteUser(id, user.id, dto.inviteeId);
  }

  @Post('invitations/:invitationId/accept')
  acceptInvitation(
    @Param('invitationId') invitationId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.acceptInvitation(invitationId, user.id);
  }

  @Post(':id/join-requests')
  requestJoin(
    @Param('id') id: string,
    @Body() dto: JoinRequestDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.requestJoinPrivateGroup(id, user.id, dto.message);
  }

  @Get(':id/join-requests')
  listJoinRequests(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.groupsService.listJoinRequests(id, user.id);
  }

  @Patch(':id/join-requests/:requestId')
  reviewJoinRequest(
    @Param('id') id: string,
    @Param('requestId') requestId: string,
    @Body() dto: ReviewJoinRequestDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.reviewJoinRequest(id, requestId, user.id, dto);
  }

  @Post(':id/moderators')
  assignModerator(
    @Param('id') id: string,
    @Body() dto: AssignModeratorDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.assignModerator(id, user.id, dto.userId);
  }

  @Delete(':id/moderators/:userId')
  removeModerator(
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.removeModerator(id, user.id, targetUserId);
  }

  @Post(':id/mute')
  muteMember(
    @Param('id') id: string,
    @Body() dto: MuteMemberDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.muteMember(id, user.id, dto);
  }

  @Post(':id/ban')
  banMember(
    @Param('id') id: string,
    @Body() dto: BanMemberDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.banMember(id, user.id, dto.userId, dto.reason);
  }

  @Delete(':id/ban/:userId')
  unbanMember(
    @Param('id') id: string,
    @Param('userId') targetUserId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.unbanMember(id, user.id, targetUserId);
  }

  @Get(':id/moderation-logs')
  getModerationLogs(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.groupsService.getModerationLogs(id, user.id);
  }

  @Get(':id/messages')
  getMessages(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.groupsService.getGroupMessages(
      id,
      user.id,
      page ? Math.max(1, Number(page)) : 1,
      limit ? Math.min(100, Math.max(1, Number(limit))) : 30,
    );
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  sendMessage(
    @Param('id') id: string,
    @Body() dto: SendGroupMessageDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.sendGroupMessage(id, user.id, dto);
  }

  @Patch('messages/:messageId')
  editMessage(
    @Param('messageId') messageId: string,
    @Body() dto: EditGroupMessageDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.editGroupMessage(messageId, user.id, dto);
  }

  @Delete('messages/:messageId')
  deleteMessage(
    @Param('messageId') messageId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.groupsService.deleteGroupMessage(messageId, user.id);
  }
}
