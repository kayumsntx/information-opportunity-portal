import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsMongoId,
  IsInt,
  Min,
  Max,
  MinLength,
  MaxLength,
  IsArray,
} from 'class-validator';
import { Type } from 'class-transformer';
import { GroupVisibility, JoinRequestStatus } from '../../database/enums.js';

export class CreateGroupDto {
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsEnum(GroupVisibility)
  visibility?: GroupVisibility = GroupVisibility.PUBLIC;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  rules?: string;

  @IsOptional()
  @IsBoolean()
  allowModRemoveMember?: boolean = true;
}

export class UpdateGroupDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsEnum(GroupVisibility)
  visibility?: GroupVisibility;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  rules?: string;

  @IsOptional()
  @IsBoolean()
  allowModRemoveMember?: boolean;
}

export class GroupQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsEnum(GroupVisibility)
  visibility?: GroupVisibility;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}

export class InviteUserDto {
  @IsMongoId()
  inviteeId!: string;
}

export class JoinRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}

export class ReviewJoinRequestDto {
  @IsEnum(JoinRequestStatus)
  status!: JoinRequestStatus;
}

export class AssignModeratorDto {
  @IsMongoId()
  userId!: string;
}

export class MuteMemberDto {
  @IsMongoId()
  userId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(43200)
  durationMinutes!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class BanMemberDto {
  @IsMongoId()
  userId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class TransferOwnershipDto {
  @IsMongoId()
  newOwnerId!: string;
}

export class SendGroupMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content!: string;

  @IsOptional()
  @IsMongoId()
  replyToId?: string;

  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  attachmentIds?: string[];
}

export class EditGroupMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content!: string;
}
