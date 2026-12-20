// PM2 process file for the API on EC2. `.cjs` because PM2 loads it with
// require(), while the app itself is ES modules.
//   pm2 start deploy/ecosystem.config.cjs   (first time, from the repo folder)
//   pm2 reload tripweave-api                (after a deploy: deploy/deploy.sh)
//   pm2 save && pm2 startup                 (start again after a reboot)
//
// ONE process in fork mode, not cluster mode (B14): presence, the login
// limiter and the reminder timers live in memory, and Socket.io rooms would
// need the Redis adapter (not allowed) to span processes. A t3.micro has 2
// vCPUs and 1 GB of RAM; one Node process is plenty for a portfolio demo.
module.exports = {
  apps: [
    {
      name: 'tripweave-api',
      cwd: '/home/ubuntu/tripweave/server',
      script: 'src/server.js',
      exec_mode: 'fork',
      instances: 1,
      // .env in cwd is read by the app (dotenv); only NODE_ENV is set here.
      env: { NODE_ENV: 'production' },
      // A memory leak restarts the process instead of swapping the small box to death.
      max_memory_restart: '350M',
      // Shutdown drains Socket.io, pending listener work and MongoDB (up to ~10 s).
      kill_timeout: 12000,
      // Back off on crash loops (100 ms, 150 ms, … up to 15 s) instead of hammering Atlas.
      exp_backoff_restart_delay: 100,
      time: true,
      out_file: '/home/ubuntu/logs/tripweave-api.out.log',
      error_file: '/home/ubuntu/logs/tripweave-api.err.log',
      merge_logs: true
    }
  ]
};
