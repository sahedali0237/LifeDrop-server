import { Router, Request, Response } from 'express';
import { db, mongoose } from '../config/db';
import { authMiddleware, optionalAuthMiddleware } from '../middleware/auth';
import { blockedCheck } from '../middleware/blocked';
import { USER_ROLES } from '../utils/constants';
import { REQUEST_STATUS, RequestStatus, canTransitionRequestStatus } from '../utils/constants';
import { HTTP } from '../utils/constants';

const router = Router();

/** Protected mutations require a valid JWT and a non-blocked account. */
const requireBlockedAuth = [authMiddleware, blockedCheck];

const VALID_BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const VALID_REQUEST_STATUSES = Object.values(REQUEST_STATUS) as string[];

/**
 * POST /api/requests
 * Create a new donation request.
 * Authenticated donors only.
 * Validates required fields and associates request with authenticated donor.
 * Sets initial status to 'pending' on the server.
 * Prevents clients from injecting protected fields.
 */
router.post(
  '/',
  ...requireBlockedAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      if (!user) {
        res.status(401).json({
          success: false,
          message: 'Authentication required',
        });
        return;
      }

      // Check if user is a donor (only donors can create requests)
      if (user.role !== USER_ROLES.DONOR) {
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: only donors can create requests',
        });
        return;
      }

      const {
        recipientName,
        recipientDistrict,
        recipientUpazila,
        hospitalName,
        bloodGroup,
        donationDate,
        donationTime,
        requestMessage,
        fullAddress,
        contactNumber,
      } = req.body;

      // Validate contact number format if provided
      const contactNumberRegex = /^(?:\+88)?01[3-9][0-9]{8}$/;
      if (contactNumber && !contactNumberRegex.test(contactNumber)) {
        res.status(400).json({
          success: false,
          message: 'Invalid contact number format. Expected format: 01XXXXXXXXX or +8801XXXXXXXXX',
        });
        return;
      }

      // Validate required fields
      if (!recipientName) {
        res.status(400).json({
          success: false,
          message: 'Recipient name is required',
        });
        return;
      }
      if (!recipientDistrict) {
        res.status(400).json({
          success: false,
          message: 'District is required',
        });
        return;
      }
      if (!recipientUpazila) {
        res.status(400).json({
          success: false,
          message: 'Upazila is required',
        });
        return;
      }
      if (!hospitalName) {
        res.status(400).json({
          success: false,
          message: 'Hospital name is required',
        });
        return;
      }
      if (!bloodGroup) {
        res.status(400).json({
          success: false,
          message: 'Blood group is required',
        });
        return;
      }
      if (!donationDate) {
        res.status(400).json({
          success: false,
          message: 'Donation date is required',
        });
        return;
      }
      if (!donationTime) {
        res.status(400).json({
          success: false,
          message: 'Donation time is required',
        });
        return;
      }
      if (!contactNumber) {
        res.status(400).json({
          success: false,
          message: 'Contact number is required',
        });
        return;
      }

      // Validate blood group
      if (!VALID_BLOOD_GROUPS.includes(bloodGroup)) {
        res.status(400).json({
          success: false,
          message: 'Invalid blood group',
        });
        return;
      }

      const requestsCollection = db.collection('donation_requests');

      // Set initial status to PENDING
      const status: RequestStatus = 'pending';

      // Construct the request object - only server-controlled fields
      const newRequest = {
        requesterId: user.id,
        requesterName: user.email || user.name || 'Unknown',
        requesterEmail: user.email || '',
        recipientName,
        recipientDistrict,
        recipientUpazila,
        hospitalName,
        bloodGroup,
        donationDate: new Date(donationDate),
        donationTime,
        requestMessage: requestMessage || '',
        fullAddress: fullAddress || '',
        status,
        contactNumber: contactNumber || undefined,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = await requestsCollection.insertOne(newRequest);

      res.status(HTTP.CREATED).json({
        success: true,
        data: {
          _id: result.insertedId.toString(),
          ...newRequest,
        },
        message: 'Donation request created successfully',
      });
    } catch (error) {
      console.error('[Requests] Error creating request:', error);
      res.status(HTTP.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: 'Failed to create donation request',
      });
    }
  },
);

