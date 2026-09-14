import { Queue, Worker } from 'bullmq';
import { db } from './database';
import { processJobs, recoverJobs } from './jobs';
export async function startQueue() {
  const redis = process.env.REDIS_URL;
  if (!redis) return { dispatch: processJobs, close: async () => {} };
  const url = new URL(redis);
  const connection = {
    host: url.hostname,
    port: Number(url.port || 6379),
    password: decodeURIComponent(url.password) || undefined,
    username: url.username ? decodeURIComponent(url.username) : undefined,
    ...(url.protocol === 'rediss:'
      ? { tls: { servername: url.hostname } }
      : {}),
    maxRetriesPerRequest: null,
  };
  const queue = new Queue('qeemah-extraction', { connection });
  const worker = new Worker(
    'qeemah-extraction',
    async (job) => {
      await processJobs(job.data.jobId);
    },
    { connection, concurrency: 1, lockDuration: 240000 },
  );
  worker.on('error', () => console.error('queue_worker_error'));
  await queue.waitUntilReady();
  await worker.waitUntilReady();
  return {
    dispatch: async () => {
      await recoverJobs();
      const jobs = await db.jobRun.findMany({
        where: { status: 'QUEUED' },
        take: 100,
      });
      for (const job of jobs)
        await queue.add(
          'extract',
          { jobId: job.id },
          { jobId: job.id, removeOnComplete: true, removeOnFail: true },
        );
    },
    close: async () => {
      await worker.close();
      await queue.close();
    },
  };
}
