// Avatar storage in MongoDB GridFS (B12): files survive replacing the EC2
// instance (or moving to Render) because they live in the database, not on a disk.
// GridFS splits each file into 255 kB chunks (documents are capped at 16 MB).
// GridFSBucket comes from the MongoDB Node driver bundled with Mongoose, so
// there is one driver version, not two.
import { Readable } from 'node:stream';
import mongoose from 'mongoose';

const BUCKET_NAME = 'avatars';

function bucket() {
  if (!mongoose.connection.db) throw new Error('The database is not connected');
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET_NAME });
}

function toObjectId(id) {
  return typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;
}

// Streams an in-memory buffer (from Multer) into GridFS and resolves with the new file id.
export function saveFile(buffer, { filename, contentType, metadata = {} }) {
  return new Promise(function upload(resolve, reject) {
    const stream = bucket().openUploadStream(filename, { metadata: { contentType, ...metadata } });
    Readable.from([buffer]).pipe(stream)
      .on('error', reject)
      .on('finish', function done() { resolve(stream.id); });
  });
}

export async function findFile(id) {
  const [file] = await bucket().find({ _id: toObjectId(id) }).limit(1).toArray();
  return file || null;
}

export function openDownloadStream(id) {
  return bucket().openDownloadStream(toObjectId(id));
}

export async function deleteFile(id) {
  try {
    await bucket().delete(toObjectId(id));
  } catch (error) {
    // Already gone is fine (a retried delete, or a clean-up after a failed upload).
    if (!/FileNotFound|File not found/i.test(error.message)) throw error;
  }
}