/**
 * GET /api/requests
 * Get donation requests with pagination and optional filters.
 * Public users can browse requests (public-safe data only).
 * Authenticated active users see full data (donorPhone is only exposed to
 * the requester, booked donor, volunteers and admins).
 * Supports filtering by status, bloodGroup, district.
 */
router.get(
  '/',
  optionalAuthMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestsCollection = db.collection('donation_requests');

      // Build filter
      const filter: any = {};

      // Apply optional filters from query parameters (for both public and authenticated)
      const { status, bloodGroup, district } = req.query;
      if (status) filter.status = status as string;
      if (bloodGroup) filter.bloodGroup = bloodGroup as string;
      if (district) filter.recipientDistrict = district as string;

      // Apply pagination
      const limit = parseInt(req.query.limit as string) || 20;
      const skip = parseInt(req.query.skip as string) || 0;

      const [total, items] = await Promise.all([
        requestsCollection.countDocuments(filter),
        requestsCollection
          .find(filter)
          .sort({ createdAt: -1 })
          .limit(limit)
          .skip(skip)
          .toArray(),
      ]);

      // Map items so private request data is only returned to authorized viewers.
      const responseItems = items.map((req) => {
        const isRequester = !!user && req.requesterId === user.id;
        const isDonorBooked = !!user && req.donorId === user.id;
        const canViewFull =
          !!user &&
          (user.role === USER_ROLES.ADMIN ||
            user.role === USER_ROLES.VOLUNTEER ||
            isRequester ||
            isDonorBooked);

        if (canViewFull) {
          const canManage =
            user.role === USER_ROLES.ADMIN ||
            user.role === USER_ROLES.VOLUNTEER ||
            isRequester ||
            isDonorBooked;

          return {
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
            donorPhone: canManage ? req.donorPhone : undefined,
            contactNumber: req.contactNumber,
            createdAt: req.createdAt,
            updatedAt: req.updatedAt,
          };
        }

        // Anonymous users and donors viewing another user's request:
        // only public-safe fields (no requester/contact/donor data).
        return {
          _id: req._id.toString(),
          recipientName: req.recipientName,
          recipientDistrict: req.recipientDistrict,
          recipientUpazila: req.recipientUpazila,
          hospitalName: req.hospitalName,
          bloodGroup: req.bloodGroup,
          donationDate: req.donationDate,
          donationTime: req.donationTime,
          requestMessage: req.requestMessage,
          status: req.status,
        };
      });

      res.json({
        success: true,
        data: {
          total,
          requests: responseItems,
        },
      });
    } catch (error) {
      console.error('[Requests] Error fetching requests:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch donation requests',
      });
    }
  },
);

/**
 * GET /api/requests/:id
 * Get a single donation request by ID.
 * Public/anonymous users and donors viewing another user's request receive
 * public-safe data only. The requester, booked donor, volunteers and admins
 * receive full data (donorPhone is only exposed to those with management
 * access to the request).
 */
