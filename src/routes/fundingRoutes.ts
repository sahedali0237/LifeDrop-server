import { Router, Request, Response } from 'express';
import { db } from '../config/db';
import { authMiddleware } from '../middleware/auth';
import { blockedCheck } from '../middleware/blocked';

const router = Router();

/**
 * GET /api/funding/stats
 * Returns funding statistics for the dashboard
 * Requires JWT authentication. Non-admins see only their own funding.
 */
router.get('/stats', authMiddleware, blockedCheck, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
      return;
    }
    const userId = user.id;
    const role = user.role;
    const fundingCollection = db.collection('funding');

    let filter: any = { paymentStatus: 'paid' };

    if (role !== 'admin') {
      // Non-admins only see their own funding
      filter.userId = userId;
    }

    const paidFunding = await fundingCollection.find(filter).toArray();

    // Sum paid funding per currency so BDT and USD stay separate
    // (consistent with /api/dashboard/stats and /api/dashboard/overview).
    const toFiniteAmount = (value: unknown): number => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const fundingTotals: Record<string, number> = {};
    for (const f of paidFunding) {
      const cur = f.currency || 'BDT';
      fundingTotals[cur] = (fundingTotals[cur] ?? 0) + toFiniteAmount(f.amount);
    }

    const totalContributors = new Set(paidFunding.map(f => f.userId)).size;

    res.json({
      success: true,
      data: {
        total: fundingTotals['BDT'] ?? 0,
        totalContributors,
        currency: 'BDT',
        totalFundingBDT: fundingTotals['BDT'] ?? 0,
        totalFundingUSD: fundingTotals['USD'] ?? 0,
        transactions: paidFunding.length,
      },
    });
  } catch (error) {
    console.error('[Funding] Error fetching funding stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch funding statistics',
    });
  }
});

/**
 * GET /api/funding/transactions
 * Returns all funding transactions (for admin) or user's transactions
 */
router.get('/transactions', authMiddleware, blockedCheck, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user) {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
      return;
    }
    const userId = user.id;
    const role = user.role;
    const fundingCollection = db.collection('funding');

    let filter: any = {};

    if (role !== 'admin') {
      filter.userId = userId;
    }

    const allFunding = await fundingCollection.find(filter).sort({ createdAt: -1 }).toArray();

    res.json({
      success: true,
      data: {
        transactions: allFunding.map(f => ({
          _id: f._id.toString(),
          userId: f.userId,
          userName: f.userName,
          amount: f.amount,
          currency: f.currency,
          paymentProvider: f.paymentProvider,
          transactionId: f.transactionId,
          paymentStatus: f.paymentStatus,
          createdAt: f.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error('[Funding] Error fetching transactions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch funding transactions',
    });
  }
});

export { router as fundingRoutes };