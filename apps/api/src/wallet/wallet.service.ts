import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import mongoose, { type Connection, type Model } from 'mongoose';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  ContentType,
  EarningsTransactionType,
  NotificationType,
  PointTransactionType,
  PostStatus,
  WithdrawalStatus,
} from '../database/enums.js';
import {
  AuthorPaymentMethod,
  AuthorPaymentMethodDocument,
  AuthorWallet,
  AuthorWalletDocument,
  EarningsConfig,
  EarningsConfigDocument,
  EarningsTransaction,
  EarningsTransactionDocument,
  PointRule,
  PointRuleDocument,
  PointTransaction,
  PointTransactionDocument,
  WithdrawalRequest,
  WithdrawalRequestDocument,
} from '../database/schemas/wallet.schema.js';
import {
  AuthorProfile,
  AuthorProfileDocument,
  Post,
  PostDocument,
} from '../database/schemas/content.schema.js';
import { AuditLog, AuditLogDocument } from '../database/schemas/auth.schema.js';
import {
  ConvertPointsDto,
  CreatePaymentMethodDto,
  CreatePointRuleDto,
  CreateWithdrawalDto,
  UpdateEarningsConfigDto,
  UpdatePaymentMethodDto,
  UpdatePointRuleDto,
} from './dto/wallet.dto.js';

const DEFAULT_POINTS_BY_CONTENT_TYPE: Record<ContentType, number> = {
  GENERAL_ARTICLE: 10,
  JOB: 5,
  EDUCATION: 5,
  MIGRATION: 8,
  SCHOLARSHIP: 5,
  TRAINING: 5,
  CAREER_GUIDE: 8,
};

function toNum(val: unknown): number {
  if (val == null) return 0;
  if (typeof val === 'number') return val;
  return Number(String(val));
}

function toDec(val: number): mongoose.Types.Decimal128 {
  return mongoose.Types.Decimal128.fromString(val.toFixed(2));
}

@Injectable()
export class WalletService {
  constructor(
    @InjectModel(AuthorWallet.name)
    private readonly walletModel: Model<AuthorWalletDocument>,
    @InjectModel(EarningsConfig.name)
    private readonly earningsConfigModel: Model<EarningsConfigDocument>,
    @InjectModel(PointRule.name)
    private readonly pointRuleModel: Model<PointRuleDocument>,
    @InjectModel(PointTransaction.name)
    private readonly pointTxModel: Model<PointTransactionDocument>,
    @InjectModel(EarningsTransaction.name)
    private readonly earningsTxModel: Model<EarningsTransactionDocument>,
    @InjectModel(AuthorPaymentMethod.name)
    private readonly paymentMethodModel: Model<AuthorPaymentMethodDocument>,
    @InjectModel(WithdrawalRequest.name)
    private readonly withdrawalModel: Model<WithdrawalRequestDocument>,
    @InjectModel(Post.name) private readonly postModel: Model<PostDocument>,
    @InjectModel(AuthorProfile.name)
    private readonly authorProfileModel: Model<AuthorProfileDocument>,
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly notifications: NotificationsService,
  ) {}

  private formatWallet(w: any) {
    return {
      ...w,
      id: w._id.toString(),
      userId: w.userId?._id ? w.userId._id.toString() : String(w.userId),
      totalEarnings: toNum(w.totalEarnings),
      availableEarnings: toNum(w.availableEarnings),
      pendingWithdrawal: toNum(w.pendingWithdrawal),
    };
  }

  private formatConfig(c: any) {
    return {
      ...c,
      id: c._id.toString(),
      currencyPerUnit: toNum(c.currencyPerUnit),
      minimumWithdrawal: toNum(c.minimumWithdrawal),
    };
  }

  async getOrCreateWallet(userId: string) {
    const existing = await this.walletModel.findOne({ userId }).lean();
    if (existing) return this.formatWallet(existing);

    const config = await this.getEarningsConfig();
    const created = await this.walletModel.create({
      userId,
      currency: config.currency,
    });
    return this.formatWallet(created.toObject());
  }