router.get(
  '/:id',
  optionalAuthMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (typeof requestId !== 'string' || !requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      if (!mongoose.Types.ObjectId.isValid(requestId)) {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }

      const requestsCollection = db.collection('donation_requests');
      const objectId = new mongoose.Types.ObjectId(requestId);
      const request = await requestsCollection.findOne({ _id: objectId });

      if (!request) {
        res.status(404).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      const isRequester = !!user && request.requesterId === user.id;
      const isDonorBooked = !!user && request.donorId === user.id;
      const canViewFull =
        !!user &&
        (user.role === USER_ROLES.ADMIN ||
          user.role === USER_ROLES.VOLUNTEER ||
          isRequester ||
          isDonorBooked);

      let responseData: any;
      if (canViewFull) {
        const canManage =
          user.role === USER_ROLES.ADMIN ||
          user.role === USER_ROLES.VOLUNTEER ||
          isRequester ||
          isDonorBooked;

        // Resolve the requester's current name/email from the user collection
        // so the details page always shows the creator's real name, not a
        // denormalized snapshot. The requesterId field is the authoritative
        // link to the creating user.
        let resolvedRequesterName = request.requesterName;
        let resolvedRequesterEmail = request.requesterEmail;

        if (request.requesterId) {
          const usersCollection = db.collection('user');
          let requesterDoc: any = null;
          try {
            requesterDoc = await usersCollection.findOne({
              _id: new mongoose.Types.ObjectId(request.requesterId),
            });
          } catch {
            requesterDoc = null;
          }
          if (requesterDoc) {
            resolvedRequesterName = requesterDoc.name || resolvedRequesterName;
            resolvedRequesterEmail = requesterDoc.email || resolvedRequesterEmail;
          }
        }

        responseData = {
          _id: request._id.toString(),
          requesterId: request.requesterId,
          requesterName: resolvedRequesterName,
          requesterEmail: resolvedRequesterEmail,
          recipientName: request.recipientName,
          recipientDistrict: request.recipientDistrict,
          recipientUpazila: request.recipientUpazila,
          hospitalName: request.hospitalName,
          fullAddress: request.fullAddress,
          bloodGroup: request.bloodGroup,
          donationDate: request.donationDate,
          donationTime: request.donationTime,
          requestMessage: request.requestMessage,
          status: request.status,
          donorId: request.donorId,
          donorName: request.donorName,
          donorEmail: request.donorEmail,
          donorPhone: canManage ? request.donorPhone : undefined,
          // Support legacy records where the contact number was stored under
          // the "phone" key instead of "contactNumber".
          contactNumber: request.contactNumber ?? request.phone,
          createdAt: request.createdAt,
          updatedAt: request.updatedAt,
        };
      } else {
        // Public users / donors viewing another user's request: only safe fields
        responseData = {
          _id: request._id.toString(),
          recipientName: request.recipientName,
          recipientDistrict: request.recipientDistrict,
          recipientUpazila: request.recipientUpazila,
          hospitalName: request.hospitalName,
          bloodGroup: request.bloodGroup,
          donationDate: request.donationDate,
          donationTime: request.donationTime,
          requestMessage: request.requestMessage,
          status: request.status,
        };
      }

      res.json({
        success: true,
        data: responseData,
      });
    } catch (error) {
      console.error('[Requests] Error fetching request:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch donation request',
      });
    }
  },
);


router.patch(
  '/:id/book',
  ...requireBlockedAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (typeof requestId !== 'string' || !requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      if (!mongoose.Types.ObjectId.isValid(requestId)) {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }
      const objectId = new mongoose.Types.ObjectId(requestId);

      const requestsCollection = db.collection('donation_requests');
      const phone = (req.body as { phone?: string }).phone || '';

      // Validate phone number with regex: /^(?:\+?88)?01[3-9]\d{8}$/
      const phoneRegex = /^(?:\+?88)?01[3-9]\d{8}$/;
      if (phone && !phoneRegex.test(phone)) {
        res.status(400).json({
          success: false,
          message: 'Invalid phone number format. Expected format: 01XXXXXXXXX',
        });
        return;
      }

      // Reject if the caller is the request creator
      const existingRequest = await requestsCollection.findOne({ _id: objectId });
      if (existingRequest && existingRequest.requesterId === user.id) {
        res.status(403).json({
          success: false,
          message: 'You cannot book your own donation request',
        });
        return;
      }

      // Reject if the caller is not a donor
      if (user.role !== USER_ROLES.DONOR) {
        res.status(403).json({
          success: false,
          message: 'Only donors can book requests',
        });
        return;
      }

      // Normalize phone to 01XXXXXXXXX format (strip +88, leading zeros preserved)
      const normalizedPhone = phone.replace(/^\+?88/, '');

      // Atomic update: only book if status is 'pending' and
      // the request has not been booked yet (donorId is null/unset)
      // and the booking user is not the request creator
      const result = await requestsCollection.updateOne(
        {
          _id: objectId,
          status: 'pending',
          $or: [
            // Request has no donor booked yet
            { donorId: { $exists: false } },
            { donorId: null },
          ],
        },
        {
          $set: {
            donorId: user.id,
            donorName: user.name || '',
            donorEmail: user.email || '',
            donorPhone: normalizedPhone,
            status: 'inprogress',
          },
          $currentDate: { updatedAt: true },
        }
      );

      if (result.modifiedCount === 0) {
        res.status(409).json({
          success: false,
          message: 'Request is no longer available',
        });
        return;
      }

      const updatedRequest = await requestsCollection.findOne({ _id: objectId });

      if (!updatedRequest) {
        res.status(500).json({
          success: false,
          message: 'Request not found after booking',
        });
        return;
      }

      res.json({
        success: true,
        data: {
          _id: updatedRequest._id.toString(),
          requesterId: updatedRequest.requesterId,
          requesterName: updatedRequest.requesterName,
          requesterEmail: updatedRequest.requesterEmail,
          recipientName: updatedRequest.recipientName,
          recipientDistrict: updatedRequest.recipientDistrict,
          recipientUpazila: updatedRequest.recipientUpazila,
          hospitalName: updatedRequest.hospitalName,
          bloodGroup: updatedRequest.bloodGroup,
          donationDate: updatedRequest.donationDate,
          donationTime: updatedRequest.donationTime,
          requestMessage: updatedRequest.requestMessage,
          status: updatedRequest.status,
          donorId: updatedRequest.donorId,
          donorName: updatedRequest.donorName,
          donorEmail: updatedRequest.donorEmail,
          donorPhone: updatedRequest.donorPhone,
          createdAt: updatedRequest.createdAt,
          updatedAt: updatedRequest.updatedAt,
        },
        message: 'Request booked successfully. Status changed to inprogress.',
      });
    } catch (error) {
      console.error('[Requests] Error booking request:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to book donation request',
      });
    }
  },
);


