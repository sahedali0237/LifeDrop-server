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
    const uploadedFile = req.file;
    let responded = false;
    let reqImg: ReturnType<typeof https.request> | undefined;

    const cleanup = () => {
      if (uploadedFile?.path) {
        fs.promises.unlink(uploadedFile.path).catch(() => { });
      }
    };

    const send = (
      status: number,
      body: {
        success: boolean;
        message: string;
        data?: { url?: string };
      },
    ) => {
      if (responded) return;
      responded = true;
      cleanup();
      return res.status(status).json(body);
    };

    if (!uploadedFile) {
      return send(400, {
        success: false,
        message: 'No file uploaded.',
      });
    }

    const apiKey = process.env.IMAGEBB_API_KEY;

    if (!apiKey) {
      console.error('[ImageBB] IMAGEBB_API_KEY is missing.');
      return send(500, {
        success: false,
        message: 'Image upload service is not configured.',
      });
    }

    try {
      // Support both Multer memoryStorage and diskStorage.
      let fileBuffer: Buffer;

      if (uploadedFile.buffer) {
        fileBuffer = uploadedFile.buffer;
      } else if (uploadedFile.path) {
        fileBuffer = await fs.promises.readFile(uploadedFile.path);
      } else {
        return send(400, {
          success: false,
          message: 'Unable to process the uploaded file.',
        });
      }

      if (!fileBuffer.length) {
        return send(400, {
          success: false,
          message: 'The uploaded file is empty.',
        });
      }

      const boundary =
        '----LifeDropImgBB' + Date.now().toString(16);

      const filename = String(
        uploadedFile.originalname || 'avatar.jpg',
      ).replace(/["\\\r\n]/g, '_');

      const mimetype = String(
        uploadedFile.mimetype || 'application/octet-stream',
      );

      const CRLF = '\r\n';

      const header = Buffer.from(
        [
          `--${boundary}${CRLF}`,
          `Content-Disposition: form-data; name="key"${CRLF}`,
          CRLF,
          apiKey,
          CRLF,
          `--${boundary}${CRLF}`,
          `Content-Disposition: form-data; name="image"; filename="${filename}"${CRLF}`,
          `Content-Type: ${mimetype}${CRLF}`,
          CRLF,
        ].join(''),
        'utf8',
      );

      const footer = Buffer.from(
        `${CRLF}--${boundary}--${CRLF}`,
        'utf8',
      );

      const body = Buffer.concat([
        header,
        fileBuffer,
        footer,
      ]);

      const options: https.RequestOptions = {
        hostname: 'api.imgbb.com',
        port: 443,
        path: '/1/upload',
        method: 'POST',
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
        },
        timeout: 30000,
      };

      reqImg = https.request(options, (imgRes) => {
        let responseData = '';

        imgRes.on('data', (chunk: Buffer) => {
          responseData += chunk.toString('utf8');

          if (responseData.length > 1024 * 1024) {
            reqImg?.destroy(
              new Error('ImgBB response exceeded the size limit.'),
            );
          }
        });

        imgRes.on('end', () => {
          const status = imgRes.statusCode || 502;

          let parsed: any;

          try {
            parsed = JSON.parse(responseData);
          } catch {
            console.error(
              '[ImageBB] Invalid response from ImgBB. Status:',
              status,
            );

            return send(502, {
              success: false,
              message: 'Invalid response from image upload service.',
            });
          }

          if (
            status >= 200 &&
            status < 300 &&
            parsed?.success &&
            parsed?.data?.url
          ) {
            return send(200, {
              success: true,
              message: 'Avatar uploaded successfully.',
              data: {
                url: parsed.data.url,
              },
            });
          }

          console.error('[ImageBB] Upload rejected:', {
            status,
            error: parsed?.error?.message || parsed?.message,
            code: parsed?.error?.code,
          });

          return send(
            status >= 400 ? 502 : 400,
            {
              success: false,
              message:
                parsed?.error?.message ||
                parsed?.message ||
                'Image upload failed.',
            },
          );
        });
      });

      reqImg.on('timeout', () => {
        reqImg?.destroy(new Error('ImgBB request timed out.'));
      });

      reqImg.on('error', (error: Error) => {
        console.error('[ImageBB] Request failed:', error.message);

        send(502, {
          success: false,
          message: 'Unable to reach the image upload service.',
        });
      });

      reqImg.end(body);
    } catch (error) {
      console.error('[ImageBB] Upload processing failed:', error);

      return send(500, {
        success: false,
        message: 'Failed to upload avatar.',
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

    const usersCollection = db.collection('user');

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

    const usersCollection = db.collection('user');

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