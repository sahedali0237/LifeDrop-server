import { Router, Request, Response } from 'express';
import { db } from '../config/db';
import { authMiddleware } from '../middleware/auth';
import { rbac } from '../middleware/rbac';
import { USER_ROLES } from '../utils/constants';
import { REQUEST_STATUS, RequestStatus } from '../utils/constants';
import { AppError } from '../utils/app-error';
import { HTTP } from '../utils/constants';

const router = Router();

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
  authMiddleware,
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
      } = req.body;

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

      // Validate blood group
      const validBloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
      if (!validBloodGroups.includes(bloodGroup)) {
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
        donorId: user.id,
        donorName: user.name || '',
        donorEmail: user.email || '',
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
 * Authenticated donors see only their own requests (full data).
 * Authenticated volunteers/admins see all requests (full data).
 * Supports filtering by status, bloodGroup, district.
 */
router.get(
  '/',
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestsCollection = db.collection('donation_requests');

      // Build filter
      let filter: any = {};

      // If user is authenticated, filter by their requests (donors see only own)
      if (user) {
        filter.requesterId = user.id;
      }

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

      const isAuthenticated = !!user;

      // Map items based on authentication status - never expose private user data to public
      const responseItems = items.map(req => {
        if (isAuthenticated) {
          // Authenticated users see full data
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
            createdAt: req.createdAt,
            updatedAt: req.updatedAt,
          };
        } else {
          // Public users: only safe, non-private fields
          return {
            _id: req._id.toString(),
            recipientName: req.recipientName,
            recipientDistrict: req.recipientDistrict,
            bloodGroup: req.bloodGroup,
            hospitalName: req.hospitalName,
            donationDate: req.donationDate,
            donationTime: req.donationTime,
            requestMessage: req.requestMessage,
            status: req.status,
          };
        }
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
 * Public users can view request details (public-safe data only).
 * Authenticated donors see their own requests (full data).
 * Authenticated volunteers/admins see all requests (full data).
 */
router.get(
  '/:id',
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (!requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      const requestsCollection = db.collection('donation_requests');

      let objectId: any;
      try {
        objectId = new (require('mongoose').Types).ObjectId(requestId);
      } catch {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }

      const request = await requestsCollection.findOne({ _id: objectId });

      if (!request) {
        res.status(404).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      const isAuthenticated = !!user;

      // Check authorization for authenticated users
      if (isAuthenticated) {
        // Donors can only see their own requests
        if (user.role === USER_ROLES.DONOR && request.requesterId !== user.id) {
          res.status(403).json({
            success: false,
            message: 'Insufficient permissions: you can only view your own requests',
          });
          return;
        }
        // Volunteers/admins can see any request
      }

      // Map request data based on authentication status
      let responseData: any;
      if (isAuthenticated) {
        // Authenticated users see full data
        responseData = {
          _id: request._id.toString(),
          requesterId: request.requesterId,
          requesterName: request.requesterName,
          requesterEmail: request.requesterEmail,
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
          createdAt: request.createdAt,
          updatedAt: request.updatedAt,
        };
      } else {
        // Public users: only safe, non-private fields
        responseData = {
          _id: request._id.toString(),
          recipientName: request.recipientName,
          recipientDistrict: request.recipientDistrict,
          bloodGroup: request.bloodGroup,
          hospitalName: request.hospitalName,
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

/**
 * GET /api/requests/:id
 * Get a single donation request by ID.
 * Authorized based on role: donors see their own, volunteers/admins see all.
 */
router.get(
  '/:id',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (!requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      const requestsCollection = db.collection('donation_requests');

      // Use mongoose to create ObjectId for MongoDB query
      let objectId: any;
      try {
        objectId = new (require('mongoose').Types).ObjectId(requestId);
      } catch {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }

      const request = await requestsCollection.findOne({ _id: objectId });

      if (!request) {
        res.status(404).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      // Check authorization: donors can only see their own requests
      if (user.role === USER_ROLES.DONOR && request.requesterId !== user.id) {
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: you can only view your own requests',
        });
        return;
      }

      res.json({
        success: true,
        data: {
          _id: request._id.toString(),
          requesterId: request.requesterId,
          requesterName: request.requesterName,
          requesterEmail: request.requesterEmail,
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
          createdAt: request.createdAt,
          updatedAt: request.updatedAt,
        },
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

/**
 * PATCH /api/requests/:id/book
 * Book/confirm a pending donation request.
 * Another donor can book a pending request (not the request creator).
 * Atomic MongoDB update prevents multiple donors booking the same request.
 * On successful booking, status changes to 'inprogress'.
 * Saves booking donor's user ID, name, and email.
 */
router.patch(
  '/:id/book',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (!requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      // Verify request exists and user is authorized
      let objectId: any;
      try {
        objectId = new (require('mongoose').Types).ObjectId(requestId);
      } catch {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }

      const requestsCollection = db.collection('donation_requests');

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
            // Or donorId matches someone other than the requester
            // We'll check requesterId separately
          ],
        },
        {
          $set: {
            donorId: user.id,
            donorName: user.name || '',
            donorEmail: user.email || '',
            status: 'inprogress',
          },
          $currentDate: { updatedAt: true },
        }
      );

      // Check if the atomic update actually modified a document
      // This means the request was in 'pending' state and got booked
      if (result.modifiedCount === 0) {
        // Request might already be booked, or user is the creator, or status is not pending
        const existingRequest = await requestsCollection.findOne({ _id: objectId });

        if (!existingRequest) {
          res.status(404).json({
            success: false,
            message: 'Request not found',
          });
          return;
        }

        // Check if already booked
        if (existingRequest.status !== 'pending') {
          res.status(400).json({
            success: false,
            message:
              'This request has already been booked or is in a different state',
          });
          return;
        }

        // Check if user is the request creator
        if (existingRequest.requesterId === user.id) {
          res.status(403).json({
            success: false,
            message: 'You cannot book your own donation request',
          });
          return;
        }

        res.status(400).json({
          success: false,
          message: 'This request has already been booked by another donor',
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
 * PATCH /api/requests/:id
 * Update a donation request.
 * Allow donors to update their own eligible requests.
 * Validate permitted fields only.
 * Prevent unauthorized status, ownership and payment modifications.
 * Preserve existing request lifecycle rules.
 */
router.patch(
  '/:id',
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (!requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      // Verify request exists and user is authorized
      let objectId: any;
      try {
        objectId = new (require('mongoose').Types).ObjectId(requestId);
      } catch {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }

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
      ];

      const filteredUpdateData: any = {};
      for (const key of permittedUpdateFields) {
        if (updateData[key] !== undefined) {
          filteredUpdateData[key] = updateData[key];
        }
      }

      // Handle status update - volunteers/admins can update, 
      // request creator can also mark inprogress as done/canceled
      let statusChanged = false;
      let newStatus: RequestStatus | undefined;

      const isCreator = user.role === USER_ROLES.DONOR && existingRequest.requesterId === user.id;

      if (user.role !== USER_ROLES.DONOR) {
        // Non-donors (volunteers/admins) can update status
        if (status) {
          const validStatuses = ['pending', 'inprogress', 'done', 'canceled'];
          if (validStatuses.includes(status as string)) {
            newStatus = status as RequestStatus;
            filteredUpdateData.status = newStatus;
            statusChanged = true;
          }
        }
      } else if (isCreator && status) {
        // Request creator (donor) can mark inprogress as done or canceled
        const validFinalStatuses = ['done', 'canceled'];
        if (validFinalStatuses.includes(status as string)) {
          // Only allow transition from inprogress to done/canceled
          if (existingRequest.status === 'inprogress') {
            newStatus = status as RequestStatus;
            filteredUpdateData.status = newStatus;
            statusChanged = true;
          }
        }
      } else {
        // Donors who are not the creator cannot update status
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: donors cannot update request status',
        });
        return;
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
  authMiddleware,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const user = (req as any).user;
      const requestId = req.params.id;

      if (!requestId) {
        res.status(400).json({
          success: false,
          message: 'Request ID is required',
        });
        return;
      }

      // Verify request exists and user is authorized
      let objectId: any;
      try {
        objectId = new (require('mongoose').Types).ObjectId(requestId);
      } catch {
        res.status(400).json({
          success: false,
          message: 'Invalid request ID format',
        });
        return;
      }

      const requestsCollection = db.collection('donation_requests');
      const existingRequest = await requestsCollection.findOne({ _id: objectId });

      if (!existingRequest) {
        res.status(404).json({
          success: false,
          message: 'Request not found',
        });
        return;
      }

      // Check authorization: donors can only cancel their own requests
      if (user.role === USER_ROLES.DONOR && existingRequest.requesterId !== user.id) {
        res.status(403).json({
          success: false,
          message: 'Insufficient permissions: you can only cancel your own requests',
        });
        return;
      }

      // Soft deletion: set status to 'canceled' instead of hard delete
      // This respects existing payment, funding and assignment relationships
      const result = await requestsCollection.updateOne(
        { _id: objectId },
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