/**
 * PATCH /api/donation-requests/:id/confirm
 * Confirm a donation request - changes status from pending to inprogress.
 * Requires login. Takes donor's name and email from session, not request body.
 * Atomic update: only changes status if currently pending.
 * Returns 401 if signed out, 409 if no longer pending.
 * Blocks users from confirming their own request.
 */
router.patch(
  '/:id/confirm',
  ...requireBlockedAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (typeof requestId !== 'string' || !requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      // Verify user is signed in
      if (!user) {
        res.status(401).json({
          success: false,
          message: 'Authentication required',
        });
        return;
      }

      // Check authorization: donors can only confirm their own requests
      // but we block them from confirming their own
      // Volunteers/admins can confirm any pending request

      const requestsCollection = db.collection('donation_requests');

      if (!mongoose.Types.ObjectId.isValid(requestId)) {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }
      const objectId = new mongoose.Types.ObjectId(requestId);

      // Fetch the request first to check ownership and status
      const existingRequest = await requestsCollection.findOne({ _id: objectId });

      if (!existingRequest) {
        res.status(404).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      // Block the request creator from confirming their own request
      if (existingRequest.requesterId === user.id) {
        res.status(403).json({
          success: false,
          message: 'You cannot confirm your own donation request',
        });
        return;
      }

      // Check if the request is still pending
      if (existingRequest.status !== 'pending') {
        res.status(409).json({
          success: false,
          message: 'Request is no longer pending',
        });
        return;
      }

      // Atomic update: change status from pending to inprogress
      // Use donor's name and email from session, not from request body.
      // $currentDate updates updatedAt exactly once; removed redundant $set updatedAt.
      const result = await requestsCollection.updateOne(
        {
          _id: objectId,
          status: 'pending',
        },
        {
          $set: {
            status: 'inprogress',
            donorId: user.id,
            donorName: user.name || '',
            donorEmail: user.email || '',
          },
          $currentDate: { updatedAt: true },
        }
      );

      if (result.modifiedCount === 0) {
        res.status(409).json({
          success: false,
          message: 'Request is no longer pending or already confirmed',
        });
        return;
      }

      const updatedRequest = await requestsCollection.findOne({ _id: objectId });

      if (!updatedRequest) {
        res.status(500).json({
          success: false,
          message: 'Request not found after confirmation',
        });
        return;
      }

      res.json({
        success: true,
        data: {
          _id: updatedRequest._id.toString(),
          requesterId: updatedRequest.requesterId,
          requesterName: updatedRequest.requesterName,
          requesterEmail: updatedRequest.requesterEmail,
          recipientName: updatedRequest.recipientName,
          recipientDistrict: updatedRequest.recipientDistrict,
          recipientUpazila: updatedRequest.recipientUpazila,
          hospitalName: updatedRequest.hospitalName,
          bloodGroup: updatedRequest.bloodGroup,
          donationDate: updatedRequest.donationDate,
          donationTime: updatedRequest.donationTime,
          requestMessage: updatedRequest.requestMessage,
          status: updatedRequest.status,
          donorId: updatedRequest.donorId,
          donorName: updatedRequest.donorName,
          donorEmail: updatedRequest.donorEmail,
          donorPhone: updatedRequest.donorPhone,
          contactNumber: updatedRequest.contactNumber,
          createdAt: updatedRequest.createdAt,
          updatedAt: updatedRequest.updatedAt,
        },
        message: 'Request confirmed successfully. Status changed to inprogress.',
      });
    } catch (error) {
      console.error('[Requests] Error confirming request:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to confirm donation request',
      });
    }
  },
);


