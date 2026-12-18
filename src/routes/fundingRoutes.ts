import { Router, Request, Response } from 'express';
import { db } from '../config/db';

const router = Router();

/**
 * GET /api/funding/stats
 * Returns funding statistics for the dashboard
 */
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const role = (req as any).user.role;
    const fundingCollection = db.collection('funding');

    let filter: any = {};

    if (role !== 'admin') {
      // Non-admins only see their own funding
      filter.userId = userId;
    }

    const allFunding = await fundingCollection.find(filter).toArray();

    const total = allFunding.reduce((sum, f) => sum + f.amount, 0);
    const currencyVal = allFunding.length > 0 ? allFunding[0].currency : 'BDT';
    const totalContributors = new Set(allFunding.map(f => f.userId)).size;

    res.json({
      success: true,
      data: {
        total,
        totalContributors,
        currency: currencyVal,
        transactions: allFunding.length,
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
router.get('/transactions', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const role = (req as any).user.role;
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