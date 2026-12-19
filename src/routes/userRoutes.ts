import { Router, Request, Response } from 'express';
import { db } from '../config/db';
import { USER_ROLES } from '../utils/constants';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * GET /api/users/profile
 * Returns the authenticated user's profile (public-safe version)
 */
router.get('/profile', authMiddleware, async (req: Request, res: Response) => {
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
 * Updates the authenticated user's profile
 */
router.put('/profile', authMiddleware, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { name, bloodGroup, district, upazila } = req.body;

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
router.get('/profile/completion', async (req: Request, res: Response) => {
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

export { router as userRoutes };