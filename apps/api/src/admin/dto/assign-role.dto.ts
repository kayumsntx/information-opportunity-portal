import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId, IsNotEmpty } from 'class-validator';

export class AssignRoleDto {
  @ApiProperty({
    description: 'MongoDB ObjectId of the role to assign',
    example: '675000000000000000000001',
  })
  @IsMongoId({ message: 'roleId must be a valid MongoDB ObjectId' })
  @IsNotEmpty({ message: 'roleId is required' })
  roleId!: string;
}
