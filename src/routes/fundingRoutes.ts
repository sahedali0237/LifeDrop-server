import { Router, Request, Response } from 'express';
import { db, mongoose } from '../config/db.js';
import Donation from '../models/Donation.js';
import { getExchangeRateBdtUsd } from '../config/stripe.js';
import { authMiddleware } from '../middleware/auth.js';
import { blockedCheck } from '../middleware/blocked.js';

const { ObjectId } = mongoose.Types;

const router = Router();

/**
 * GET /api/funding/stats
 * Returns funding statistics for the dashboard
 * Requires JWT authentication. Non-admins see only their own funding.
 * Aggregates from the Donation model (status: "paid") so that totals
 * are consistent with the Stripe payment flow and include BDT/USD conversion.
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

    // Build filter: only paid donations. Non-admins filter by userId.
    const filter: any = { status: 'paid' };
    if (role !== 'admin') {
      filter.userId = new ObjectId(userId);
    }

    const donations = await Donation.find(filter)
      .lean()
      .select('amountMinor currency userId');

    // Sum paid funding per currency so BDT and USD stay separate.
    const toFiniteAmount = (value: unknown): number => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const fundingTotals: Record<string, number> = {};
    let bdtTotalMinor = 0; // sum of amountMinor for BDT donations
    let usdTotalMinor = 0; // sum of amountMinor for USD donations
    const donorIds = new Set<string>();

    for (const d of donations) {
      const cur = d.currency || 'usd';
      const amount = toFiniteAmount(d.amountMinor);
      donorIds.add(d.userId?.toString() ?? '');

      if (cur === 'BDT' || cur === 'bdT' || cur === 'BDT') {
        bdtTotalMinor += amount;
        // Also track in fundingTotals for backward compatibility
        fundingTotals[cur] = (fundingTotals[cur] ?? 0) + amount;
      } else {
        // Default to USD-like currencies
        usdTotalMinor += amount;
        fundingTotals[cur] = (fundingTotals[cur] ?? 0) + amount;
      }
    }

    const totalContributors = donorIds.size;
    const exchangeRate = getExchangeRateBdtUsd(); // BDT per 1 USD

    // Convert BDT total to USD: amountMinor (poisha) / (rate * 100)
    // e.g. if rate=110 (1 USD = 110 BDT), then 1000 poisha (10 BDT) → 10/110 USD
    const bdtTotalBDT = toFiniteAmount(bdtTotalMinor / 100);
    const bdtTotalUsd = toFiniteAmount(bdtTotalMinor / (exchangeRate * 100));
    const usdTotalUsd = toFiniteAmount(usdTotalMinor / 100);
    const totalFundingUSD = bdtTotalUsd + usdTotalUsd;

    res.json({
      success: true,
      data: {
        total: bdtTotalBDT,
        totalContributors,
        currency: 'BDT',
        totalFundingBDT: bdtTotalBDT,
        totalFundingUSD: totalFundingUSD,
        transactions: donations.length,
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