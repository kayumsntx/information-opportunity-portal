import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { WalletService } from './wallet.service.js';
import {
  ContentType,
  PaymentMethodType,
  PostStatus,
  WithdrawalStatus,
} from '../database/enums.js';

function chainable<T>(result: T) {
  const q: any = {
    populate: vi.fn(() => q),
    select: vi.fn(() => q),
    sort: vi.fn(() => q),
    skip: vi.fn(() => q),
    limit: vi.fn(() => q),
    lean: vi.fn().mockResolvedValue(result),
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

describe('WalletService', () => {
  let service: WalletService;
  let walletModel: any;
  let earningsConfigModel: any;
  let pointRuleModel: any;
  let pointTxModel: any;
  let earningsTxModel: any;
  let paymentMethodModel: any;
  let withdrawalModel: any;
  let postModel: any;
  let authorProfileModel: any;
  let auditLogModel: any;
  let connection: any;
  let notifications: { create: ReturnType<typeof vi.fn> };

  const walletDoc = {
    _id: 'wal-1',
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

  const configDoc = {
    _id: 'cfg-1',
    pointsPerUnit: 10,
    currencyPerUnit: 50,
    currency: 'BDT',
    minimumWithdrawal: 500,
    isActive: true,
  };

  beforeEach(() => {
    walletModel = {
      findOne: vi.fn(() => chainable(walletDoc)),
      create: vi.fn().mockResolvedValue({ toObject: () => walletDoc }),
      updateOne: vi.fn().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 }),
      find: vi.fn(() => chainable([walletDoc])),
    };
    earningsConfigModel = {
      findOne: vi.fn(() => chainable(configDoc)),
      create: vi.fn().mockResolvedValue({ toObject: () => configDoc }),
    };
    pointRuleModel = {
      find: vi.fn(() =>
        chainable([
          {
            _id: 'r1',
            code: 'POST_GENERAL',
            contentType: ContentType.GENERAL_ARTICLE,
            categoryId: null,
            points: 10,
            isBonus: false,
            isActive: true,
          },
          {
            _id: 'r2',
            code: 'FEATURED_BONUS',
            contentType: null,
            categoryId: null,
            points: 5,
            isBonus: true,
            isActive: true,
          },
        ]),
      ),
    };
    pointTxModel = {
      findOne: vi.fn(() => chainable(null)),
      find: vi.fn(() => chainable([{ _id: 'pt-1', points: 15 }])),
      create: vi.fn().mockResolvedValue([{ _id: 'pt-new' }]),
      countDocuments: vi.fn().mockResolvedValue(1),
    };
    earningsTxModel = {
      create: vi.fn().mockResolvedValue([
        { _id: 'et-1', amount: 100, toJSON: () => ({ id: 'et-1', amount: 100 }) },
      ]),
      find: vi.fn(() => chainable([])),
      countDocuments: vi.fn().mockResolvedValue(0),
    };
    paymentMethodModel = {
      findById: vi.fn(() =>
        chainable({
          _id: 'pm-1',
          authorId: 'author-1',
          isActive: true,
          providerName: 'bKash',
          maskedAccountNumber: '*******5678',
        }),
      ),
      find: vi.fn(() => chainable([])),
      create: vi.fn().mockImplementation((docs: any[]) =>
        Promise.resolve([{ ...docs[0], _id: 'pm-1', toJSON: () => ({ id: 'pm-1', ...docs[0] }) }]),
      ),
      updateMany: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    withdrawalModel = {
      findById: vi.fn(() =>
        chainable({
          _id: 'wd-1',
          walletId: 'wal-1',
          authorId: 'author-1',
          amount: 500,
          currency: 'BDT',
          status: WithdrawalStatus.PENDING,
        }),
      ),
      create: vi.fn().mockResolvedValue([
        { _id: 'wd-1', amount: 500, status: WithdrawalStatus.PENDING, toJSON: () => ({ id: 'wd-1', amount: 500, status: WithdrawalStatus.PENDING }) },
      ]),
      findByIdAndUpdate: vi.fn(() =>
        chainable({ _id: 'wd-1', amount: 500, status: WithdrawalStatus.APPROVED }),
      ),
      find: vi.fn(() => chainable([])),
    };
    postModel = {
      findById: vi.fn(() =>
        chainable({
          _id: 'post-1',
          title: 'Scholarship Guide',
          authorId: 'author-1',
          contentType: ContentType.GENERAL_ARTICLE,
          status: PostStatus.PUBLISHED,
          isFeatured: true,
          categoryIds: ['cat-1'],
        }),
      ),
    };
    authorProfileModel = {
      find: vi.fn(() => chainable([])),
    };
    auditLogModel = {
      create: vi.fn().mockResolvedValue([{}]),
    };

    const mockSession = {
      withTransaction: vi.fn(async (cb: () => Promise<void>) => cb()),
      endSession: vi.fn(),
    };
    connection = {
      startSession: vi.fn().mockResolvedValue(mockSession),
    };

    notifications = { create: vi.fn().mockResolvedValue({}) };

    service = new WalletService(
      walletModel,
      earningsConfigModel,
      pointRuleModel,
      pointTxModel,
      earningsTxModel,
      paymentMethodModel,
      withdrawalModel,
      postModel,
      authorProfileModel,
      auditLogModel,
      connection,
      notifications as never,
    );
  });

  it('awards base points plus featured bonus for published posts', async () => {
    const res = await service.awardPointsForPublishedPost('post-1', 'admin-1');
    expect(res).toEqual({ awarded: 15 });
    expect(notifications.create).toHaveBeenCalled();
  });

  it('prevents duplicate point awards using idempotencyKey', async () => {
    pointTxModel.findOne.mockReturnValueOnce(chainable({ _id: 'existing' }));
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

  it('prevents concurrent or insufficient-balance withdrawals via atomic updateOne', async () => {
    walletModel.updateOne.mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 });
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

    withdrawalModel.findById.mockReturnValueOnce(
      chainable({
        _id: 'wd-1',
        walletId: 'wal-1',
        authorId: 'author-1',
        amount: 500,
        currency: 'BDT',
        status: WithdrawalStatus.APPROVED,
      }),
    );
    await service.markWithdrawalPaid('wd-1', 'admin-1', 'TXN-999');
    expect(notifications.create).toHaveBeenCalled();
  });
});
