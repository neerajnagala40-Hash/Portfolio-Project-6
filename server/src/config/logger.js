// Winston logger: console always, plus files outside tests.
// On EC2, PM2 captures the console into its own rotated log files
// (pm2-logrotate), and the app's logs/ folder survives restarts too. On the
// Render fallback the disk is temporary, so the console is the durable log.
import fs from 'node:fs';
import path from 'node:path';
import { Writable } from 'node:stream';
import winston from 'winston';
import config from './index.js';

// Keys that must never reach a log line, wherever they appear in the metadata.
const SECRET_KEYS = new Set(['refreshtoken', 'accesstoken', 'password', 'passwordhash', 'token', 'authorization', 'cookie', 'set-cookie', 'jwt', 'secret', 'pass', 'newpassword', '_csrf']);

function redactValue(value, depth) {
  if (depth > 5 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(function redactItem(item) { return redactValue(item, depth + 1); });
  const copy = {};
  for (const [key, inner] of Object.entries(value)) {
    copy[key] = SECRET_KEYS.has(key.toLowerCase()) ? '[redacted]' : redactValue(inner, depth + 1);
  }
  return copy;
}

const redact = winston.format(function redactSecrets(info) {
  for (const key of Object.keys(info)) {
    if (SECRET_KEYS.has(key.toLowerCase())) info[key] = '[redacted]';
    else if (info[key] && typeof info[key] === 'object' && !(info[key] instanceof Error)) info[key] = redactValue(info[key], 0);
  }
  return info;
});

// The last 50 warnings/errors, kept in memory for the /ops page. A core-module
// Writable in object mode avoids reading log files back.
const RECENT_LIMIT = 50;
const recentProblems = [];
const recentStream = new Writable({
  objectMode: true,
  write: function keepRecent(info, encoding, done) {
    recentProblems.push({ time: info.timestamp, level: info.level, message: info.message, requestId: info.requestId });
    if (recentProblems.length > RECENT_LIMIT) recentProblems.shift();
    done();
  }
});

export function getRecentProblems() {
  return recentProblems.slice().reverse();
}

const transports = [
  new winston.transports.Console({
    format: config.isProduction
      ? winston.format.json()
      : winston.format.combine(winston.format.colorize(), winston.format.printf(function line(info) {
        const { timestamp, level, message, stack, ...meta } = info;
        const extra = Object.keys(meta).length ? ' ' + JSON.stringify(meta) : '';
        return `${timestamp} ${level} ${message}${extra}${stack ? '\n' + stack : ''}`;
      }))
  }),
  new winston.transports.Stream({ stream: recentStream, level: 'warn' })
];

// Files locally (the brief asks for file logging); not in tests, so test runs
// leave nothing behind.
if (!config.isTest) {
  const logDir = path.resolve('logs');
  fs.mkdirSync(logDir, { recursive: true });
  transports.push(
    new winston.transports.File({ filename: path.join(logDir, 'error.log'), level: 'error', maxsize: 5_000_000, maxFiles: 3 }),
    new winston.transports.File({ filename: path.join(logDir, 'combined.log'), maxsize: 5_000_000, maxFiles: 3 })
  );
}

const logger = winston.createLogger({
  level: config.logLevel,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    redact(),
    winston.format.json()
  ),
  transports
});

export default logger;
