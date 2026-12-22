import { Router, Request, Response } from 'express';
import { db, mongoose } from '../config/db';
import Donation from '../models/Donation';
import { USER_ROLES, USER_STATUS, REQUEST_STATUS, canTransitionRequestStatus } from '../utils/constants';
import { authMiddleware } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { blockedCheck } from '../middleware/blocked';
import { HTTP } from '../utils/constants';
import { getExchangeRateBdtUsd } from '../config/stripe';

const router = Router();

/** Guard for endpoints available to any authenticated, non-blocked user. */
const requireAuth = [authMiddleware, blockedCheck];

const VALID_USER_ROLES = Object.values(USER_ROLES) as string[];
const VALID_USER_STATUSES = Object.values(USER_STATUS) as string[];
const VALID_REQUEST_STATUSES = Object.values(REQUEST_STATUS) as string[];
const VALID_BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** Fields an admin may edit on any donation request. Status is handled separately. */
const EDITABLE_REQUEST_FIELDS = [
  'recipientName',
  'recipientDistrict',
  'recipientUpazila',
  'hospitalName',
  'bloodGroup',
  'donationDate',
  'donationTime',
  'requestMessage',
  'fullAddress',
  'contactNumber',
] as const;

const toObjectId = (value: unknown): mongoose.Types.ObjectId | null => {
  if (typeof value !== 'string' || !mongoose.Types.ObjectId.isValid(value)) {
    return null;
  }
  return new mongoose.Types.ObjectId(value);
};

/** Normalize an unknown funding amount to a finite number; anything else counts as 0. */
const toFiniteAmount = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePositiveInt = (value: unknown, fallback: number, max: number): number => {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
};

const mapRequest = (req: any) => ({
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
  contactNumber: req.contactNumber,
  createdAt: req.createdAt,
  updatedAt: req.updatedAt,
});

const getRequestId = (req: Request, res: Response): mongoose.Types.ObjectId | null => {
  const objectId = toObjectId(req.params.id);
  if (!objectId) {
    res.status(HTTP.BAD_REQUEST).json({
      success: false,
      message: 'Invalid request ID format',
    });
    return null;
  }
  return objectId;
};

const buildRequestFilter = (query: Request['query']): Record<string, any> => {
  const filter: Record<string, any> = {};
  const { status, bloodGroup, district, upazila, search } = query;

  if (typeof status === 'string' && VALID_REQUEST_STATUSES.includes(status)) {
    filter.status = status;
  }
  if (typeof bloodGroup === 'string' && VALID_BLOOD_GROUPS.includes(bloodGroup)) {
    filter.bloodGroup = bloodGroup;
  }
  if (typeof district === 'string' && district.trim()) {
    filter.recipientDistrict = { $regex: escapeRegex(district.trim()), $options: 'i' };
  }
  if (typeof upazila === 'string' && upazila.trim()) {
    filter.recipientUpazila = { $regex: escapeRegex(upazila.trim()), $options: 'i' };
  }
  if (typeof search === 'string' && search.trim()) {
    const regex = { $regex: escapeRegex(search.trim()), $options: 'i' };
    filter.$or = [
      { recipientName: regex },
      { recipientDistrict: regex },
      { recipientUpazila: regex },
      { hospitalName: regex },
      { requesterName: regex },
      { requesterEmail: regex },
      { bloodGroup: regex },
    ];
  }

  return filter;
};

/**
 * GET /api/dashboard/stats
 * Shared dashboard home statistics for admin and volunteer roles.
 * RBAC: admin, volunteer
 * Aggregates from the Donation model (status: "paid") so that totals
 * are consistent with the Stripe payment flow and include BDT/USD conversion.
 */
