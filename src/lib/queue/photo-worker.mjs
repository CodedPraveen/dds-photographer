import "server-only";

import { Worker } from "bullmq";

import { PHOTO_PROCESSING_QUEUE_NAME } from "./photo-processing.mjs";
import { createWorkerConnection } from "./redis.mjs";

export function createPhotoWorker(processor, options = {}) {
  // The processor must re-read the MediaVersion/GalleryMedia deletion state
  // in the database immediately before creating or publishing any object.
  // This factory does not provide that guard because no production processor
  // is implemented yet; cancelling a ProcessingJob cannot stop a job already
  // executing in BullMQ.
  return new Worker(PHOTO_PROCESSING_QUEUE_NAME, processor, {
    connection: createWorkerConnection(),
    ...options,
  });
}

export async function closePhotoWorker(worker) {
  if (worker) await worker.close();
}
