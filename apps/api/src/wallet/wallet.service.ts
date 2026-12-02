import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  ContentType,
  EarningsTransactionType,
  NotificationType,
  PointTransactionType,
  PostStatus,
  WithdrawalStatus,
} from '../generated/prisma/enums.js';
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

@Injectable()
export class WalletService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Wallet & Config Helpers ────────────────────────────────────────────────

  async getOrCreateWallet(userId: string) {
    const existing = await this.prisma.authorWallet.findUnique({ where: { userId } });
    if (existing) return existing;

    const config = await this.getEarningsConfig();
    return this.prisma.authorWallet.create({
      data: {
        userId,
        currency: config.currency,
      },
    });
  }

  async getEarningsConfig() {
    const active = await this.prisma.earningsConfig.findFirst({
      where: { isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (active) return active;

    return this.prisma.earningsConfig.create({
      data: {
        pointsPerUnit: 10,
        currencyPerUnit: 50,
        currency: 'BDT',
        minimumWithdrawal: 500,
        isActive: true,
      },
    });
  }

  async updateEarningsConfig(dto: UpdateEarningsConfigDto, adminId: string) {
    const existing = await this.prisma.earningsConfig.findFirst({
      where: { isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    const updated = existing
      ? await this.prisma.earningsConfig.update({
          where: { id: existing.id },
          data: {
            pointsPerUnit: dto.pointsPerUnit,
            currencyPerUnit: dto.currencyPerUnit,
            currency: dto.currency.toUpperCase(),
            minimumWithdrawal: dto.minimumWithdrawal,
            isActive: dto.isActive ?? true,
            updatedById: adminId,
          },
        })
      : await this.prisma.earningsConfig.create({
          data: {
            pointsPerUnit: dto.pointsPerUnit,
            currencyPerUnit: dto.currencyPerUnit,
            currency: dto.currency.toUpperCase(),
            minimumWithdrawal: dto.minimumWithdrawal,
            isActive: dto.isActive ?? true,
            updatedById: adminId,
          },
        });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'EARNINGS_CONFIG_UPDATED',
        entityType: 'EarningsConfig',
        entityId: updated.id,
        description: `Updated conversion rate: ${dto.pointsPerUnit} pts = ${dto.currencyPerUnit} ${dto.currency}`,
        metadata: { ...dto },
      },
    });

    return updated;
  }

  // ─── Points Rule Engine ─────────────────────────────────────────────────────

  async listPointRules() {
    return this.prisma.pointRule.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async createPointRule(dto: CreatePointRuleDto, adminId: string) {
    const rule = await this.prisma.pointRule.create({
      data: {
        name: dto.name,
        code: dto.code.toUpperCase(),
        contentType: dto.contentType,
        categoryId: dto.categoryId,
        points: dto.points,
        isBonus: dto.isBonus ?? false,
        isActive: dto.isActive ?? true,
        reverseOnUnpublish: dto.reverseOnUnpublish ?? true,
        description: dto.description,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'POINT_RULE_CREATED',
        entityType: 'PointRule',
        entityId: rule.id,
        description: `Created point rule ${rule.code} (${rule.points} pts)`,
      },
    });

    return rule;
  }

  async updatePointRule(id: string, dto: UpdatePointRuleDto, adminId: string) {
    const existing = await this.prisma.pointRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Point rule not found');

    const updated = await this.prisma.pointRule.update({
      where: { id },
      data: dto,
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'POINT_RULE_UPDATED',
        entityType: 'PointRule',
        entityId: id,
        description: `Updated point rule ${updated.code}`,
        metadata: { ...dto },
      },
    });

    return updated;
  }

  async deletePointRule(id: string, adminId: string) {
    const existing = await this.prisma.pointRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Point rule not found');

    await this.prisma.pointRule.delete({ where: { id } });
    await this.prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'POINT_RULE_DELETED',
        entityType: 'PointRule',
        entityId: id,
        description: `Deleted point rule ${existing.code}`,
      },
    });
    return { message: 'Point rule deleted' };
  }

  async awardPointsForPublishedPost(postId: string, adminId: string) {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      include: { postCategories: { select: { categoryId: true } } },
    });
    if (!post || post.status !== PostStatus.PUBLISHED) {
      return null;
    }

    const categoryIds = post.postCategories.map((pc) => pc.categoryId);
    const activeRules = await this.prisma.pointRule.findMany({
      where: { isActive: true },
    });

    // Determine base rule: category-specific rule > contentType rule > default table
    const categoryRule = activeRules.find(
      (r) => !r.isBonus && r.categoryId && categoryIds.includes(r.categoryId),
    );
    const typeRule = activeRules.find(
      (r) => !r.isBonus && !r.categoryId && r.contentType === post.contentType,
    );

    const basePoints =
      categoryRule?.points ??
      typeRule?.points ??
      DEFAULT_POINTS_BY_CONTENT_TYPE[post.contentType as ContentType] ??
      5;
    const baseRuleId = categoryRule?.id ?? typeRule?.id ?? null;

    // Featured bonus if configured
    const featuredRule = post.isFeatured
      ? activeRules.find((r) => r.isBonus && r.code === 'FEATURED_BONUS')
      : undefined;

    const wallet = await this.getOrCreateWallet(post.authorId);
    const baseKey = `EARNED:Post:${post.id}`;

    // Prevent duplicate point award for the same post
    const existingAward = await this.prisma.pointTransaction.findUnique({
      where: { idempotencyKey: baseKey },
    });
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

    await this.prisma.$transaction(async (tx) => {
      await tx.pointTransaction.create({
        data: {
          walletId: wallet.id,
          authorId: post.authorId,
          type: PointTransactionType.EARNED,
          points: basePoints,
          sourceEntityType: 'Post',
          sourceEntityId: post.id,
          ruleId: baseRuleId,
          idempotencyKey: baseKey,
          description: `Points awarded for published ${post.contentType}: "${post.title}"`,
          actorId: adminId,
        },
      });

      if (featuredRule && featuredRule.points > 0) {
        await tx.pointTransaction.create({
          data: {
            walletId: wallet.id,
            authorId: post.authorId,
            type: PointTransactionType.BONUS,
            points: featuredRule.points,
            sourceEntityType: 'Post',
            sourceEntityId: post.id,
            ruleId: featuredRule.id,
            idempotencyKey: `BONUS:Post:${post.id}:FEATURED`,
            description: `Featured content bonus for "${post.title}"`,
            actorId: adminId,
          },
        });
      }

      await tx.authorWallet.update({
        where: { id: wallet.id },
        data: {
          totalEarnedPoints: { increment: totalAwarded },
          availablePoints: { increment: totalAwarded },
        },
      });
    });

    await this.notifications.create({
      userId: post.authorId,
      actorId: adminId,
      type: NotificationType.POINTS_AWARDED,
      title: 'Points Awarded',
      body: `You earned ${totalAwarded} points for "${post.title}".`,
      entityType: 'Post',
      entityId: post.id,
      actionUrl: '/author/points',
    });

    return { awarded: totalAwarded };
  }

  async reversePointsForPost(postId: string, adminId: string, reason = 'Post unpublished or archived') {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post) return null;

    const reverseKey = `REVERSED:Post:${postId}`;
    const alreadyReversed = await this.prisma.pointTransaction.findUnique({
      where: { idempotencyKey: reverseKey },
    });
    if (alreadyReversed) {
      return { reversed: 0, duplicatePrevented: true };
    }

    const earnedTxs = await this.prisma.pointTransaction.findMany({
      where: {
        sourceEntityType: 'Post',
        sourceEntityId: postId,
        type: { in: [PointTransactionType.EARNED, PointTransactionType.BONUS] },
      },
    });

    const totalToReverse = earnedTxs.reduce((sum, t) => sum + t.points, 0);
    if (totalToReverse <= 0) return { reversed: 0 };

    const wallet = await this.getOrCreateWallet(post.authorId);
    const deductableAvailable = Math.min(wallet.availablePoints, totalToReverse);

    await this.prisma.$transaction(async (tx) => {
      await tx.pointTransaction.create({
        data: {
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
      });

      await tx.authorWallet.update({
        where: { id: wallet.id },
        data: {
          availablePoints: { decrement: deductableAvailable },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'POINTS_REVERSED',
          entityType: 'Post',
          entityId: postId,
          description: `Reversed ${totalToReverse} points for post "${post.title}"`,
        },
      });
    });

    await this.notifications.create({
      userId: post.authorId,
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

  // ─── Earnings Conversion ────────────────────────────────────────────────────

  async convertPointsToEarnings(userId: string, dto: ConvertPointsDto) {
    const config = await this.getEarningsConfig();
    if (!config.isActive) {
      throw new BadRequestException('Points-to-earnings conversion is currently disabled');
    }

    if (dto.points < config.pointsPerUnit) {
      throw new BadRequestException(
        `Minimum convertible points is ${config.pointsPerUnit}`,
      );
    }

    const wallet = await this.getOrCreateWallet(userId);
    const rate = Number(config.currencyPerUnit) / config.pointsPerUnit;
    const earningsAmount = Number((dto.points * rate).toFixed(2));

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional update prevents concurrent double-spending of points
      const updated = await tx.authorWallet.updateMany({
        where: {
          id: wallet.id,
          availablePoints: { gte: dto.points },
        },
        data: {
          availablePoints: { decrement: dto.points },
          redeemedPoints: { increment: dto.points },
          totalEarnings: { increment: earningsAmount },
          availableEarnings: { increment: earningsAmount },
        },
      });

      if (updated.count === 0) {
        throw new BadRequestException('Insufficient available points');
      }

      await tx.pointTransaction.create({
        data: {
          walletId: wallet.id,
          authorId: userId,
          type: PointTransactionType.REDEEMED,
          points: -dto.points,
          sourceEntityType: 'EarningsConversion',
          sourceEntityId: config.id,
          description: `Redeemed ${dto.points} points for ${earningsAmount} ${config.currency}`,
          actorId: userId,
        },
      });

      const earningsTx = await tx.earningsTransaction.create({
        data: {
          walletId: wallet.id,
          authorId: userId,
          type: EarningsTransactionType.POINT_CONVERSION,
          amount: earningsAmount,
          currency: config.currency,
          pointsConverted: dto.points,
          conversionRate: `${config.pointsPerUnit} pts = ${config.currencyPerUnit} ${config.currency}`,
          sourceEntityType: 'AuthorWallet',
          sourceEntityId: wallet.id,
          description: `Converted ${dto.points} points to ${earningsAmount} ${config.currency}`,
          actorId: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'POINTS_CONVERTED_TO_EARNINGS',
          entityType: 'EarningsTransaction',
          entityId: earningsTx.id,
          description: `Converted ${dto.points} pts to ${earningsAmount} ${config.currency}`,
        },
      });

      return earningsTx;
    });

    await this.notifications.create({
      userId,
      type: NotificationType.EARNINGS_CREDITED,
      title: 'Earnings Credited',
      body: `${earningsAmount} ${config.currency} has been credited to your available balance.`,
      entityType: 'EarningsTransaction',
      entityId: result.id,
      actionUrl: '/author/earnings',
    });

    return result;
  }

  // ─── Payment Methods (Masked) ───────────────────────────────────────────────

  private maskAccountNumber(raw: string): { masked: string; last4: string } {
    const cleaned = raw.replace(/\s+/g, '');
    const last4 = cleaned.slice(-4);
    const masked = `${'*'.repeat(Math.max(4, cleaned.length - 4))}${last4}`;
    return { masked, last4 };
  }

  async listPaymentMethods(userId: string) {
    return this.prisma.authorPaymentMethod.findMany({
      where: { authorId: userId, isActive: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async addPaymentMethod(userId: string, dto: CreatePaymentMethodDto) {
    const { masked, last4 } = this.maskAccountNumber(dto.accountNumber);

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.authorPaymentMethod.updateMany({
          where: { authorId: userId },
          data: { isDefault: false },
        });
      }

      return tx.authorPaymentMethod.create({
        data: {
          authorId: userId,
          type: dto.type,
          providerName: dto.providerName.trim(),
          accountHolderName: dto.accountHolderName.trim(),
          maskedAccountNumber: masked,
          accountLast4: last4,
          branchOrRouting: dto.branchOrRouting?.trim(),
          isDefault: dto.isDefault ?? false,
        },
      });
    });
  }

  async updatePaymentMethod(id: string, userId: string, dto: UpdatePaymentMethodDto) {
    const pm = await this.prisma.authorPaymentMethod.findUnique({ where: { id } });
    if (!pm) throw new NotFoundException('Payment method not found');
    if (pm.authorId !== userId) throw new ForbiddenException('Access denied');

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.authorPaymentMethod.updateMany({
          where: { authorId: userId },
          data: { isDefault: false },
        });
      }
      return tx.authorPaymentMethod.update({
        where: { id },
        data: dto,
      });
    });
  }

  // ─── Withdrawals (Author & Admin) ───────────────────────────────────────────

  async requestWithdrawal(userId: string, dto: CreateWithdrawalDto) {
    const config = await this.getEarningsConfig();
    if (dto.amount < Number(config.minimumWithdrawal)) {
      throw new BadRequestException(
        `Minimum withdrawal amount is ${config.minimumWithdrawal} ${config.currency}`,
      );
    }

    const pm = await this.prisma.authorPaymentMethod.findUnique({
      where: { id: dto.paymentMethodId },
    });
    if (!pm || pm.authorId !== userId || !pm.isActive) {
      throw new BadRequestException('Invalid or inactive payment method');
    }

    const wallet = await this.getOrCreateWallet(userId);

    const withdrawal = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional balance deduction prevents concurrent double-withdrawal
      const updated = await tx.authorWallet.updateMany({
        where: {
          id: wallet.id,
          availableEarnings: { gte: dto.amount },
        },
        data: {
          availableEarnings: { decrement: dto.amount },
          pendingWithdrawal: { increment: dto.amount },
        },
      });

      if (updated.count === 0) {
        throw new BadRequestException('Insufficient available balance for withdrawal');
      }

      const created = await tx.withdrawalRequest.create({
        data: {
          walletId: wallet.id,
          authorId: userId,
          paymentMethodId: pm.id,
          amount: dto.amount,
          currency: config.currency,
          status: WithdrawalStatus.PENDING,
        },
        include: { paymentMethod: true },
      });

      await tx.earningsTransaction.create({
        data: {
          walletId: wallet.id,
          authorId: userId,
          type: EarningsTransactionType.WITHDRAWAL_HOLD,
          amount: -dto.amount,
          currency: config.currency,
          sourceEntityType: 'WithdrawalRequest',
          sourceEntityId: created.id,
          description: `Withdrawal request hold (${dto.amount} ${config.currency})`,
          actorId: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          action: 'WITHDRAWAL_REQUESTED',
          entityType: 'WithdrawalRequest',
          entityId: created.id,
          description: `Requested withdrawal of ${dto.amount} ${config.currency}`,
        },
      });

      return created;
    });

    await this.notifications.create({
      userId,
      type: NotificationType.WITHDRAWAL_SUBMITTED,
      title: 'Withdrawal Request Submitted',
      body: `Your withdrawal request of ${dto.amount} ${config.currency} is pending admin review.`,
      entityType: 'WithdrawalRequest',
      entityId: withdrawal.id,
      actionUrl: '/author/withdrawals',
    });

    return withdrawal;
  }

  async approveWithdrawal(withdrawalId: string, adminId: string) {
    const req = await this.prisma.withdrawalRequest.findUnique({ where: { id: withdrawalId } });
    if (!req) throw new NotFoundException('Withdrawal request not found');
    if (req.status !== WithdrawalStatus.PENDING) {
      throw new BadRequestException('Only PENDING withdrawals can be approved');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const w = await tx.withdrawalRequest.update({
        where: { id: withdrawalId },
        data: {
          status: WithdrawalStatus.APPROVED,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'WITHDRAWAL_APPROVED',
          entityType: 'WithdrawalRequest',
          entityId: withdrawalId,
          description: `Approved withdrawal of ${req.amount} ${req.currency}`,
        },
      });

      return w;
    });

    await this.notifications.create({
      userId: req.authorId,
      actorId: adminId,
      type: NotificationType.WITHDRAWAL_APPROVED,
      title: 'Withdrawal Approved',
      body: `Your withdrawal request of ${req.amount} ${req.currency} has been approved.`,
      entityType: 'WithdrawalRequest',
      entityId: withdrawalId,
      actionUrl: '/author/withdrawals',
    });

    return updated;
  }

  async rejectWithdrawal(withdrawalId: string, adminId: string, rejectionReason: string) {
    const req = await this.prisma.withdrawalRequest.findUnique({ where: { id: withdrawalId } });
    if (!req) throw new NotFoundException('Withdrawal request not found');
    if (req.status !== WithdrawalStatus.PENDING && req.status !== WithdrawalStatus.APPROVED) {
      throw new BadRequestException('Only PENDING or APPROVED withdrawals can be rejected');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const w = await tx.withdrawalRequest.update({
        where: { id: withdrawalId },
        data: {
          status: WithdrawalStatus.REJECTED,
          rejectionReason,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });

      await tx.authorWallet.update({
        where: { id: req.walletId },
        data: {
          pendingWithdrawal: { decrement: req.amount },
          availableEarnings: { increment: req.amount },
        },
      });

      await tx.earningsTransaction.create({
        data: {
          walletId: req.walletId,
          authorId: req.authorId,
          type: EarningsTransactionType.WITHDRAWAL_RELEASE,
          amount: req.amount,
          currency: req.currency,
          sourceEntityType: 'WithdrawalRequest',
          sourceEntityId: withdrawalId,
          description: `Withdrawal rejected and balance released: ${rejectionReason}`,
          actorId: adminId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'WITHDRAWAL_REJECTED',
          entityType: 'WithdrawalRequest',
          entityId: withdrawalId,
          description: `Rejected withdrawal: ${rejectionReason}`,
        },
      });

      return w;
    });

    await this.notifications.create({
      userId: req.authorId,
      actorId: adminId,
      type: NotificationType.WITHDRAWAL_REJECTED,
      title: 'Withdrawal Rejected',
      body: `Your withdrawal of ${req.amount} ${req.currency} was rejected: ${rejectionReason}`,
      entityType: 'WithdrawalRequest',
      entityId: withdrawalId,
      actionUrl: '/author/withdrawals',
    });

    return updated;
  }

  async markWithdrawalPaid(withdrawalId: string, adminId: string, paymentReference: string) {
    const req = await this.prisma.withdrawalRequest.findUnique({ where: { id: withdrawalId } });
    if (!req) throw new NotFoundException('Withdrawal request not found');
    if (req.status !== WithdrawalStatus.APPROVED && req.status !== WithdrawalStatus.PROCESSING) {
      throw new BadRequestException('Only APPROVED or PROCESSING withdrawals can be marked paid');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const w = await tx.withdrawalRequest.update({
        where: { id: withdrawalId },
        data: {
          status: WithdrawalStatus.PAID,
          paymentReference,
          paidAt: new Date(),
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });

      await tx.authorWallet.update({
        where: { id: req.walletId },
        data: {
          pendingWithdrawal: { decrement: req.amount },
        },
      });

      await tx.earningsTransaction.create({
        data: {
          walletId: req.walletId,
          authorId: req.authorId,
          type: EarningsTransactionType.WITHDRAWAL_PAID,
          amount: -req.amount,
          currency: req.currency,
          sourceEntityType: 'WithdrawalRequest',
          sourceEntityId: withdrawalId,
          description: `Withdrawal paid (Ref: ${paymentReference})`,
          actorId: adminId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'WITHDRAWAL_PAID',
          entityType: 'WithdrawalRequest',
          entityId: withdrawalId,
          description: `Marked withdrawal paid (Ref: ${paymentReference})`,
        },
      });

      return w;
    });

    await this.notifications.create({
      userId: req.authorId,
      actorId: adminId,
      type: NotificationType.WITHDRAWAL_PAID,
      title: 'Withdrawal Paid',
      body: `Your withdrawal of ${req.amount} ${req.currency} has been paid (Ref: ${paymentReference}).`,
      entityType: 'WithdrawalRequest',
      entityId: withdrawalId,
      actionUrl: '/author/withdrawals',
    });

    return updated;
  }

  // ─── Queries (Author & Admin) ───────────────────────────────────────────────

  async getAuthorPointTransactions(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.pointTransaction.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.pointTransaction.count({ where: { authorId: userId } }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getAuthorEarningsTransactions(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.earningsTransaction.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.earningsTransaction.count({ where: { authorId: userId } }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getAuthorWithdrawals(userId: string) {
    return this.prisma.withdrawalRequest.findMany({
      where: { authorId: userId },
      include: { paymentMethod: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminListWallets() {
    return this.prisma.authorWallet.findMany({
      include: {
        user: {
          select: {
            id: true,
            email: true,
            authorProfile: { select: { displayName: true, authorType: true, status: true } },
          },
        },
      },
      orderBy: { totalEarnedPoints: 'desc' },
    });
  }

  async adminListWithdrawals(status?: WithdrawalStatus) {
    return this.prisma.withdrawalRequest.findMany({
      where: status ? { status } : {},
      include: {
        author: { select: { id: true, email: true } },
        paymentMethod: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminGetEarningsReports() {
    const [wallets, paidAgg, pendingAgg] = await Promise.all([
      this.adminListWallets(),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: WithdrawalStatus.PAID },
        _sum: { amount: true },
        _count: { id: true },
      }),
      this.prisma.withdrawalRequest.aggregate({
        where: { status: { in: [WithdrawalStatus.PENDING, WithdrawalStatus.APPROVED] } },
        _sum: { amount: true },
        _count: { id: true },
      }),
    ]);

    return {
      totalAuthorsWithWallets: wallets.length,
      totalPaidWithdrawals: paidAgg._sum.amount ?? 0,
      paidWithdrawalsCount: paidAgg._count.id,
      totalPendingWithdrawals: pendingAgg._sum.amount ?? 0,
      pendingWithdrawalsCount: pendingAgg._count.id,
      wallets,
    };
  }
}