router.get(
  '/stats',
  ...authorize(['admin', 'volunteer']),
  async (_req: Request, res: Response) => {
    try {
      const fundingCollection = db.collection('funding');
      const requestsCollection = db.collection('donation_requests');

      // Paid donations from the Donation model, consistent with the Stripe
      // payment flow. Admins see all; volunteers see only their own donations.
      const filter: any = { status: 'paid' };
      const user = (_req as any).user;
      const reqUser = user as any;
      if (reqUser && reqUser.role !== 'admin') {
        filter.userId = new mongoose.Types.ObjectId(reqUser.id);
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
      let bdtTotalMinor = 0;
      let usdTotalMinor = 0;
      const donorIds = new Set<string>();

      for (const d of donations) {
        const cur = d.currency || 'usd';
        const amount = toFiniteAmount(d.amountMinor);
        if (d.userId) donorIds.add(d.userId.toString());

        if (cur === 'BDT' || cur === 'bdT' || cur === 'BDT') {
          bdtTotalMinor += amount;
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
      const bdtTotalBDT = toFiniteAmount(bdtTotalMinor / 100);
      const bdtTotalUsd = toFiniteAmount(bdtTotalMinor / (exchangeRate * 100));
      const usdTotalUsd = toFiniteAmount(usdTotalMinor / 100);
      const totalFundingUSD = bdtTotalUsd + usdTotalUsd;

      const totalRequests = await requestsCollection.countDocuments({});

      res.json({
        success: true,
        data: {
          totalDonors: donorIds.size,
          totalFundingBDT: bdtTotalBDT,
          totalFundingUSD: totalFundingUSD,
          totalRequests,
        },
      });
    } catch (error) {
      console.error('[Dashboard] Error fetching stats:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch dashboard statistics',
      });
    }
  },
);

/**
 * GET /api/dashboard/all-requests
 * Legacy-compatible global requests endpoint (kept for existing pages).
 * RBAC: admin, volunteer — donors must never read global requests.
 */
router.get(
  '/all-requests',
  ...authorize(['admin', 'volunteer']),
  async (req: Request, res: Response) => {
    try {
      const requestsCollection = db.collection('donation_requests');
      const filter = buildRequestFilter(req.query);

      const [total, items] = await Promise.all([
        requestsCollection.countDocuments(filter),
        requestsCollection.find(filter).sort({ createdAt: -1 }).limit(20).toArray(),
      ]);

      res.json({
        success: true,
        data: {
          total,
          requests: items.map(mapRequest),
        },
      });
    } catch (error) {
      console.error('[Dashboard] Error fetching all requests:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch donation requests',
      });
    }
  },
);

/**
 * GET /api/dashboard/all-blood-donation-request
 * Returns ALL users' donation requests with search, filters and pagination.
 * RBAC: admin, volunteer
 */
router.get(
  '/all-blood-donation-request',
  ...authorize(['admin', 'volunteer']),
  async (req: Request, res: Response) => {
    try {
      const requestsCollection = db.collection('donation_requests');
      const filter = buildRequestFilter(req.query);
      const limit = parsePositiveInt(req.query.limit, 10, 100);
      const page = parsePositiveInt(req.query.page, 1, 100000);
      const skip = (page - 1) * limit;

      const [total, items, statusCounts] = await Promise.all([
        requestsCollection.countDocuments(filter),
        requestsCollection
          .find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .toArray(),
        requestsCollection
          .aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
          .toArray(),
      ]);

      const counts: Record<string, number> = {};
      statusCounts.forEach((item: any) => {
        counts[item._id as string] = item.count;
      });

      res.json({
        success: true,
        data: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
          statusCounts: counts,
          requests: items.map(mapRequest),
        },
      });
    } catch (error) {
      console.error('[Dashboard] Error fetching all donation requests:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch donation requests',
      });
    }
  },
);

/**
 * PATCH /api/dashboard/donation-requests/:id/status
 * Update only the status of any donation request.
 * RBAC: admin, volunteer
 */