router.patch(
  '/:id',
  ...requireBlockedAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (typeof requestId !== 'string' || !requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      if (!mongoose.Types.ObjectId.isValid(requestId)) {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }
      const objectId = new mongoose.Types.ObjectId(requestId);

      const requestsCollection = db.collection('donation_requests');
      const existingRequest = await requestsCollection.findOne({ _id: objectId });

      if (!existingRequest) {
        res.status(404).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      // Check authorization: donors can only update their own requests
      if (user.role === USER_ROLES.DONOR && existingRequest.requesterId !== user.id) {
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: you can only update your own requests',
        });
        return;
      }

      // Volunteers and admins can update status, but with restrictions
      const { status, ...updateData } = req.body;

      // Validate status value when supplied
      if (
        status !== undefined &&
        (typeof status !== 'string' || !VALID_REQUEST_STATUSES.includes(status))
      ) {
        res.status(400).json({
          success: false,
          message: `Invalid status. Allowed values: ${VALID_REQUEST_STATUSES.join(', ')}`,
        });
        return;
      }

      // Validate blood group when supplied
      if (
        updateData.bloodGroup !== undefined &&
        !VALID_BLOOD_GROUPS.includes(updateData.bloodGroup)
      ) {
        res.status(400).json({
          success: false,
          message: 'Invalid blood group',
        });
        return;
      }

      // Validate contact number format if provided
      const contactNumberRegex = /^(?:\+88)?01[3-9][0-9]{8}$/;
      if (req.body.contactNumber && !contactNumberRegex.test(req.body.contactNumber)) {
        res.status(400).json({
          success: false,
          message: 'Invalid contact number format. Expected format: 01XXXXXXXXX or +8801XXXXXXXXX',
        });
        return;
      }

      // Validate contact number is not empty if provided
      if (req.body.contactNumber && !req.body.contactNumber.trim()) {
        res.status(400).json({
          success: false,
          message: 'Contact number cannot be empty',
        });
        return;
      }

      // Validate permitted fields for update
      // Only certain fields can be updated by donors
      const permittedUpdateFields = [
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
      ];

      const filteredUpdateData: any = {};
      const isCreator =
        user.role === USER_ROLES.DONOR && existingRequest.requesterId === user.id;

      if (isCreator) {
        // Donors editing their own request may modify allowed request fields.
        for (const key of permittedUpdateFields) {
          if (updateData[key] !== undefined) {
            filteredUpdateData[key] = updateData[key];
          }
        }

        // Request creators manage their own request status following the
        // workflow: pending → inprogress → done, cancel from pending/inprogress.
        if (status !== undefined) {
          if (!canTransitionRequestStatus(existingRequest.status, status)) {
            res.status(400).json({
              success: false,
              message: `Invalid status transition: ${existingRequest.status} → ${status}. Allowed: pending → inprogress/canceled, inprogress → done/canceled.`,
            });
            return;
          }
          filteredUpdateData.status = status as RequestStatus;
        }
      } else if (user.role === USER_ROLES.DONOR) {
        // Donors who are not the creator cannot update other users' requests.
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: donors cannot update other users\' requests',
        });
        return;
      } else {
        // Volunteers/admins on this route may only update status.
        if (Object.keys(updateData).length > 0) {
          res.status(403).json({
            success: false,
            message: 'Insufficient permissions: only donors can edit request details',
          });
          return;
        }
        if (status === undefined) {
          res.status(400).json({
            success: false,
            message: 'Status is required',
          });
          return;
        }
        if (!canTransitionRequestStatus(existingRequest.status, status)) {
          res.status(400).json({
            success: false,
            message: `Invalid status transition: ${existingRequest.status} → ${status}. Allowed: pending → inprogress/canceled, inprogress → done/canceled.`,
          });
          return;
        }
        filteredUpdateData.status = status as RequestStatus;
      }

      // Set updatedAt timestamp
      filteredUpdateData.updatedAt = new Date();

      const result = await requestsCollection.updateOne(
        { _id: objectId },
        { $set: filteredUpdateData }
      );

      if (result.modifiedCount === 0) {
        res.status(404).json({
          success: false,
          message: 'Request not found or no changes made',
        });
        return;
      }

      const updatedRequest = await requestsCollection.findOne({ _id: objectId });

      if (!updatedRequest) {
        res.status(500).json({
          success: false,
          message: 'Request not found after update',
        });
        return;
      }

      res.json({
        success: true,
        data: {
          _id: updatedRequest._id.toString(),
          requesterId: updatedRequest.requesterId,
          requesterName: updatedRequest.requesterName,
          requesterEmail: updatedRequest.requesterEmail,
          recipientName: updatedRequest.recipientName,
          recipientDistrict: updatedRequest.recipientDistrict,
          recipientUpazila: updatedRequest.recipientUpazila,
          hospitalName: updatedRequest.hospitalName,
          fullAddress: updatedRequest.fullAddress,
          bloodGroup: updatedRequest.bloodGroup,
          donationDate: updatedRequest.donationDate,
          donationTime: updatedRequest.donationTime,
          requestMessage: updatedRequest.requestMessage,
          status: updatedRequest.status,
          donorId: updatedRequest.donorId,
          donorName: updatedRequest.donorName,
          donorEmail: updatedRequest.donorEmail,
          createdAt: updatedRequest.createdAt,
          updatedAt: updatedRequest.updatedAt,
        },
        message: 'Request updated successfully',
      });
    } catch (error) {
      console.error('[Requests] Error updating request:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update donation request',
      });
    }
  },
);

