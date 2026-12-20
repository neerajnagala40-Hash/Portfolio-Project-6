// Multer for avatars: memory storage (the bytes go straight to GridFS, never
// to the server's disk), one file of at most 1 MB in the field "avatar".
// 1 MB is plenty: the React client shrinks the picture with a <canvas>
// before uploading (no image library on the server, B12).
import multer from 'multer';
import { BadRequestError } from '../errors/app-error.js';

export const AVATAR_MAX_BYTES = 1024 * 1024;

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 2, parts: 3 }
}).single('avatar');

export default function uploadAvatar(req, res, next) {
  parser(req, res, function afterParse(error) {
    if (error) return next(error);
    if (!req.file) return next(new BadRequestError('Choose a picture to upload (form field "avatar")'));
    next();
  });
}