router.patch(
  '/donation-requests/:id/status',
  ...authorize(['admin', 'volunteer']),
  async (req: Request, res: Response) => {
    const objectId = getRequestId(req, res);
    if (!objectId) return;

    const status = req.body?.status;
    if (typeof status !== 'string' || !VALID_REQUEST_STATUSES.includes(status)) {
      res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Valid status is required' });
      return;
    }

    try {
      const requestsCollection = db.collection('donation_requests');
      const existing = await requestsCollection.findOne({ _id: objectId });
      if (!existing) {
        res.status(HTTP.NOT_FOUND).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      // Enforce the status workflow: pending → inprogress → done,
      // cancellation allowed from pending/inprogress. done/canceled are terminal.
      if (!canTransitionRequestStatus(existing.status, status)) {
        res.status(HTTP.BAD_REQUEST).json({
          success: false,
          message: `Invalid status transition: ${existing.status} → ${status}. Allowed: pending → inprogress/canceled, inprogress → done/canceled.`,
        });
        return;
      }

      // Atomic update guarded by the current status so concurrent writers
      // cannot bypass the transition check.
      const result = await requestsCollection.updateOne(
        { _id: objectId, status: existing.status },
        { $set: { status, updatedAt: new Date() } },
      );

      if (result.matchedCount === 0) {
        res.status(HTTP.BAD_REQUEST).json({
          success: false,
          message: 'Request status changed concurrently; transition no longer valid',
        });
        return;
      }

      const updated = await requestsCollection.findOne({ _id: objectId });
      res.json({
        success: true,
        data: updated ? mapRequest(updated) : undefined,
        message: 'Request status updated successfully',
      });
    } catch (error) {
      console.error('[Dashboard] Error updating donation status:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update request status',
      });
    }
  },
);

/**
 * PATCH /api/dashboard/donation-requests/:id
 * Admin edits any donation request's details.
 * RBAC: admin only
 */
router.patch(
  '/donation-requests/:id',
  ...authorize(['admin']),
  async (req: Request, res: Response) => {
    const objectId = getRequestId(req, res);
    if (!objectId) return;

    try {
      const requestsCollection = db.collection('donation_requests');
      const existing = await requestsCollection.findOne({ _id: objectId });
      if (!existing) {
        res.status(HTTP.NOT_FOUND).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      const updates: Record<string, unknown> = {};
      for (const field of EDITABLE_REQUEST_FIELDS) {
        if (req.body?.[field] !== undefined) {
          updates[field] = req.body[field];
        }
      }

      if (typeof updates.recipientName === 'string' && !updates.recipientName.trim()) {
        res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Recipient name cannot be empty' });
        return;
      }
      if (typeof updates.recipientDistrict === 'string' && !updates.recipientDistrict.trim()) {
        res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'District cannot be empty' });
        return;
      }
      if (typeof updates.recipientUpazila === 'string' && !updates.recipientUpazila.trim()) {
        res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Upazila cannot be empty' });
        return;
      }
      if (typeof updates.hospitalName === 'string' && !updates.hospitalName.trim()) {
        res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Hospital name cannot be empty' });
        return;
      }
      if (typeof updates.bloodGroup === 'string' && !VALID_BLOOD_GROUPS.includes(updates.bloodGroup)) {
        res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Invalid blood group' });
        return;
      }
      if (updates.donationDate !== undefined) {
        const parsedDate = new Date(updates.donationDate as string);
        if (Number.isNaN(parsedDate.getTime())) {
          res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Invalid donation date' });
          return;
        }
        updates.donationDate = parsedDate;
      }
      if (typeof updates.contactNumber === 'string' && updates.contactNumber.trim()) {
        const contactRegex = /^(?:\+88)?01[3-9][0-9]{8}$/;
        if (!contactRegex.test(updates.contactNumber)) {
          res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Invalid contact number format' });
          return;
        }
      }

      if (Object.keys(updates).length === 0) {
        res.status(HTTP.BAD_REQUEST).json({
          success: false,
          message: 'No valid fields provided for update',
        });
        return;
      }

      updates.updatedAt = new Date();
      await requestsCollection.updateOne({ _id: objectId }, { $set: updates });
      const updated = await requestsCollection.findOne({ _id: objectId });

      res.json({
        success: true,
        data: updated ? mapRequest(updated) : undefined,
        message: 'Request updated successfully',
      });
    } catch (error) {
      console.error('[Dashboard] Error updating request:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update request',
      });
    }
  },
);

