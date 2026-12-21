import { Router, Request, Response } from 'express';
import * as mongoose from 'mongoose';
import { USER_ROLES, HTTP } from '../utils/constants';
import { authMiddleware } from '../middleware/auth';
import { blockedCheck } from '../middleware/blocked';
import { AuthenticatedRequest } from '../middleware/auth';

const db = mongoose.connection;
const router = Router();

/**
 * GET /api/users/profile
 * Returns the authenticated user's profile (public-safe version)
 */
router.get('/profile', authMiddleware, blockedCheck, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const usersCollection = db.collection('user');

    const user = await usersCollection.findOne({ _id: new (require('mongoose').Types).ObjectId(userId) });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const publicUser = {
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
      updatedAt: user.updatedAt,
    };

    res.json({
      success: true,
      data: publicUser,
    });
  } catch (error) {
    console.error('[User] Error fetching profile:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch profile',
    });
  }
});

/**
 * PUT /api/users/profile
 * Updates the authenticated user's profile.
 * Protects protected fields: role, authId, createdAt, updatedAt.
 * Only name, bloodGroup, district, upazila can be modified.
 */
router.put('/profile', authMiddleware, blockedCheck, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { name, bloodGroup, district, upazila, role } = req.body;

    // Block role changes through profile update
    if (role) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Role cannot be changed through profile update',
      });
    }

    const usersCollection = db.collection('user');

    const updateData: any = {};
    if (name) updateData.name = name;
    if (bloodGroup) updateData.bloodGroup = bloodGroup;
    if (district) updateData.district = district;
    if (upazila) updateData.upazila = upazila;

    const result = await usersCollection.updateOne(
      { _id: new (require('mongoose').Types).ObjectId(userId) },
      { $set: updateData }
    );

    if (result.modifiedCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found or no changes made',
      });
    }

    const updatedUser = await usersCollection.findOne({ _id: new (require('mongoose').Types).ObjectId(userId) });

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const publicUser = {
      _id: updatedUser._id.toString(),
      name: updatedUser.name,
      email: updatedUser.email,
      avatar: updatedUser.avatar,
      bloodGroup: updatedUser.bloodGroup,
      district: updatedUser.district,
      upazila: updatedUser.upazila,
      role: updatedUser.role,
      status: updatedUser.status,
      createdAt: updatedUser.createdAt,
      updatedAt: updatedUser.updatedAt,
    };

    res.json({
      success: true,
      data: publicUser,
      message: 'Profile updated successfully',
    });
  } catch (error) {
    console.error('[User] Error updating profile:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update profile',
    });
  }
});

/**
 * GET /api/users/profile/completion
 * Returns profile completeness status
 */
router.get('/profile/completion', authMiddleware, blockedCheck, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const usersCollection = db.collection('user');

    const user = await usersCollection.findOne({ _id: new (require('mongoose').Types).ObjectId(userId) });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Required fields for profile completeness
    const requiredFields = ['name', 'bloodGroup', 'district', 'upazila'];
    const providedFields = requiredFields.filter(field => user[field as keyof typeof user]);

    const completionPercentage = (providedFields.length / requiredFields.length) * 100;

    const isComplete = completionPercentage >= 100;

    res.json({
      success: true,
      data: {
        isComplete,
        completionPercentage,
        missingFields: requiredFields.filter(field => !user[field as keyof typeof user]),
        providedFields,
      },
    });
  } catch (error) {
    console.error('[User] Error checking profile completion:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check profile completion',
    });
  }
});

/**
 * POST /api/users/promote
 * Admin promotes a donor to volunteer.
 * Protected: only admin users can access.
 * Prevents promoting if it would leave the system without an administrator.
 */
router.post('/promote', authMiddleware, blockedCheck, async (req: Request & { user?: any }, res: Response) => {
  try {
    const user = (req as any).user;

    // Check: only admin can promote
    if (!user || user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions: admin role required',
      });
    }

    const { targetUserId } = req.body;

    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        message: 'Target user ID is required',
      });
    }

    // Prevent self-promotion that would leave system without admin
    if (targetUserId === user.id) {
      return res.status(400).json({
        success: false,
        message: 'Cannot promote yourself to volunteer',
      });
    }

    const usersCollection = db.collection('user');

    // Check target user exists and is currently a donor
    const targetUser = await usersCollection.findOne({ _id: new (require('mongoose').Types).ObjectId(targetUserId) });

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'Target user not found',
      });
    }

    if (targetUser.role !== 'donor') {
      return res.status(400).json({
        success: false,
        message: 'Target user is not a donor',
      });
    }

    // Since we're promoting donor→volunteer, admin count is preserved
    // The admin constraint is about not removing YOUR own admin privileges

    // Promote donor to volunteer
    await usersCollection.updateOne(
      { _id: new (require('mongoose').Types).ObjectId(targetUserId) },
      { $set: { role: 'volunteer' } }
    );

    const updatedUser = await usersCollection.findOne({ _id: new (require('mongoose').Types).ObjectId(targetUserId) });

    if (!updatedUser) {
      return res.status(500).json({
        success: false,
        message: 'Failed to update user role',
      });
    }

    res.json({
      success: true,
      data: {
        _id: updatedUser._id.toString(),
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
      },
      message: 'User promoted from donor to volunteer successfully',
    });
  } catch (error) {
    console.error('[User] Error promoting user:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to promote user',
    });
  }
});

export { router as userRoutes };