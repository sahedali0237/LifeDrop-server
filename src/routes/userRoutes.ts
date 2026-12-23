import { Router, Request, Response } from 'express';
import * as mongoose from 'mongoose';
import { USER_ROLES, HTTP } from '../utils/constants';
import { authMiddleware } from '../middleware/auth';
import { blockedCheck } from '../middleware/blocked';
import { AuthenticatedRequest } from '../middleware/auth';
import { db } from '../config/db';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import https from 'https';

const router = Router();

// Configure multer for avatar uploads (single file, limited size)
const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, 'tmp/');
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${uniqueSuffix}-${file.originalname}`);
  },
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2MB limit
  fileFilter: (_req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, WebP are allowed.'));
    }
  },
});

/**
 * POST /api/imagebb/upload
 * Uploads an avatar image to ImageBB.
 * Accepts multipart/form-data with a "file" field.
 * Returns the ImageBB URL on success.
 * RBAC: authenticated users only.
 */
router.post(
  '/imagebb/upload',
  authMiddleware as any,
  avatarUpload.single('file') as any,
  async (req: Request & any, res: Response) => {
    try {
      const uploadedFile = (req as any).file;
      if (!uploadedFile) {
        return res.status(400).json({
          success: false,
          message: 'No file uploaded',
        });
      }

      const apiKey = process.env.IMAGEBB_API_KEY;
      if (!apiKey) {
        // Clean up the temp file
        try { fs.unlinkSync(uploadedFile.path); } catch (_) {}
        return res.status(500).json({
          success: false,
          message: 'ImageBB API key not configured',
        });
      }

      // Upload to ImageBB API using http module
      const postData = `key=${apiKey}&image=${fs.readFileSync(uploadedFile.path).toString(
        "base64",
      )}`;

      const options = {
        hostname: "api.imagebb.com",
        path: "/1/upload",
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData),
        },
      };

      const reqImg = https.request(options, (imgRes) => {
        let data = "";
        imgRes.on("data", (chunk) => { data += chunk; });
        imgRes.on("end", () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed.success && parsed.url) {
              // Clean up temp file
              try { fs.unlinkSync(uploadedFile.path); } catch (_) {}
              res.json({
                success: true,
                data: { url: parsed.url },
                message: "Avatar uploaded successfully",
              });
            } else {
              // Clean up temp file
              try { fs.unlinkSync(uploadedFile.path); } catch (_) {}
              res.status(500).json({
                success: false,
                message: parsed.message || "Image upload failed",
              });
            }
          } catch (e) {
            // Clean up temp file
            try { fs.unlinkSync(uploadedFile.path); } catch (_) {}
            res.status(500).json({
              success: false,
              message: "Failed to parse ImageBB response",
            });
          }
        });
      });

      reqImg.on("error", (e) => {
        // Clean up temp file
        try { fs.unlinkSync(uploadedFile.path); } catch (_) {}
        res.status(500).json({
          success: false,
          message: "ImageBB upload request failed",
        });
      });

      reqImg.write(postData);
      reqImg.end();
    } catch (error) {
      console.error("[ImageBB] Error uploading avatar:", error);
      res.status(500).json({
        success: false,
        message: "Failed to upload avatar",
      });
    }
  },
);

/**
 * GET /api/users/profile
 * Returns the authenticated user's profile.
 * RBAC: authenticated users only.
 */
router.get('/profile', authMiddleware, blockedCheck, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;

    const usersCollection = mongoose.connection.db?.collection('user')
      ?? mongoose.connection.collection('user');

    const user = await usersCollection.findOne({
      _id: new (require('mongoose').Types).ObjectId(userId),
    });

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

    return res.json({
      success: true,
      data: publicUser,
    });
  } catch (error) {
    console.error('[User] Error fetching profile:', error);
    return res.status(500).json({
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

    const usersCollection = mongoose.connection.db?.collection('user')
      ?? mongoose.connection.collection('user');

    const updateData: any = {};
    if (name) updateData.name = name;
    if (bloodGroup) updateData.bloodGroup = bloodGroup;
    if (district) updateData.district = district;
    if (upazila) updateData.upazila = upazila;
    if (req.body.avatar) updateData.avatar = req.body.avatar;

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

export { router as userRoutes };