/**
 * DELETE /api/dashboard/donation-requests/:id
 * Admin deletes (soft-cancels) any donation request.
 * RBAC: admin only
 */
router.delete(
  '/donation-requests/:id',
  ...authorize(['admin']),
  async (req: Request, res: Response) => {
    const objectId = getRequestId(req, res);
    if (!objectId) return;

    try {
      const requestsCollection = db.collection('donation_requests');
      const existing = await requestsCollection.findOne({ _id: objectId });
      if (!existing) {
        res.status(HTTP.NOT_FOUND).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      // Only pending/inprogress requests can be canceled; done/canceled are terminal.
      if (!canTransitionRequestStatus(existing.status, REQUEST_STATUS.CANCELED)) {
        res.status(HTTP.BAD_REQUEST).json({
          success: false,
          message: `Request is already ${existing.status} and can no longer be canceled`,
        });
        return;
      }

      // Atomic update guarded by the current status.
      const result = await requestsCollection.updateOne(
        { _id: objectId, status: existing.status },
        { $set: { status: REQUEST_STATUS.CANCELED, updatedAt: new Date() } },
      );

      if (result.matchedCount === 0) {
        res.status(HTTP.BAD_REQUEST).json({
          success: false,
          message: 'Request status changed concurrently; cancel is no longer valid',
        });
        return;
      }

      res.json({
        success: true,
        message: 'Request deleted successfully',
      });
    } catch (error) {
      console.error('[Dashboard] Error deleting request:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to delete request',
      });
    }
  },
);

/**
 * GET /api/dashboard/all-users
 * Returns all users with search, status filter and pagination.
 * RBAC: admin only
 */
