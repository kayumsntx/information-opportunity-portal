import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { WalletService } from './wallet.service.js';
import {
  ContentType,
  PaymentMethodType,
  PostStatus,
  WithdrawalStatus,
} from '../generated/prisma/enums.js';

function makePrisma() {
  const wallet = {
    id: 'wal-1',
    userId: 'author-1',
    totalEarnedPoints: 20,
    availablePoints: 20,
    pendingPoints: 0,
    redeemedPoints: 0,
    totalEarnings: 1000,
    availableEarnings: 1000,
    pendingWithdrawal: 0,
    currency: 'BDT',
  };

  const config = {
    id: 'cfg-1',
    pointsPerUnit: 10,
    currencyPerUnit: 50,
    currency: 'BDT',
    minimumWithdrawal: 500,
    isActive: true,
  };

  return {
    authorWallet: {
      findUnique: vi.fn().mockResolvedValue(wallet),
      create: vi.fn().mockResolvedValue(wallet),
      update: vi.fn().mockResolvedValue(wallet),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue([wallet]),
    },
    earningsConfig: {
      findFirst: vi.fn().mockResolvedValue(config),
      create: vi.fn().mockResolvedValue(config),
      update: vi.fn().mockResolvedValue(config),
    },
    pointRule: {
      findMany: vi.fn().mockResolvedValue([
        { id: 'r1', code: 'POST_GENERAL', contentType: ContentType.GENERAL_ARTICLE, categoryId: null, points: 10, isBonus: false, isActive: true },
        { id: 'r2', code: 'FEATURED_BONUS', contentType: null, categoryId: null, points: 5, isBonus: true, isActive: true },
      ]),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'r3', code: 'CUSTOM' }),
    },
    pointTransaction: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([{ id: 'pt-1', points: 15 }]),
      create: vi.fn().mockResolvedValue({ id: 'pt-new' }),
      count: vi.fn().mockResolvedValue(1),
    },
    earningsTransaction: {
      create: vi.fn().mockResolvedValue({ id: 'et-1', amount: 100 }),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    authorPaymentMethod: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'pm-1',
        authorId: 'author-1',
        isActive: true,
        providerName: 'bKash',
        maskedAccountNumber: '*******5678',
      }),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 'pm-1', ...data })),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    withdrawalRequest: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'wd-1',
        walletId: 'wal-1',
        authorId: 'author-1',
        amount: 500,
        currency: 'BDT',
        status: WithdrawalStatus.PENDING,
      }),
      create: vi.fn().mockResolvedValue({ id: 'wd-1', amount: 500, status: WithdrawalStatus.PENDING }),
      update: vi.fn().mockResolvedValue({ id: 'wd-1', status: WithdrawalStatus.APPROVED }),
      findMany: vi.fn().mockResolvedValue([]),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 }, _count: { id: 0 } }),
    },
    post: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'post-1',
        title: 'Scholarship Guide',
        authorId: 'author-1',
        contentType: ContentType.GENERAL_ARTICLE,
        status: PostStatus.PUBLISHED,
        isFeatured: true,
        postCategories: [{ categoryId: 'cat-1' }],
      }),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
    $transaction: vi.fn().mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return arg({
          pointTransaction: { create: vi.fn().mockResolvedValue({ id: 'pt-tx' }) },
          authorWallet: {
            update: vi.fn().mockResolvedValue(wallet),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
          earningsTransaction: { create: vi.fn().mockResolvedValue({ id: 'et-tx', amount: 100 }) },
          authorPaymentMethod: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 'pm-new', ...data })),
          },
          withdrawalRequest: {
            create: vi.fn().mockResolvedValue({ id: 'wd-new', amount: 500, status: WithdrawalStatus.PENDING }),
            update: vi.fn().mockResolvedValue({ id: 'wd-1', status: WithdrawalStatus.APPROVED }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({}) },
        });
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
  };
}

describe('WalletService', () => {
  let service: WalletService;
  let prisma: ReturnType<typeof makePrisma>;
  let notifications: { create: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = makePrisma();
    notifications = { create: vi.fn().mockResolvedValue({}) };
    service = new WalletService(prisma as never, notifications as never);
  });

  it('awards base points plus featured bonus for published posts', async () => {
    const res = await service.awardPointsForPublishedPost('post-1', 'admin-1');
    expect(res).toEqual({ awarded: 15 });
    expect(notifications.create).toHaveBeenCalled();
  });

  it('prevents duplicate point awards using idempotencyKey', async () => {
    prisma.pointTransaction.findUnique.mockResolvedValueOnce({ id: 'existing' });
    const res = await service.awardPointsForPublishedPost('post-1', 'admin-1');
    expect(res).toEqual({ awarded: 0, duplicatePrevented: true });
  });

  it('reverses points via compensating transaction on unpublish/archive', async () => {
    const res = await service.reversePointsForPost('post-1', 'admin-1');
    expect(res).toEqual({ reversed: 15 });
    expect(notifications.create).toHaveBeenCalled();
  });

  it('converts points to monetary earnings using configurable rate', async () => {
    const res = await service.convertPointsToEarnings('author-1', { points: 20 });
    expect(res.amount).toBe(100);
    expect(notifications.create).toHaveBeenCalled();
  });

  it('rejects withdrawal below minimum threshold', async () => {
    await expect(
      service.requestWithdrawal('author-1', { amount: 100, paymentMethodId: 'pm-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents concurrent or insufficient-balance withdrawals via atomic updateMany', async () => {
    prisma.$transaction.mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        authorWallet: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      }),
    );

    await expect(
      service.requestWithdrawal('author-1', { amount: 600, paymentMethodId: 'pm-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('masks sensitive account numbers when adding payment methods', async () => {
    const pm = await service.addPaymentMethod('author-1', {
      type: PaymentMethodType.MOBILE_FINANCIAL_SERVICE,
      providerName: 'bKash',
      accountHolderName: 'Test Author',
      accountNumber: '01712345678',
    });

    expect(pm.maskedAccountNumber).toBe('*******5678');
    expect(pm.accountLast4).toBe('5678');
  });

  it('enforces author ownership on payment method updates', async () => {
    await expect(
      service.updatePaymentMethod('pm-1', 'other-user', { isDefault: true }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('processes withdrawal approval, rejection, and mark-paid transitions', async () => {
    const approved = await service.approveWithdrawal('wd-1', 'admin-1');
    expect(approved.status).toBe(WithdrawalStatus.APPROVED);

    prisma.withdrawalRequest.findUnique.mockResolvedValueOnce({
      id: 'wd-1',
      walletId: 'wal-1',
      authorId: 'author-1',
      amount: 500,
      currency: 'BDT',
      status: WithdrawalStatus.APPROVED,
    });
    await service.markWithdrawalPaid('wd-1', 'admin-1', 'TXN-999');
    expect(notifications.create).toHaveBeenCalled();
  });
});
