import { Router, Request, Response } from 'express';
import { db } from '../config/db';
import { USER_ROLES } from '../utils/constants';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * GET /api/dashboard/donor-summary
 * Returns donor's personal summary: total requests, in progress, completed
 * Requires JWT authentication via Authorization: Bearer <token>
 */
router.get('/donor-summary', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const requestsCollection = db.collection('donation_requests');

    const [total, inprogress, done] = await Promise.all([
      requestsCollection.countDocuments({ requesterId: userId }),
      requestsCollection.countDocuments({ requesterId: userId, status: 'inprogress' }),
      requestsCollection.countDocuments({ requesterId: userId, status: 'done' }),
    ]);

    // Get latest 3 requests sorted by createdAt descending
    const latestRequests = await requestsCollection
      .find({ requesterId: userId })
      .sort({ createdAt: -1 })
      .limit(3)
      .toArray();

    res.json({
      success: true,
      data: {
        total,
        inprogress,
        done,
        requests: latestRequests.map(req => ({
          _id: req._id.toString(),
          requesterId: req.requesterId,
          requesterName: req.requesterName,
          requesterEmail: req.requesterEmail,
          recipientName: req.recipientName,
          recipientDistrict: req.recipientDistrict,
          recipientUpazila: req.recipientUpazila,
          hospitalName: req.hospitalName,
          fullAddress: req.fullAddress,
          bloodGroup: req.bloodGroup,
          donationDate: req.donationDate,
          donationTime: req.donationTime,
          requestMessage: req.requestMessage,
          status: req.status,
          donorId: req.donorId,
          donorName: req.donorName,
          donorEmail: req.donorEmail,
          createdAt: req.createdAt,
          updatedAt: req.updatedAt,
        })),
      },
    });
  } catch (error) {
    console.error('[Dashboard] Error fetching donor summary:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch donor summary',
    });
  }
});

/**
 * GET /api/dashboard/all-requests
 * Returns all donation requests (for volunteers and admins)
 * Supports filtering by status, bloodGroup, district, upazila
 * Requires JWT authentication via Authorization: Bearer <token>
 */
router.get('/all-requests', authMiddleware, async (req: Request, res: Response) => {
  try {
    const role = (req as any).user.role;

    let filter: any = {};

    if (role === 'volunteer' || role === 'admin') {
      // Volunteers and admins can see all requests
    }
    // donors would see only their own, but that's handled by the donor-summary endpoint

    // Apply filters from query parameters
    const { status, bloodGroup, district, upazila } = req.query;
    if (status) filter.status = status as string;
    if (bloodGroup) filter.bloodGroup = bloodGroup as string;
    if (district) filter['recipientDistrict'] = district as string;
    if (upazila) filter['recipientUpazila'] = upazila as string;

    const requestsCollection = db.collection('donation_requests');

    const [total, items] = await Promise.all([
      requestsCollection.countDocuments(filter),
      requestsCollection
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray(),
    ]);

    res.json({
      success: true,
      data: {
        total,
        requests: items.map(req => ({
          _id: req._id.toString(),
          requesterId: req.requesterId,
          requesterName: req.requesterName,
          requesterEmail: req.requesterEmail,
          recipientName: req.recipientName,
          recipientDistrict: req.recipientDistrict,
          recipientUpazila: req.recipientUpazila,
          hospitalName: req.hospitalName,
          fullAddress: req.fullAddress,
          bloodGroup: req.bloodGroup,
          donationDate: req.donationDate,
          donationTime: req.donationTime,
          requestMessage: req.requestMessage,
          status: req.status,
          donorId: req.donorId,
          donorName: req.donorName,
          donorEmail: req.donorEmail,
          createdAt: req.createdAt,
          updatedAt: req.updatedAt,
        })),
      },
    });
  } catch (error) {
    console.error('[Dashboard] Error fetching all requests:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch donation requests',
    });
  }
});

/**
 * GET /api/dashboard/all-users
 * Returns all users (for admin only)
 * Requires JWT authentication via Authorization: Bearer <token>
 */
router.get('/all-users', authMiddleware, async (req: Request, res: Response) => {
  try {
    const role = (req as any).user.role;
    if (role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions: admin role required',
      });
    }

    const usersCollection = db.collection('user');
    const users = await usersCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    const publicUsers = users.map(user => ({
      _id: user._id.toString(),
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      bloodGroup: user.bloodGroup,
      district: user.district,
      upazila: user.upazila,
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
    }));

    res.json({
      success: true,
      data: {
        total: publicUsers.length,
        users: publicUsers,
      },
    });
  } catch (error) {
    console.error('[Dashboard] Error fetching all users:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users',
    });
  }
});

/**
 * GET /api/dashboard/funding
 * Returns funding statistics
 * Requires JWT authentication via Authorization: Bearer <token>
 */
router.get('/funding', authMiddleware, async (req: Request, res: Response) => {
  try {
    const role = (req as any).user.role;
    const fundingCollection = db.collection('funding');

    let filter: any = {};

    if (role !== 'admin') {
      // Non-admins only see their own funding
      filter.userId = (req as any).user.id;
    }

    const [totalAmount, totalContributors, currency] = await Promise.all([
      fundingCollection.countDocuments(filter),
      fundingCollection.countDocuments(filter),
    ]);

    // Get all funding documents to compute actual sum
    const allFunding = await fundingCollection.find(filter).toArray();

    const total = allFunding.reduce((sum, f) => sum + f.amount, 0);
    const currencyVal = allFunding.length > 0 ? allFunding[0].currency : 'BDT';

    res.json({
      success: true,
      data: {
        total,
        totalContributors: totalContributors,
        currency: currencyVal,
        transactions: allFunding.length,
      },
    });
  } catch (error) {
    console.error('[Dashboard] Error fetching funding stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch funding statistics',
    });
  }
});

export { router as dashboardRoutes };