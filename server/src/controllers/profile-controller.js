// The signed-in user's own profile: name, password, avatar. Plus serving any
// user's avatar (fellow trip members see each other's pictures).
import { User } from '../models/user.js';
import { validData } from '../validators/common.js';
import { detectImageType, ALLOWED_IMAGE_DESCRIPTION } from '../lib/file-types.js';
import { saveFile, deleteFile, findFile, openDownloadStream } from '../services/files.js';
import { NotFoundError, ValidationFailedError, UnsupportedMediaTypeError } from '../errors/app-error.js';
import { REFRESH_COOKIE, issueRefreshToken, refreshCookieOptions, revokeAllForUser, signAccessToken, accessExpiresInSeconds } from '../services/tokens.js';
import logger from '../config/logger.js';

async function currentUser(req, withPassword = false) {
  const query = User.findById(req.user.id);
  const user = await (withPassword ? query.select('+password') : query);
  if (!user) throw new NotFoundError('This account no longer exists');
  return user;
}

export async function getProfile(req, res) {
  res.json({ user: (await currentUser(req)).toPublic() });
}

export async function updateProfile(req, res) {
  const { name } = validData(req);
  const user = await currentUser(req);
  user.name = name;
  await user.save();
  res.json({ user: user.toPublic() });
}

// Changing the password ends every other session (a stolen session is the
// usual reason to change it) and starts a fresh one for this browser.
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = validData(req);
  const user = await currentUser(req, true);
  if (!(await user.comparePassword(currentPassword))) {
    // 400, not 401: a 401 would make the client think its session expired.
    // It is a wrong field, reported like any other invalid field.
    throw new ValidationFailedError([{ field: 'currentPassword', message: 'Your current password is not correct' }], 'Your current password is not correct');
  }
  user.password = newPassword;
  await user.save();
  await revokeAllForUser(user._id);
  const { token, expiresAt } = await issueRefreshToken(user._id);
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions(expiresAt));
  const accessToken = signAccessToken(user);
  res.json({ user: user.toPublic(), accessToken, expiresIn: accessExpiresInSeconds(accessToken) });
}

export async function uploadAvatar(req, res) {
  const detected = detectImageType(req.file.buffer);
  if (!detected) throw new UnsupportedMediaTypeError(`The picture must be ${ALLOWED_IMAGE_DESCRIPTION}`);
  const user = await currentUser(req);
  const previous = user.avatar && user.avatar.fileId;

  // The new file is saved first and the old one removed only after the user
  // points at the new one: a failure in between leaves an unused file (harmless),
  // never a user whose avatar is missing.
  const fileId = await saveFile(req.file.buffer, { filename: `avatar-${user._id}.${detected.ext}`, contentType: detected.type, metadata: { user: user._id } });
  user.avatar = { fileId, contentType: detected.type, updatedAt: new Date() };
  await user.save();
  if (previous) {
    deleteFile(previous).catch(function logCleanup(error) {
      logger.warn('Could not delete the previous avatar', { error: error.message });
    });
  }
  res.json({ user: user.toPublic() });
}

export async function removeAvatar(req, res) {
  const user = await currentUser(req);
  const previous = user.avatar && user.avatar.fileId;
  user.avatar = { fileId: null, contentType: null, updatedAt: null };
  await user.save();
  if (previous) await deleteFile(previous);
  res.json({ user: user.toPublic() });
}

// Public on purpose: an <img src> can't send an Authorization header. A user
// id is only ever shown to people who share a trip with that user, and the
// picture is the least private thing about them (noted in the guide).
export async function serveAvatar(req, res) {
  const user = await User.findById(req.params.userId).lean();
  const fileId = user && user.avatar && user.avatar.fileId;
  const file = fileId && await findFile(fileId);
  if (!file) throw new NotFoundError('No picture');
  res.setHeader('Content-Type', user.avatar.contentType);
  res.setHeader('Content-Length', String(file.length));
  // The URL carries ?v=<updatedAt>, so a cached copy is never stale: a new
  // picture means a new URL. (Overrides the API's default no-store.)
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  openDownloadStream(fileId)
    .on('error', function streamFailed(error) {
      logger.error('Avatar stream failed', { error: error.message });
      res.destroy(error);
    })
    .pipe(res);
}
