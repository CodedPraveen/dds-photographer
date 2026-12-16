import "server-only";

import { Queue } from "bullmq";

import { closeRedisConnection, createProducerConnection } from "./redis.mjs";

export const FACE_INDEXING_QUEUE_NAME = "dds-face-indexing";
export const FACE_INDEXING_JOB_VERSION = 1;
export const FACE_INDEXING_ATTEMPTS = 3;
export const FACE_INDEXING_BATCH_SIZE = 25;

let queue;

function requirePositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive integer.`);
  }
}

export function faceIndexingJobId({ galleryId, mediaVersionId, modelId, modelVersion }) {
  for (const [name, value] of Object.entries({ galleryId, mediaVersionId, modelId, modelVersion })) {
    if (typeof value !== "string" || value.trim() === "") {
      throw new TypeError(`${name} is required.`);
    }
  }
  return `face-index:${galleryId}:${mediaVersionId}:${modelId}:${modelVersion}`;
}

export function getFaceIndexingQueue() {
  if (!queue) {
    queue = new Queue(FACE_INDEXING_QUEUE_NAME, {
      connection: createProducerConnection(),
      defaultJobOptions: {
        attempts: FACE_INDEXING_ATTEMPTS,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 7 * 24 * 60 * 60, count: 10000 },
        removeOnFail: { age: 30 * 24 * 60 * 60, count: 10000 },
      },
    });
  }
  return queue;
}

export async function enqueueFaceIndexing({ galleryId, mediaVersionId, mediaRevision, modelId, modelVersion, requestedBy = "system", batchId = null }) {
  requirePositiveInteger(mediaRevision, "mediaRevision");
  const jobId = faceIndexingJobId({ galleryId, mediaVersionId, modelId, modelVersion });
  return getFaceIndexingQueue().add(
    "index-media-version",
    {
      schemaVersion: FACE_INDEXING_JOB_VERSION,
      galleryId,
      mediaVersionId,
      mediaRevision,
      modelId,
      modelVersion,
      requestedBy,
      batchId,
    },
    { jobId },
  );
}

export async function pauseFaceIndexing() {
  await getFaceIndexingQueue().pause();
}

export async function resumeFaceIndexing() {
  await getFaceIndexingQueue().resume();
}

export async function closeFaceIndexingQueue() {
  if (!queue) return;
  await queue.close();
  queue = undefined;
}

export { closeRedisConnection };
