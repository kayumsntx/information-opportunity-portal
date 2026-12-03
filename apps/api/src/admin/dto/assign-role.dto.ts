import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AssignRoleDto {
  @ApiProperty({
    description: 'MongoDB ObjectId of the role to assign',
    example: '675000000000000000000001',
  })
  @IsMongoId({ message: 'roleId must be a valid MongoDB ObjectId' })
  @IsNotEmpty({ message: 'roleId is required' })
  roleId!: string;

  @ApiPropertyOptional({
    description: 'Optional reason or audit note for assigning the role',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
