// Runs `work(session)` inside one MongoDB transaction: every write that
// passes the session is committed together, or none is (B3).
//
// Why mongoose.connection.transaction() and not a hand-written
// startTransaction/commit: it uses the driver's withTransaction(), which
// retries the whole function on "TransientTransactionError" (for example two
// people accepting invites to the same trip at the same instant) and retries
// the commit on "UnknownTransactionCommitResult". It also resets the Mongoose
// documents' state if the transaction aborts, so a retried attempt doesn't
// think a document is already saved.
//
// Rule for callers: `work` may run more than once, so it must not send
// emails or socket events itself. Side effects go after this resolves
// ("broadcast after commit", B3), and `work` returns what they need.
import mongoose from 'mongoose';

export async function runInTransaction(work) {
  let result;
  await mongoose.connection.transaction(async function attempt(session) {
    result = await work(session);
  });
  return result;
}
