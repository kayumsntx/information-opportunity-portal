import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsInt,
  IsNumber,
  IsMongoId,
  Min,
  Max,
  MinLength,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ContentType, PaymentMethodType } from '../../database/enums.js';

export class ConvertPointsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  points!: number;
}

export class CreateWithdrawalDto {
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount!: number;

  @IsMongoId()
  paymentMethodId!: string;
}

export class CreatePaymentMethodDto {
  @IsEnum(PaymentMethodType)
  type!: PaymentMethodType;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  providerName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  accountHolderName!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(40)
  accountNumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  branchOrRouting?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdatePaymentMethodDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  providerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  accountHolderName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  branchOrRouting?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreatePointRuleDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  code!: string;

  @IsOptional()
  @IsEnum(ContentType)
  contentType?: ContentType;

  @IsOptional()
  @IsMongoId()
  categoryId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  points!: number;

  @IsOptional()
  @IsBoolean()
  isBonus?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  reverseOnUnpublish?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdatePointRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  points?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  reverseOnUnpublish?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateEarningsConfigDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pointsPerUnit!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  currencyPerUnit!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(10)
  currency!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  minimumWithdrawal!: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class RejectWithdrawalDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  rejectionReason!: string;
}

export class MarkWithdrawalPaidDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  paymentReference!: string;
}