  async getEarningsConfig() {
    const active = await this.earningsConfigModel
      .findOne({ isActive: true })
      .sort({ updatedAt: -1 })
      .lean();
    if (active) return this.formatConfig(active);

    const created = await this.earningsConfigModel.create({
      pointsPerUnit: 10,
      currencyPerUnit: toDec(50),
      currency: 'BDT',
      minimumWithdrawal: toDec(500),
      isActive: true,
    });
    return this.formatConfig(created.toObject());
  }

  async updateEarningsConfig(dto: UpdateEarningsConfigDto, adminId: string) {
    const existing = await this.earningsConfigModel
      .findOne({ isActive: true })
      .sort({ updatedAt: -1 });

    const payload = {
      pointsPerUnit: dto.pointsPerUnit,
      currencyPerUnit: toDec(dto.currencyPerUnit),
      currency: dto.currency.toUpperCase(),
      minimumWithdrawal: toDec(dto.minimumWithdrawal),
      isActive: dto.isActive ?? true,
      updatedById: adminId,
    };

    const updated = existing
      ? await this.earningsConfigModel
          .findByIdAndUpdate(existing._id, { $set: payload }, { new: true })
          .lean()
      : (await this.earningsConfigModel.create(payload)).toObject();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'EARNINGS_CONFIG_UPDATED',
      entityType: 'EarningsConfig',
      entityId: updated!._id.toString(),
      description: `Updated conversion rate: ${dto.pointsPerUnit} pts = ${dto.currencyPerUnit} ${dto.currency}`,
      metadata: { ...dto },
    });

    return this.formatConfig(updated);
  }

  async listPointRules() {
    const rows = await this.pointRuleModel.find().sort({ createdAt: 1 }).lean();
    return rows.map((r) => ({ ...r, id: r._id.toString() }));
  }

  async createPointRule(dto: CreatePointRuleDto, adminId: string) {
    const rule = await this.pointRuleModel.create({
      name: dto.name,
      code: dto.code.toUpperCase(),
      contentType: dto.contentType ?? null,
      categoryId: dto.categoryId ?? null,
      points: dto.points,
      isBonus: dto.isBonus ?? false,
      isActive: dto.isActive ?? true,
      reverseOnUnpublish: dto.reverseOnUnpublish ?? true,
      description: dto.description ?? null,
    });

    await this.auditLogModel.create({
      userId: adminId,
      action: 'POINT_RULE_CREATED',
      entityType: 'PointRule',
      entityId: rule._id.toString(),
      description: `Created point rule ${rule.code} (${rule.points} pts)`,
    });

    return rule.toJSON();
  }

  async updatePointRule(id: string, dto: UpdatePointRuleDto, adminId: string) {
    const existing = await this.pointRuleModel.findById(id);
    if (!existing) throw new NotFoundException('Point rule not found');

    const updated = await this.pointRuleModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true })
      .lean();

    await this.auditLogModel.create({
      userId: adminId,
      action: 'POINT_RULE_UPDATED',
      entityType: 'PointRule',
      entityId: id,
      description: `Updated point rule ${updated!.code}`,
      metadata: { ...dto },
    });

    return { ...updated, id: updated!._id.toString() };
  }

  async deletePointRule(id: string, adminId: string) {
    const existing = await this.pointRuleModel.findById(id);
    if (!existing) throw new NotFoundException('Point rule not found');

    await this.pointRuleModel.deleteOne({ _id: existing._id });
    await this.auditLogModel.create({
      userId: adminId,
      action: 'POINT_RULE_DELETED',
      entityType: 'PointRule',
      entityId: id,
      description: `Deleted point rule ${existing.code}`,
    });
    return { message: 'Point rule deleted' };
  }

  async awardPointsForPublishedPost(postId: string, adminId: string) {
    const post = await this.postModel.findById(postId).lean();
    if (!post || post.status !== PostStatus.PUBLISHED) {
      return null;
    }

    const categoryIds = (post.categoryIds || []).map((c) => c.toString());
    const activeRules = await this.pointRuleModel.find({ isActive: true }).lean();

    const categoryRule = activeRules.find(
      (r) => !r.isBonus && r.categoryId && categoryIds.includes(r.categoryId.toString()),
    );
    const typeRule = activeRules.find(
      (r) => !r.isBonus && !r.categoryId && r.contentType === post.contentType,
    );

    const basePoints =
      categoryRule?.points ??
      typeRule?.points ??
      DEFAULT_POINTS_BY_CONTENT_TYPE[post.contentType as ContentType] ??
      5;
    const baseRuleId = categoryRule?._id ?? typeRule?._id ?? null;

    const featuredRule = post.isFeatured
      ? activeRules.find((r) => r.isBonus && r.code === 'FEATURED_BONUS')
      : undefined;

    const authorIdStr = post.authorId.toString();
    const wallet = await this.getOrCreateWallet(authorIdStr);
    const baseKey = `EARNED:Post:${post._id.toString()}`;

    const existingAward = await this.pointTxModel
      .findOne({ idempotencyKey: baseKey })
      .lean();
    if (existingAward) {
      return { awarded: 0, duplicatePrevented: true };
    }

    let totalAwarded = basePoints;
    if (featuredRule && featuredRule.points > 0) {
      totalAwarded += featuredRule.points;
    }
    if (totalAwarded <= 0) {
      return { awarded: 0 };
    }

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.pointTxModel.create(
          [
            {
              walletId: wallet.id,
              authorId: post.authorId,
              type: PointTransactionType.EARNED,
              points: basePoints,
              sourceEntityType: 'Post',
              sourceEntityId: post._id.toString(),
              ruleId: baseRuleId,
              idempotencyKey: baseKey,
              description: `Points awarded for published ${post.contentType}: "${post.title}"`,
              actorId: adminId,
            },
          ],
          { session },
        );

        if (featuredRule && featuredRule.points > 0) {
          await this.pointTxModel.create(
            [
              {
                walletId: wallet.id,
                authorId: post.authorId,
                type: PointTransactionType.BONUS,
                points: featuredRule.points,
                sourceEntityType: 'Post',
                sourceEntityId: post._id.toString(),
                ruleId: featuredRule._id,
                idempotencyKey: `BONUS:Post:${post._id.toString()}:FEATURED`,
                description: `Featured content bonus for "${post.title}"`,
                actorId: adminId,
              },
            ],
            { session },
          );
        }

        await this.walletModel.updateOne(
          { _id: wallet.id },
          {
            $inc: {
              totalEarnedPoints: totalAwarded,
              availablePoints: totalAwarded,
            },
          },
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId: authorIdStr,
      actorId: adminId,
      type: NotificationType.POINTS_AWARDED,
      title: 'Points Awarded',
      body: `You earned ${totalAwarded} points for "${post.title}".`,
      entityType: 'Post',
      entityId: post._id.toString(),
      actionUrl: '/author/points',
    });

    return { awarded: totalAwarded };
  }

  async reversePointsForPost(
    postId: string,
    adminId: string,
    reason = 'Post unpublished or archived',
  ) {
    const post = await this.postModel.findById(postId).lean();
    if (!post) return null;

    const reverseKey = `REVERSED:Post:${postId}`;
    const alreadyReversed = await this.pointTxModel
      .findOne({ idempotencyKey: reverseKey })
      .lean();
    if (alreadyReversed) {
      return { reversed: 0, duplicatePrevented: true };
    }

    const earnedTxs = await this.pointTxModel
      .find({
        sourceEntityType: 'Post',
        sourceEntityId: postId,
        type: { $in: [PointTransactionType.EARNED, PointTransactionType.BONUS] },
      })
      .lean();

    const totalToReverse = earnedTxs.reduce((sum, t) => sum + t.points, 0);
    if (totalToReverse <= 0) return { reversed: 0 };

    const authorIdStr = post.authorId.toString();
    const wallet = await this.getOrCreateWallet(authorIdStr);
    const deductableAvailable = Math.min(wallet.availablePoints, totalToReverse);

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        await this.pointTxModel.create(
          [
            {
              walletId: wallet.id,
              authorId: post.authorId,
              type: PointTransactionType.REVERSED,
              points: -totalToReverse,
              sourceEntityType: 'Post',
              sourceEntityId: postId,
              idempotencyKey: reverseKey,
              description: `${reason}: "${post.title}"`,
              actorId: adminId,
            },
          ],
          { session },
        );

        await this.walletModel.updateOne(
          { _id: wallet.id },
          { $inc: { availablePoints: -deductableAvailable } },
          { session },
        );

        await this.auditLogModel.create(
          [
            {
              userId: adminId,
              action: 'POINTS_REVERSED',
              entityType: 'Post',
              entityId: postId,
              description: `Reversed ${totalToReverse} points for post "${post.title}"`,
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId: authorIdStr,
      actorId: adminId,
      type: NotificationType.POINTS_REVERSED,
      title: 'Points Reversed',
      body: `${totalToReverse} points were reversed for "${post.title}" (${reason}).`,
      entityType: 'Post',
      entityId: postId,
      actionUrl: '/author/points',
    });

    return { reversed: totalToReverse };
  }

  async convertPointsToEarnings(userId: string, dto: ConvertPointsDto) {
    const config = await this.getEarningsConfig();
    if (!config.isActive) {
      throw new BadRequestException(
        'Points-to-earnings conversion is currently disabled',
      );
    }

    if (dto.points < config.pointsPerUnit) {
      throw new BadRequestException(
        `Minimum convertible points is ${config.pointsPerUnit}`,
      );
    }

    const wallet = await this.getOrCreateWallet(userId);
    const rate = Number(config.currencyPerUnit) / config.pointsPerUnit;
    const earningsAmount = Number((dto.points * rate).toFixed(2));
    const earningsDec = toDec(earningsAmount);

    const session = await this.connection.startSession();
    let createdEarningsTx: any;

    try {
      await session.withTransaction(async () => {
        const res = await this.walletModel.updateOne(
          { _id: wallet.id, availablePoints: { $gte: dto.points } },
          {
            $inc: {
              availablePoints: -dto.points,
              redeemedPoints: dto.points,
              totalEarnings: earningsDec,
              availableEarnings: earningsDec,
            },
          },
          { session },
        );

        if (res.matchedCount === 0) {
          throw new BadRequestException('Insufficient available points');
        }

        await this.pointTxModel.create(
          [
            {
              walletId: wallet.id,
              authorId: userId,
              type: PointTransactionType.REDEEMED,
              points: -dto.points,
              sourceEntityType: 'EarningsConversion',
              sourceEntityId: config.id,
              description: `Redeemed ${dto.points} points for ${earningsAmount} ${config.currency}`,
              actorId: userId,
            },
          ],
          { session },
        );

        const [etx] = await this.earningsTxModel.create(
          [
            {
              walletId: wallet.id,
              authorId: userId,
              type: EarningsTransactionType.POINT_CONVERSION,
              amount: earningsDec,
              currency: config.currency,
              pointsConverted: dto.points,
              conversionRate: `${config.pointsPerUnit} pts = ${config.currencyPerUnit} ${config.currency}`,
              sourceEntityType: 'AuthorWallet',
              sourceEntityId: wallet.id,
              description: `Converted ${dto.points} points to ${earningsAmount} ${config.currency}`,
              actorId: userId,
            },
          ],
          { session },
        );
        createdEarningsTx = { ...etx.toJSON(), amount: toNum(etx.amount) };

        await this.auditLogModel.create(
          [
            {
              userId,
              action: 'POINTS_CONVERTED_TO_EARNINGS',
              entityType: 'EarningsTransaction',
              entityId: createdEarningsTx.id,
              description: `Converted ${dto.points} pts to ${earningsAmount} ${config.currency}`,
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId,
      type: NotificationType.EARNINGS_CREDITED,
      title: 'Earnings Credited',
      body: `${earningsAmount} ${config.currency} has been credited to your available balance.`,
      entityType: 'EarningsTransaction',
      entityId: createdEarningsTx.id,
      actionUrl: '/author/earnings',
    });

    return createdEarningsTx;
  }

  private maskAccountNumber(raw: string): { masked: string; last4: string } {
    const cleaned = raw.replace(/\s+/g, '');
    const last4 = cleaned.slice(-4);
    const masked = `${'*'.repeat(Math.max(4, cleaned.length - 4))}${last4}`;
    return { masked, last4 };
  }

  async listPaymentMethods(userId: string) {
    const rows = await this.paymentMethodModel
      .find({ authorId: userId, isActive: true })
      .sort({ isDefault: -1, createdAt: -1 })
      .lean();
    return rows.map((r) => ({ ...r, id: r._id.toString() }));
  }

  async addPaymentMethod(userId: string, dto: CreatePaymentMethodDto) {
    const { masked, last4 } = this.maskAccountNumber(dto.accountNumber);
    const session = await this.connection.startSession();
    let created: any;

    try {
      await session.withTransaction(async () => {
        if (dto.isDefault) {
          await this.paymentMethodModel.updateMany(
            { authorId: userId },
            { $set: { isDefault: false } },
            { session },
          );
        }

        const [pm] = await this.paymentMethodModel.create(
          [
            {
              authorId: userId,
              type: dto.type,
              providerName: dto.providerName.trim(),
              accountHolderName: dto.accountHolderName.trim(),
              maskedAccountNumber: masked,
              accountLast4: last4,
              branchOrRouting: dto.branchOrRouting?.trim() ?? null,
              isDefault: dto.isDefault ?? false,
            },
          ],
          { session },
        );
        created = pm.toJSON();
      });
    } finally {
      await session.endSession();
    }

    return created;
  }

  async updatePaymentMethod(
    id: string,
    userId: string,
    dto: UpdatePaymentMethodDto,
  ) {
    const pm = await this.paymentMethodModel.findById(id);
    if (!pm) throw new NotFoundException('Payment method not found');
    if (pm.authorId.toString() !== userId) {
      throw new ForbiddenException('Access denied');
    }

    const session = await this.connection.startSession();
    let updated: any;

    try {
      await session.withTransaction(async () => {
        if (dto.isDefault) {
          await this.paymentMethodModel.updateMany(
            { authorId: userId },
            { $set: { isDefault: false } },
            { session },
          );
        }
        updated = await this.paymentMethodModel
          .findByIdAndUpdate(id, { $set: dto }, { new: true, session })
          .lean();
      });
    } finally {
      await session.endSession();
    }

    return { ...updated, id: updated._id.toString() };
  }

  async requestWithdrawal(userId: string, dto: CreateWithdrawalDto) {
    const config = await this.getEarningsConfig();
    if (dto.amount < Number(config.minimumWithdrawal)) {
      throw new BadRequestException(
        `Minimum withdrawal amount is ${config.minimumWithdrawal} ${config.currency}`,
      );
    }

    const pm = await this.paymentMethodModel.findById(dto.paymentMethodId).lean();
    if (!pm || pm.authorId.toString() !== userId || !pm.isActive) {
      throw new BadRequestException('Invalid or inactive payment method');
    }

    const wallet = await this.getOrCreateWallet(userId);
    const amountDec = toDec(dto.amount);
    const negAmountDec = toDec(-dto.amount);

    const session = await this.connection.startSession();
    let createdWithdrawal: any;

    try {
      await session.withTransaction(async () => {
        const res = await this.walletModel.updateOne(
          { _id: wallet.id, availableEarnings: { $gte: amountDec } },
          {
            $inc: {
              availableEarnings: negAmountDec,
              pendingWithdrawal: amountDec,
            },
          },
          { session },
        );

        if (res.matchedCount === 0) {
          throw new BadRequestException(
            'Insufficient available balance for withdrawal',
          );
        }

        const [w] = await this.withdrawalModel.create(
          [
            {
              walletId: wallet.id,
              authorId: userId,
              paymentMethodId: pm._id,
              amount: amountDec,
              currency: config.currency,
              status: WithdrawalStatus.PENDING,
            },
          ],
          { session },
        );

        await this.earningsTxModel.create(
          [
            {
              walletId: wallet.id,
              authorId: userId,
              type: EarningsTransactionType.WITHDRAWAL_HOLD,
              amount: negAmountDec,
              currency: config.currency,
              sourceEntityType: 'WithdrawalRequest',
              sourceEntityId: w._id.toString(),
              description: `Withdrawal request hold (${dto.amount} ${config.currency})`,
              actorId: userId,
            },
          ],
          { session },
        );

        await this.auditLogModel.create(
          [
            {
              userId,
              action: 'WITHDRAWAL_REQUESTED',
              entityType: 'WithdrawalRequest',
              entityId: w._id.toString(),
              description: `Requested withdrawal of ${dto.amount} ${config.currency}`,
            },
          ],
          { session },
        );

        createdWithdrawal = {
          ...w.toJSON(),
          amount: toNum(w.amount),
          paymentMethod: { ...pm, id: pm._id.toString() },
        };
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId,
      type: NotificationType.WITHDRAWAL_SUBMITTED,
      title: 'Withdrawal Request Submitted',
      body: `Your withdrawal request of ${dto.amount} ${config.currency} is pending admin review.`,
      entityType: 'WithdrawalRequest',
      entityId: createdWithdrawal.id,
      actionUrl: '/author/withdrawals',
    });

    return createdWithdrawal;
  }

  async approveWithdrawal(withdrawalId: string, adminId: string) {
    const req = await this.withdrawalModel.findById(withdrawalId);
    if (!req) throw new NotFoundException('Withdrawal request not found');
    if (req.status !== WithdrawalStatus.PENDING) {
      throw new BadRequestException('Only PENDING withdrawals can be approved');
    }

    const session = await this.connection.startSession();
    let updated: any;
    const reqAmount = toNum(req.amount);

    try {
      await session.withTransaction(async () => {
        updated = await this.withdrawalModel
          .findByIdAndUpdate(
            withdrawalId,
            {
              $set: {
                status: WithdrawalStatus.APPROVED,
                reviewedById: adminId,
                reviewedAt: new Date(),
              },
            },
            { new: true, session },
          )
          .lean();

        await this.auditLogModel.create(
          [
            {
              userId: adminId,
              action: 'WITHDRAWAL_APPROVED',
              entityType: 'WithdrawalRequest',
              entityId: withdrawalId,
              description: `Approved withdrawal of ${reqAmount} ${req.currency}`,
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId: req.authorId.toString(),
      actorId: adminId,
      type: NotificationType.WITHDRAWAL_APPROVED,
      title: 'Withdrawal Approved',
      body: `Your withdrawal request of ${reqAmount} ${req.currency} has been approved.`,
      entityType: 'WithdrawalRequest',
      entityId: withdrawalId,
      actionUrl: '/author/withdrawals',
    });

    return { ...updated, id: updated._id.toString(), amount: toNum(updated.amount) };
  }

  async rejectWithdrawal(
    withdrawalId: string,
    adminId: string,
    rejectionReason: string,
  ) {
    const req = await this.withdrawalModel.findById(withdrawalId);
    if (!req) throw new NotFoundException('Withdrawal request not found');
    if (
      req.status !== WithdrawalStatus.PENDING &&
      req.status !== WithdrawalStatus.APPROVED
    ) {
      throw new BadRequestException(
        'Only PENDING or APPROVED withdrawals can be rejected',
      );
    }

    const reqAmount = toNum(req.amount);
    const amountDec = toDec(reqAmount);
    const negAmountDec = toDec(-reqAmount);

    const session = await this.connection.startSession();
    let updated: any;

    try {
      await session.withTransaction(async () => {
        updated = await this.withdrawalModel
          .findByIdAndUpdate(
            withdrawalId,
            {
              $set: {
                status: WithdrawalStatus.REJECTED,
                rejectionReason,
                reviewedById: adminId,
                reviewedAt: new Date(),
              },
            },
            { new: true, session },
          )
          .lean();

        await this.walletModel.updateOne(
          { _id: req.walletId },
          {
            $inc: {
              pendingWithdrawal: negAmountDec,
              availableEarnings: amountDec,
            },
          },
          { session },
        );

        await this.earningsTxModel.create(
          [
            {
              walletId: req.walletId,
              authorId: req.authorId,
              type: EarningsTransactionType.WITHDRAWAL_RELEASE,
              amount: amountDec,
              currency: req.currency,
              sourceEntityType: 'WithdrawalRequest',
              sourceEntityId: withdrawalId,
              description: `Withdrawal rejected and balance released: ${rejectionReason}`,
              actorId: adminId,
            },
          ],
          { session },
        );

        await this.auditLogModel.create(
          [
            {
              userId: adminId,
              action: 'WITHDRAWAL_REJECTED',
              entityType: 'WithdrawalRequest',
              entityId: withdrawalId,
              description: `Rejected withdrawal: ${rejectionReason}`,
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId: req.authorId.toString(),
      actorId: adminId,
      type: NotificationType.WITHDRAWAL_REJECTED,
      title: 'Withdrawal Rejected',
      body: `Your withdrawal of ${reqAmount} ${req.currency} was rejected: ${rejectionReason}`,
      entityType: 'WithdrawalRequest',
      entityId: withdrawalId,
      actionUrl: '/author/withdrawals',
    });

    return { ...updated, id: updated._id.toString(), amount: toNum(updated.amount) };
  }

  async markWithdrawalPaid(
    withdrawalId: string,
    adminId: string,
    paymentReference: string,
  ) {
    const req = await this.withdrawalModel.findById(withdrawalId);
    if (!req) throw new NotFoundException('Withdrawal request not found');
    if (
      req.status !== WithdrawalStatus.APPROVED &&
      req.status !== WithdrawalStatus.PROCESSING
    ) {
      throw new BadRequestException(
        'Only APPROVED or PROCESSING withdrawals can be marked paid',
      );
    }

    const reqAmount = toNum(req.amount);
    const negAmountDec = toDec(-reqAmount);

    const session = await this.connection.startSession();
    let updated: any;

    try {
      await session.withTransaction(async () => {
        updated = await this.withdrawalModel
          .findByIdAndUpdate(
            withdrawalId,
            {
              $set: {
                status: WithdrawalStatus.PAID,
                paymentReference,
                paidAt: new Date(),
                reviewedById: adminId,
                reviewedAt: new Date(),
              },
            },
            { new: true, session },
          )
          .lean();

        await this.walletModel.updateOne(
          { _id: req.walletId },
          { $inc: { pendingWithdrawal: negAmountDec } },
          { session },
        );

        await this.earningsTxModel.create(
          [
            {
              walletId: req.walletId,
              authorId: req.authorId,
              type: EarningsTransactionType.WITHDRAWAL_PAID,
              amount: negAmountDec,
              currency: req.currency,
              sourceEntityType: 'WithdrawalRequest',
              sourceEntityId: withdrawalId,
              description: `Withdrawal paid (Ref: ${paymentReference})`,
              actorId: adminId,
            },
          ],
          { session },
        );

        await this.auditLogModel.create(
          [
            {
              userId: adminId,
              action: 'WITHDRAWAL_PAID',
              entityType: 'WithdrawalRequest',
              entityId: withdrawalId,
              description: `Marked withdrawal paid (Ref: ${paymentReference})`,
            },
          ],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }

    await this.notifications.create({
      userId: req.authorId.toString(),
      actorId: adminId,
      type: NotificationType.WITHDRAWAL_PAID,
      title: 'Withdrawal Paid',
      body: `Your withdrawal of ${reqAmount} ${req.currency} has been paid (Ref: ${paymentReference}).`,
      entityType: 'WithdrawalRequest',
      entityId: withdrawalId,
      actionUrl: '/author/withdrawals',
    });

    return { ...updated, id: updated._id.toString(), amount: toNum(updated.amount) };
  }

  async getAuthorPointTransactions(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.pointTxModel
        .find({ authorId: userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.pointTxModel.countDocuments({ authorId: userId }),
    ]);
    return {
      items: items.map((i) => ({ ...i, id: i._id.toString() })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getAuthorEarningsTransactions(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.earningsTxModel
        .find({ authorId: userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.earningsTxModel.countDocuments({ authorId: userId }),
    ]);
    return {
      items: items.map((i) => ({
        ...i,
        id: i._id.toString(),
        amount: toNum(i.amount),
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getAuthorWithdrawals(userId: string) {
    const rows = await this.withdrawalModel
      .find({ authorId: userId })
      .populate('paymentMethodId')
      .sort({ createdAt: -1 })
      .lean();
    return rows.map((r: any) => ({
      ...r,
      id: r._id.toString(),
      amount: toNum(r.amount),
      paymentMethod: r.paymentMethodId?._id
        ? { ...r.paymentMethodId, id: r.paymentMethodId._id.toString() }
        : null,
    }));
  }

  async adminListWallets() {
    const wallets = await this.walletModel
      .find()
      .populate('userId', 'email')
      .sort({ totalEarnedPoints: -1 })
      .lean();

    const userIds = wallets
      .map((w: any) => w.userId?._id ?? w.userId)
      .filter(Boolean);
    const profiles = await this.authorProfileModel
      .find({ userId: { $in: userIds } })
      .select('userId displayName authorType status')
      .lean();
    const profileMap = new Map(profiles.map((p) => [p.userId.toString(), p]));

    return wallets.map((w: any) => {
      const uid = w.userId?._id ? w.userId._id.toString() : String(w.userId);
      const ap = profileMap.get(uid);
      return {
        ...this.formatWallet(w),
        user: w.userId?._id
          ? {
              id: uid,
              email: w.userId.email,
              authorProfile: ap
                ? {
                    displayName: ap.displayName,
                    authorType: ap.authorType,
                    status: ap.status,
                  }
                : null,
            }
          : null,
      };
    });
  }

  async adminListWithdrawals(status?: WithdrawalStatus) {
    const rows = await this.withdrawalModel
      .find(status ? { status } : {})
      .populate('authorId', 'email')
      .populate('paymentMethodId')
      .sort({ createdAt: -1 })
      .lean();

    return rows.map((r: any) => ({
      ...r,
      id: r._id.toString(),
      amount: toNum(r.amount),
      author: r.authorId?._id
        ? { id: r.authorId._id.toString(), email: r.authorId.email }
        : null,
      paymentMethod: r.paymentMethodId?._id
        ? { ...r.paymentMethodId, id: r.paymentMethodId._id.toString() }
        : null,
    }));
  }

  async adminGetEarningsReports() {
    const [wallets, paidDocs, pendingDocs] = await Promise.all([
      this.adminListWallets(),
      this.withdrawalModel
        .find({ status: WithdrawalStatus.PAID })
        .select('amount')
        .lean(),
      this.withdrawalModel
        .find({
          status: { $in: [WithdrawalStatus.PENDING, WithdrawalStatus.APPROVED] },
        })
        .select('amount')
        .lean(),
    ]);

    const totalPaidWithdrawals = paidDocs.reduce(
      (sum, d) => sum + toNum(d.amount),
      0,
    );
    const totalPendingWithdrawals = pendingDocs.reduce(
      (sum, d) => sum + toNum(d.amount),
      0,
    );

    return {
      totalAuthorsWithWallets: wallets.length,
      totalPaidWithdrawals,
      paidWithdrawalsCount: paidDocs.length,
      totalPendingWithdrawals,
      pendingWithdrawalsCount: pendingDocs.length,
      wallets,
    };
  }
}
