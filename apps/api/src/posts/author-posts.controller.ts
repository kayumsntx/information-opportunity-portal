import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  UploadedFiles,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { SystemRole } from '../auth/constants/rbac.constants.js';
import { Permissions } from '../auth/decorators/permissions.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { PostsService } from './posts.service.js';
import { CreatePostDto } from './dto/create-post.dto.js';
import { UpdatePostDto } from './dto/update-post.dto.js';
import { SubmitPostDto } from './dto/submit-post.dto.js';
import { PostQueryDto } from './dto/post-query.dto.js';
import {
  AddExternalPostImageDto,
  ReorderPostImagesDto,
  SetFeaturedPostImageDto,
} from './dto/post-image.dto.js';
import type { UploadedFile as StorageUploadedFile } from '../storage/storage.interface.js';

@Controller('api/v1/author/posts')
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Roles(SystemRole.CATEGORY_AUTHOR, SystemRole.SUPER_ADMIN)
export class AuthorPostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  @Permissions('posts.create')
  create(@Body() dto: CreatePostDto, @CurrentUser() user: { id: string }) {
    return this.postsService.createDraft(dto, user.id);
  }

  @Get()
  @Permissions('posts.read')
  findAll(@Query() query: PostQueryDto, @CurrentUser() user: { id: string }) {
    return this.postsService.findAuthorPosts(user.id, query);
  }

  @Get(':id')
  @Permissions('posts.read')
  findOne(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.postsService.findAuthorPostById(id, user.id);
  }

  @Patch(':id')
  @Permissions('posts.update_own')
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePostDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.postsService.updateDraft(id, dto, user.id);
  }

  @Delete(':id')
  @Permissions('posts.delete_own')
  @HttpCode(HttpStatus.OK)
  remove(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.postsService.deleteDraft(id, user.id);
  }

  @Post(':id/submit')
  @Permissions('posts.submit')
  submit(
    @Param('id') id: string,
    @Body() dto: SubmitPostDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.postsService.submitForReview(id, user.id, dto);
  }

  @Get(':id/revisions')
  @Permissions('posts.read')
  getRevisions(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.postsService.getAuthorRevisions(id, user.id);
  }

  @Get(':id/approvals')
  @Permissions('posts.read')
  getApprovals(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.postsService.getAuthorApprovals(id, user.id);
  }

  @Post(':id/images')
  @Permissions('posts.update_own')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(FilesInterceptor('files', 10))
  uploadImages(
    @Param('id') id: string,
    @UploadedFiles() files: StorageUploadedFile[],
    @CurrentUser() user: { id: string; roles?: string[] },
  ) {
    const isAdmin = Boolean(user.roles?.includes(SystemRole.SUPER_ADMIN));
    return this.postsService.uploadPostImages(id, files, user.id, isAdmin);
  }

  @Post(':id/images/external')
  @Permissions('posts.update_own')
  addExternalImage(
    @Param('id') id: string,
    @Body() dto: AddExternalPostImageDto,
    @CurrentUser() user: { id: string; roles?: string[] },
  ) {
    const isAdmin = Boolean(user.roles?.includes(SystemRole.SUPER_ADMIN));
    return this.postsService.addExternalPostImage(id, dto, user.id, isAdmin);
  }

  @Put(':id/images/:imageId/replace')
  @Permissions('posts.update_own')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file'))
  replaceImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @UploadedFile() file: StorageUploadedFile,
    @CurrentUser() user: { id: string; roles?: string[] },
  ) {
    const isAdmin = Boolean(user.roles?.includes(SystemRole.SUPER_ADMIN));
    return this.postsService.replacePostImage(id, imageId, file, user.id, isAdmin);
  }

  @Delete(':id/images/:imageId')
  @Permissions('posts.update_own')
  removeImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @CurrentUser() user: { id: string; roles?: string[] },
  ) {
    const isAdmin = Boolean(user.roles?.includes(SystemRole.SUPER_ADMIN));
    return this.postsService.removePostImage(id, imageId, user.id, isAdmin);
  }

  @Patch(':id/images/featured')
  @Permissions('posts.update_own')
  setFeaturedImage(
    @Param('id') id: string,
    @Body() dto: SetFeaturedPostImageDto,
    @CurrentUser() user: { id: string; roles?: string[] },
  ) {
    const isAdmin = Boolean(user.roles?.includes(SystemRole.SUPER_ADMIN));
    return this.postsService.setFeaturedPostImage(id, dto, user.id, isAdmin);
  }

  @Patch(':id/images/reorder')
  @Permissions('posts.update_own')
  reorderImages(
    @Param('id') id: string,
    @Body() dto: ReorderPostImagesDto,
    @CurrentUser() user: { id: string; roles?: string[] },
  ) {
    const isAdmin = Boolean(user.roles?.includes(SystemRole.SUPER_ADMIN));
    return this.postsService.reorderPostImages(id, dto, user.id, isAdmin);
  }
}
