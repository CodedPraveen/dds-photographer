import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { exportSyntheticEvaluation, importSyntheticEvaluation } from "../../private-gallery/server/evaluation-handoff.mjs";
import { getCurrentAdmin } from "./auth.js";
import { prisma } from "./prisma.js";

const HANDOFF_ROOT = path.resolve(process.cwd(), ".data", "evaluation-handoff");

export function getApprovedEvaluationCatalog() {
  if (process.env.EVALUATION_SYNTHETIC_CATALOG) {
    try { return JSON.parse(process.env.EVALUATION_SYNTHETIC_CATALOG); } catch { throw new Error("Invalid evaluation catalog configuration."); }
  }
  return {};
}

export async function createEvaluationJob({ datasetId, catalog }) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.isActive === false) throw new Error("Unauthorized.");
  if (typeof datasetId !== "string" || !/^synthetic-[A-Za-z0-9_-]{1,50}$/.test(datasetId)) throw new TypeError("Invalid dataset.");
  const approved = catalog[datasetId];
  if (!approved || approved.datasetType !== "synthetic" || approved.authorization !== "authorized") throw new Error("Dataset not approved.");
  const jobId = randomUUID();
  const directory = path.join(HANDOFF_ROOT, jobId);
  await exportSyntheticEvaluation({ galleryId: approved.galleryId, fixtures: approved.fixtures, query: approved.query, directory });
  const manifestReference = path.join(directory, "manifest.json");
  const manifestSha256 = createHash("sha256").update(await readFile(manifestReference)).digest("hex");
  return prisma.evaluationJob.create({ data: { id: jobId, galleryId: approved.galleryId, adminId: admin.id, datasetId, manifestReference, manifestSha256 } });
}

export async function importEvaluationJob({ jobId, media }) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.isActive === false) throw new Error("Unauthorized.");
  const job = await prisma.evaluationJob.findUnique({ where: { id: jobId } });
  if (!job || job.adminId !== admin.id || job.status !== "RUNNING") throw new Error("Evaluation job unavailable.");
  const manifestBytes = await readFile(job.manifestReference);
  if (createHash("sha256").update(manifestBytes).digest("hex") !== job.manifestSha256) throw new Error("Manifest integrity failure.");
  const resultReference = path.join(HANDOFF_ROOT, job.id, "result.json");
  const resultBytes = await readFile(resultReference);
  const resultSha256 = createHash("sha256").update(resultBytes).digest("hex");
  const validated = await importSyntheticEvaluation({ resultPath: resultReference, galleryId: job.galleryId, manifest: JSON.parse(manifestBytes), media });
  await prisma.evaluationJob.update({ where: { id: jobId }, data: { status: "COMPLETED", resultReference, resultSha256, completedAt: new Date() } });
  return validated;
}

export async function getEvaluationJob({ jobId }) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.isActive === false) throw new Error("Unauthorized.");
  const job = await prisma.evaluationJob.findUnique({ where: { id: jobId } });
  if (!job || job.adminId !== admin.id) throw new Error("Evaluation job unavailable.");
  return { id: job.id, datasetId: job.datasetId, status: job.status, attempts: job.attempts, failureCode: job.failureCode, resultReference: job.resultReference, createdAt: job.createdAt, startedAt: job.startedAt, completedAt: job.completedAt };
}
