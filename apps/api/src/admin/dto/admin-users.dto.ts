import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AccountStatus } from '../../database/enums.js';

export class AdminUserQueryDto {
  @ApiPropertyOptional({ description: 'Search by name or email' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by role name (e.g. SUPER_ADMIN) or role ObjectId' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  role?: string;

  @ApiPropertyOptional({ enum: AccountStatus, description: 'Filter by account status' })
  @IsOptional()
  @IsEnum(AccountStatus)
  status?: AccountStatus;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class UpdateUserRolesDto {
  @ApiProperty({
    type: [String],
    description: 'Complete list of role ObjectIds to assign to the user',
  })
  @IsArray()
  @ArrayNotEmpty({ message: 'At least one role must be assigned to the user' })
  @IsMongoId({ each: true, message: 'Each roleId must be a valid MongoDB ObjectId' })
  roleIds!: string[];

  @ApiPropertyOptional({ description: 'Reason for the role change', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateUserStatusDto {
  @ApiProperty({ enum: AccountStatus, description: 'New account status' })
  @IsEnum(AccountStatus)
  status!: AccountStatus;

  @ApiPropertyOptional({ description: 'Reason for the status change', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