/**
 * DELETE /api/requests/:id
 * Cancel/delete a donation request.
 * Verify request ownership and permissions.
 * Use soft deletion (set status to 'canceled') respecting existing
 * payment, funding and assignment relationships.
 * Never allow unauthorized deletion.
 */
router.delete(
  '/:id',
  ...requireBlockedAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (typeof requestId !== 'string' || !requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      if (!mongoose.Types.ObjectId.isValid(requestId)) {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }
      const objectId = new mongoose.Types.ObjectId(requestId);

      const requestsCollection = db.collection('donation_requests');
      const existingRequest = await requestsCollection.findOne({ _id: objectId });

      if (!existingRequest) {
        res.status(404).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      // Check authorization: donors can only cancel their own requests.
      // Volunteers cannot delete requests; admins use the dashboard endpoint.
      if (user.role === USER_ROLES.DONOR && existingRequest.requesterId !== user.id) {
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: you can only cancel your own requests',
        });
        return;
      }
      if (user.role === USER_ROLES.VOLUNTEER) {
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: volunteers cannot delete requests',
        });
        return;
      }

      // Only pending/inprogress requests can be canceled; done/canceled are terminal.
      if (!canTransitionRequestStatus(existingRequest.status, REQUEST_STATUS.CANCELED)) {
        res.status(400).json({
          success: false,
          message: `Request is already ${existingRequest.status} and can no longer be canceled`,
        });
        return;
      }

      // Soft deletion: set status to 'canceled' instead of hard delete
      // This respects existing payment, funding and assignment relationships.
      // Guarded by current status so concurrent writers cannot bypass the check.
      const result = await requestsCollection.updateOne(
        { _id: objectId, status: existingRequest.status },
        { $set: { status: 'canceled', updatedAt: new Date() } }
      );

      if (result.modifiedCount === 0) {
        res.status(404).json({
          success: false,
          message: 'Request not found or already canceled',
        });
        return;
      }

      res.json({
        success: true,
        data: {
          _id: existingRequest._id.toString(),
          status: 'canceled',
        },
        message: 'Request canceled successfully',
      });
    } catch (error) {
      console.error('[Requests] Error canceling request:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to cancel donation request',
      });
    }
  },
);

export { router as requestRoutes };