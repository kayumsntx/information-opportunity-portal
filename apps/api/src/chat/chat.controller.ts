import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import * as fs from 'fs';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UploadedFile as IUploadedFile } from '../storage/storage.interface.js';
import { ChatService } from './chat.service.js';
import {
  StartConversationDto,
  SendPrivateMessageDto,
  EditMessageDto,
  QueryMessagesDto,
  BlockUserDto,
  CreateChatReportDto,
} from './dto/chat.dto.js';

@Controller('api/v1/chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('conversations')
  startConversation(
    @Body() dto: StartConversationDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.startOrGetConversation(user.id, dto.recipientId);
  }

  @Get('conversations')
  listConversations(@CurrentUser() user: { id: string }) {
    return this.chatService.listConversations(user.id);
  }

  @Get('conversations/:id/messages')
  getMessages(
    @Param('id') id: string,
    @Query() query: QueryMessagesDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.getMessages(id, user.id, query);
  }

  @Post('conversations/:id/messages')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  sendMessage(
    @Param('id') id: string,
    @Body() dto: SendPrivateMessageDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.sendMessage(id, user.id, dto);
  }

  @Patch('messages/:id')
  editMessage(
    @Param('id') id: string,
    @Body() dto: EditMessageDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.editMessage(id, user.id, dto);
  }

  @Delete('messages/:id')
  deleteMessage(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.chatService.deleteMessage(id, user.id);
  }

  @Post('messages/:id/read')
  markRead(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.chatService.markRead(id, user.id);
  }

  @Post('block/:userId')
  blockUser(
    @Param('userId') targetUserId: string,
    @Body() dto: BlockUserDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.blockUser(user.id, targetUserId, dto.reason);
  }

  @Delete('block/:userId')
  unblockUser(
    @Param('userId') targetUserId: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.unblockUser(user.id, targetUserId);
  }

  @Get('blocked')
  listBlocked(@CurrentUser() user: { id: string }) {
    return this.chatService.listBlockedUsers(user.id);
  }

  @Post('reports')
  createReport(
    @Body() dto: CreateChatReportDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.createReport(user.id, dto);
  }

  @Post('attachments')
  @UseInterceptors(FileInterceptor('file'))
  uploadAttachment(
    @UploadedFile() file: IUploadedFile | undefined,
    @CurrentUser() user: { id: string },
  ) {
    return this.chatService.uploadChatAttachment(file, user.id);
  }

  @Get('attachments/:id')
  async downloadAttachment(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const { attachment, fullPath } = await this.chatService.getAuthorizedAttachment(id, user.id);
    res.set({
      'Content-Type': attachment.mimeType,
      'Content-Disposition': `inline; filename="${attachment.fileName.replace(/"/g, '')}"`,
    });
    const stream = fs.createReadStream(fullPath);
    return new StreamableFile(stream);
  }
}
