import { Router, Request, Response } from 'express';
import * as mongoose from 'mongoose';
import { USER_ROLES, HTTP } from '../utils/constants.js';
import { authMiddleware } from '../middleware/auth.js';
import { blockedCheck } from '../middleware/blocked.js';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { db } from '../config/db.js';
import multer from 'multer';
import fs from 'fs';
import https from 'https';
import path from 'path';

// ESM-compatible __dirname replacement
const __filenameToPath = new URL(import.meta.url).pathname;
const __dirname = path.dirname(__filenameToPath);

const router = Router();

// Configure multer for avatar uploads (single file, limited size)
// Resolve the temporary upload directory from the backend project structure
// (src/routes/ -> backend/tmp) so it is independent of the working directory.
// Multer does not create the destination directory itself, so create it here
// before any file is written.
const tmpDir = path.resolve(__dirname, '..', '..', 'tmp');

const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(tmpDir, { recursive: true });
    cb(null, tmpDir);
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
    const uploadedFile = (req as any).file;

    let responded = false;
    // Clean up the temp file after the upload attempt, whether it succeeds or fails.
    const cleanup = () => {
      try { fs.unlinkSync(uploadedFile?.path); } catch (_) {}
    };

    if (!uploadedFile) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded',
      });
    }

    const apiKey = process.env.IMAGEBB_API_KEY;
    if (!apiKey) {
      cleanup();
      return res.status(500).json({
        success: false,
        message: 'ImageBB is not configured on the server.',
      });
    }

    try {
      const boundary = '----ImgBBFormBoundary' + Math.random().toString(16).slice(2);
      const CRLF = '\r\n';

      // Sanitize the original filename so it cannot break the multipart header.
      const safeFilename = String(uploadedFile.originalname ?? 'upload')
        .replace(/["\\\r\n]/g, '_');

      // Build a multipart/form-data body. The image field carries the original
      // temporary uploaded file (raw bytes) rather than a manually Base64- and
      // URL-encoded string, which is the preferred way to upload local files
      // to the ImgBB API v1 (/1/upload).
      const headerParts = [
        `--${boundary}${CRLF}`,
        'Content-Disposition: form-data; name="key"',
        CRLF,
        CRLF,
        apiKey,
        CRLF,
        `--${boundary}${CRLF}`,
        `Content-Disposition: form-data; name="image"; filename="${safeFilename}"`,
        CRLF,
        `Content-Type: ${uploadedFile.mimetype}`,
        CRLF,
        CRLF,
      ];
      const headerBuffer = Buffer.from(headerParts.join(''), 'utf8');
      const footerBuffer = Buffer.from(`${CRLF}--${boundary}--${CRLF}`, 'utf8');

      const fileBuffer = fs.readFileSync(uploadedFile.path);
      const body = Buffer.concat([headerBuffer, fileBuffer, footerBuffer]);

      const options = {
        hostname: 'api.imgbb.com',
        path: '/1/upload',
        method: 'POST',
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
        },
      };

      const send = (status: number, body: { success: boolean; message: string; data?: { url?: string } }) => {
        if (responded) return;
        responded = true;
        res.status(status).json(body);
      };

      // Upload to ImageBB API using https module
      const reqImg = https.request(options, (imgRes) => {
        let data = '';
        imgRes.on('data', (chunk) => { data += chunk; });
        imgRes.on('end', () => {
          cleanup();
          const status = imgRes.statusCode ?? 500;
          const contentType = imgRes.headers['content-type'] ?? '';
          try {
            const parsed = JSON.parse(data);
            if (parsed.success && parsed.data?.url) {
              return send(200, {
                success: true,
                message: 'Avatar uploaded successfully',
                data: { url: parsed.data.url },
              });
            }
            // ImgBB accepted the request but reported failure in the body.
            // ImgBB sometimes returns HTTP 200 with success:false, so treat
            // those as client errors rather than masking them as 500.
            return send(status === 200 ? 400 : status, {
              success: false,
              // ImgBB nests the error under `error.message` (and `error.code`),
              // not a top-level `message`. Surface the actual upstream error so
              // the frontend receives a specific, frontend-safe message rather
              // than a generic fallback.
              message: parsed.error?.message || parsed.message || 'Image upload failed.',
            });
          } catch (_) {
            // ImgBB did not return parseable JSON.
            return send(status, {
              success: false,
              message: 'Image upload failed. Please try again.',
            });
          }
        });
      });

      reqImg.on('error', () => {
        cleanup();
        return send(502, {
          success: false,
          message: 'Unable to reach the image upload service. Please try again.',
        });
      });

      reqImg.write(body);
      reqImg.end();
    } catch (error) {
      // Ensure the temp file is removed even when an error occurs before
      // the asynchronous upload callbacks run.
      cleanup();
      console.error("[ImageBB] Error uploading avatar:", error);
      if (!responded) {
        res.status(500).json({
          success: false,
          message: "Failed to upload avatar",
        });
      }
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
      _id: new mongoose.Types.ObjectId(userId),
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
      { _id: new mongoose.Types.ObjectId(userId) },
      { $set: updateData }
    );

    if (result.modifiedCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found or no changes made',
      });
    }

    const updatedUser = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(userId) });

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