router.get(
  '/all-users',
  ...authorize(['admin']),
  async (req: Request, res: Response) => {
    try {
      const usersCollection = db.collection('user');
      const { search, status } = req.query;
      const limit = parsePositiveInt(req.query.limit, 10, 100);
      const page = parsePositiveInt(req.query.page, 1, 100000);
      const skip = (page - 1) * limit;

      const filter: Record<string, any> = {};
      if (typeof status === 'string' && VALID_USER_STATUSES.includes(status)) {
        filter.status = status;
      }
      if (typeof search === 'string' && search.trim()) {
        const regex = { $regex: escapeRegex(search.trim()), $options: 'i' };
        filter.$or = [{ name: regex }, { email: regex }];
      }

      const [total, users] = await Promise.all([
        usersCollection.countDocuments(filter),
        usersCollection
          .find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .toArray(),
      ]);

      const publicUsers = users.map((user) => ({
        _id: user._id.toString(),
        name: user.name,
        email: user.email,
        avatar: user.avatar ?? user.image,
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
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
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
  },
);

/**
 * PATCH /api/dashboard/users/:id/status
 * Block or unblock a user account.
 * RBAC: admin only. Admins cannot block themselves.
 */
router.patch(
  '/users/:id/status',
  ...authorize(['admin']),
  async (req: Request, res: Response) => {
    const objectId = toObjectId(req.params.id);
    if (!objectId) {
      res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Invalid user ID format' });
      return;
    }
    const status = req.body?.status;
    if (typeof status !== 'string' || !VALID_USER_STATUSES.includes(status)) {
      res.status(HTTP.BAD_REQUEST).json({
        success: false,
        message: 'Valid status (active or blocked) is required',
      });
      return;
    }

    const actingUser = (req as any).user;
    if (objectId.toString() === actingUser.id) {
      res.status(HTTP.FORBIDDEN).json({
        success: false,
        message: 'You cannot change your own account status',
      });
      return;
    }

    try {
      const usersCollection = db.collection('user');
      const target = await usersCollection.findOne({ _id: objectId });
      if (!target) {
        res.status(HTTP.NOT_FOUND).json({ success: false, message: 'User not found' });
        return;
      }

      await usersCollection.updateOne(
        { _id: objectId },
        { $set: { status, updatedAt: new Date() } },
      );

      res.json({
        success: true,
        data: {
          _id: objectId.toString(),
          status,
        },
        message: status === USER_STATUS.BLOCKED ? 'User blocked successfully' : 'User unblocked successfully',
      });
    } catch (error) {
      console.error('[Dashboard] Error updating user status:', error);
      res.status(500).json({ success: false, message: 'Failed to update user status' });
    }
  },
);

/**
 * PATCH /api/dashboard/users/:id/role
 * Promote a donor to volunteer, or a donor/volunteer to admin.
 * RBAC: admin only. Admins cannot change their own role.
 */
router.patch(
  '/users/:id/role',
  ...authorize(['admin']),
  async (req: Request, res: Response) => {
    const objectId = toObjectId(req.params.id);
    if (!objectId) {
      res.status(HTTP.BAD_REQUEST).json({ success: false, message: 'Invalid user ID format' });
      return;
    }
    const role = req.body?.role;
    if (typeof role !== 'string' || !['volunteer', 'admin'].includes(role)) {
      res.status(HTTP.BAD_REQUEST).json({
        success: false,
        message: 'Valid role (volunteer or admin) is required',
      });
      return;
    }

    const actingUser = (req as any).user;
    if (objectId.toString() === actingUser.id) {
      res.status(HTTP.FORBIDDEN).json({
        success: false,
        message: 'You cannot change your own role',
      });
      return;
    }

    try {
      const usersCollection = db.collection('user');
      const target = await usersCollection.findOne({ _id: objectId });
      if (!target) {
        res.status(HTTP.NOT_FOUND).json({ success: false, message: 'User not found' });
        return;
      }

      const currentRole = target.role ?? USER_ROLES.DONOR;
      const isPromotion =
        (currentRole === USER_ROLES.DONOR && role === USER_ROLES.VOLUNTEER) ||
        ((currentRole === USER_ROLES.DONOR || currentRole === USER_ROLES.VOLUNTEER) &&
          role === USER_ROLES.ADMIN);

      if (!isPromotion) {
        res.status(HTTP.BAD_REQUEST).json({
          success: false,
          message: `Cannot change role from ${currentRole} to ${role}`,
        });
        return;
      }

      await usersCollection.updateOne(
        { _id: objectId },
        { $set: { role, updatedAt: new Date() } },
      );

      res.json({
        success: true,
        data: {
          _id: objectId.toString(),
          role,
        },
        message: `User promoted to ${role} successfully`,
      });
    } catch (error) {
      console.error('[Dashboard] Error updating user role:', error);
      res.status(500).json({ success: false, message: 'Failed to update user role' });
    }
  },
);

/**
 * GET /api/dashboard/donor-summary
 * Returns the authenticated donor's personal summary.
 */
router.get('/donor-summary', ...requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const requestsCollection = db.collection('donation_requests');

    const [total, inprogress, done] = await Promise.all([
      requestsCollection.countDocuments({ requesterId: userId }),
      requestsCollection.countDocuments({ requesterId: userId, status: 'inprogress' }),
      requestsCollection.countDocuments({ requesterId: userId, status: 'done' }),
    ]);

    const latestRequests = await requestsCollection
      .find({ requesterId: userId })
      .sort({ createdAt: -1 })
      .toArray();

    res.json({
      success: true,
      data: {
        total,
        inprogress,
        done,
        requests: latestRequests.map(mapRequest),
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
 * GET /api/dashboard/overview
 * Returns overview statistics for admin and volunteer roles.
 * RBAC: admin or volunteer
 */
interface OverviewData {
  totals: {
    totalRequests: number;
    statusCounts: Record<string, number>;
  };
  weeklyCounts: Array<{
    dayOfWeek: string;
    count: number;
    date: string;
  }>;
  totalFundingBDT: number;
  totalFundingUSD: number;
}

router.get(
  '/overview',
  ...authorize(['admin', 'volunteer']),
  async (_req: Request, res: Response) => {
    try {
      const overviewCollection = db.collection('donation_requests');
      const fundingCollection = db.collection('funding');

      const [total, statusCounts] = await Promise.all([
        overviewCollection.countDocuments({}),
        overviewCollection
          .aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
          .toArray(),
      ]);

      const statusCountsMap: Record<string, number> = {};
      statusCounts.forEach((item: any) => {
        statusCountsMap[item._id as string] = item.count;
      });

      const allRequests = await overviewCollection.find({}).sort({ createdAt: 1 }).toArray();
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const dayCounts: Record<string, number> = {};
      const weekStartDates: Record<string, Set<string>> = {};

      allRequests.forEach((req: any) => {
        if (!req.createdAt) return;
        const date = req.createdAt instanceof Date ? req.createdAt : new Date(req.createdAt);
        const dhakaMs = date.getTime() + 6 * 60 * 60 * 1000;
        const dhakaDate = new Date(dhakaMs);
        const dayIndex = dhakaDate.getDay();
        const dayName = dayNames[dayIndex];
        dayCounts[dayName] = (dayCounts[dayName] || 0) + 1;

        const mondayOffset = dayIndex === 0 ? -6 : dayIndex - 1;
        const mondayDate = new Date(dhakaMs);
        mondayDate.setDate(mondayDate.getDate() + mondayOffset);
        const mondayISO = mondayDate.toISOString().split('T')[0];

        if (!weekStartDates[dayName]) {
          weekStartDates[dayName] = new Set<string>();
        }
        weekStartDates[dayName].add(mondayISO);
      });

      const sortedDayOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const weeklyCounts: OverviewData['weeklyCounts'] = [];

      sortedDayOrder.forEach((day) => {
        const count = dayCounts[day] || 0;
        const mondaySet = weekStartDates[day];
        const date = mondaySet ? Array.from(mondaySet)[0] : '';
        weeklyCounts.push({ dayOfWeek: day, count, date });
      });

      const successfulDonations = await Donation.find({ status: 'paid' })
        .lean()
        .select('amountMinor currency userId');

      const fundingTotals: Record<string, number> = {};
      let bdtTotalMinor = 0;
      let usdTotalMinor = 0;
      const donorIds = new Set<string>();

      for (const d of successfulDonations) {
        const cur = d.currency || 'usd';
        const amount = toFiniteAmount(d.amountMinor);
        if (d.userId) donorIds.add(d.userId.toString());

        if (cur === 'BDT' || cur === 'bdT' || cur === 'BDT') {
          bdtTotalMinor += amount;
          fundingTotals[cur] = (fundingTotals[cur] ?? 0) + amount;
        } else {
          usdTotalMinor += amount;
          fundingTotals[cur] = (fundingTotals[cur] ?? 0) + amount;
        }
      }

      const totalContributors = donorIds.size;
      const exchangeRate = getExchangeRateBdtUsd(); // BDT per 1 USD

      // Convert BDT total to USD: amountMinor (poisha) / (rate * 100)
      const bdtTotalBDT = toFiniteAmount(bdtTotalMinor / 100);
      const bdtTotalUsd = toFiniteAmount(bdtTotalMinor / (exchangeRate * 100));
      const usdTotalUsd = toFiniteAmount(usdTotalMinor / 100);
      const totalFundingUSD = bdtTotalUsd + usdTotalUsd;

      res.json({
        success: true,
        data: {
          totals: { totalRequests: total, statusCounts: statusCountsMap },
          weeklyCounts,
          totalFundingBDT: bdtTotalBDT,
          totalFundingUSD,
        },
      });
    } catch (error) {
      console.error('[Dashboard] Error fetching overview:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch overview data',
      });
    }
  },
);

export { router as dashboardRoutes };
