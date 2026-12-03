import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument, Types } from 'mongoose';
import {
  ContentType,
  EarningsTransactionType,
  PaymentMethodType,
  PointTransactionType,
  WithdrawalStatus,
} from '../enums.js';

@Schema({ collection: 'author_wallets', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AuthorWallet {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId!: Types.ObjectId;

  @Prop({ type: Number, default: 0 })
  totalEarnedPoints!: number;

  @Prop({ type: Number, default: 0 })
  availablePoints!: number;

  @Prop({ type: Number, default: 0 })
  pendingPoints!: number;

  @Prop({ type: Number, default: 0 })
  redeemedPoints!: number;

  @Prop({ type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') })
  totalEarnings!: mongoose.Types.Decimal128;

  @Prop({ type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') })
  availableEarnings!: mongoose.Types.Decimal128;

  @Prop({ type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('0') })
  pendingWithdrawal!: mongoose.Types.Decimal128;

  @Prop({ type: String, default: 'BDT' })
  currency!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AuthorWalletDocument = HydratedDocument<AuthorWallet>;
export const AuthorWalletSchema = SchemaFactory.createForClass(AuthorWallet);

@Schema({ collection: 'point_rules', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class PointRule {
  @Prop({ type: String, required: true, unique: true })
  code!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: String, enum: ContentType, default: null })
  contentType!: ContentType | null;

  @Prop({ type: Types.ObjectId, ref: 'Category', default: null })
  categoryId!: Types.ObjectId | null;

  @Prop({ type: Number, required: true })
  points!: number;

  @Prop({ type: Boolean, default: false })
  isBonus!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: Boolean, default: true })
  reverseOnUnpublish!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type PointRuleDocument = HydratedDocument<PointRule>;
export const PointRuleSchema = SchemaFactory.createForClass(PointRule);

@Schema({ collection: 'point_transactions', timestamps: { createdAt: true, updatedAt: false }, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class PointTransaction {
  @Prop({ type: Types.ObjectId, ref: 'AuthorWallet', required: true, index: true })
  walletId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ type: String, enum: PointTransactionType, required: true })
  type!: PointTransactionType;

  @Prop({ type: Number, required: true })
  points!: number;

  @Prop({ type: Types.ObjectId, ref: 'PointRule', default: null })
  ruleId!: Types.ObjectId | null;

  @Prop({ type: String, unique: true, sparse: true, default: undefined })
  idempotencyKey?: string;

  @Prop({ type: String, default: null })
  sourceEntityType!: string | null;

  @Prop({ type: String, default: null })
  sourceEntityId!: string | null;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  actorId!: Types.ObjectId | null;

  createdAt!: Date;
}

export type PointTransactionDocument = HydratedDocument<PointTransaction>;
export const PointTransactionSchema = SchemaFactory.createForClass(PointTransaction);
PointTransactionSchema.index({ authorId: 1, createdAt: -1 });

@Schema({ collection: 'earnings_configs', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class EarningsConfig {
  @Prop({ type: Number, default: 10 })
  pointsPerUnit!: number;

  @Prop({ type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('50') })
  currencyPerUnit!: mongoose.Types.Decimal128;

  @Prop({ type: String, default: 'BDT' })
  currency!: string;

  @Prop({ type: mongoose.Schema.Types.Decimal128, default: () => mongoose.Types.Decimal128.fromString('500') })
  minimumWithdrawal!: mongoose.Types.Decimal128;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedById!: Types.ObjectId | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type EarningsConfigDocument = HydratedDocument<EarningsConfig>;
export const EarningsConfigSchema = SchemaFactory.createForClass(EarningsConfig);

@Schema({ collection: 'earnings_transactions', timestamps: { createdAt: true, updatedAt: false }, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class EarningsTransaction {
  @Prop({ type: Types.ObjectId, ref: 'AuthorWallet', required: true, index: true })
  walletId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ type: String, enum: EarningsTransactionType, required: true })
  type!: EarningsTransactionType;

  @Prop({ type: mongoose.Schema.Types.Decimal128, required: true })
  amount!: mongoose.Types.Decimal128;

  @Prop({ type: String, default: 'BDT' })
  currency!: string;

  @Prop({ type: Number, default: null })
  pointsConverted!: number | null;

  @Prop({ type: String, default: null })
  conversionRate!: string | null;

  @Prop({ type: String, default: null })
  sourceEntityType!: string | null;

  @Prop({ type: String, default: null })
  sourceEntityId!: string | null;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  actorId!: Types.ObjectId | null;

  createdAt!: Date;
}

export type EarningsTransactionDocument = HydratedDocument<EarningsTransaction>;
export const EarningsTransactionSchema = SchemaFactory.createForClass(EarningsTransaction);
EarningsTransactionSchema.index({ authorId: 1, createdAt: -1 });

@Schema({ collection: 'author_payment_methods', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class AuthorPaymentMethod {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ type: String, enum: PaymentMethodType, required: true })
  type!: PaymentMethodType;

  @Prop({ type: String, required: true })
  providerName!: string;

  @Prop({ type: String, required: true })
  accountHolderName!: string;

  @Prop({ type: String, required: true })
  maskedAccountNumber!: string;

  @Prop({ type: String, required: true })
  accountLast4!: string;

  @Prop({ type: String, default: null })
  branchOrRouting!: string | null;

  @Prop({ type: Boolean, default: false })
  isDefault!: boolean;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export type AuthorPaymentMethodDocument = HydratedDocument<AuthorPaymentMethod>;
export const AuthorPaymentMethodSchema = SchemaFactory.createForClass(AuthorPaymentMethod);

@Schema({ collection: 'withdrawal_requests', timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } })
export class WithdrawalRequest {
  @Prop({ type: Types.ObjectId, ref: 'AuthorWallet', required: true, index: true })
  walletId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  authorId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'AuthorPaymentMethod', required: true })
  paymentMethodId!: Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.Decimal128, required: true })
  amount!: mongoose.Types.Decimal128;

  @Prop({ type: String, default: 'BDT' })
  currency!: string;

  @Prop({ type: String, enum: WithdrawalStatus, default: WithdrawalStatus.PENDING, index: true })
  status!: WithdrawalStatus;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  reviewedById!: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: String, default: null })
  paymentReference!: string | null;

  @Prop({ type: Date, default: null })
  paidAt!: Date | null;

  @Prop({ type: String, default: null })
  notes!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export type WithdrawalRequestDocument = HydratedDocument<WithdrawalRequest>;
export const WithdrawalRequestSchema = SchemaFactory.createForClass(WithdrawalRequest);
WithdrawalRequestSchema.index({ status: 1, createdAt: -1 });
