import "server-only";

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { exportSyntheticEvaluation, importSyntheticEvaluation } from "../../private-gallery/server/evaluation-handoff.mjs";
import { getCurrentAdmin } from "./auth.js";
import { prisma } from "./prisma.js";

const HANDOFF_ROOT = path.resolve(process.cwd(), ".data", "evaluation-handoff");
const execFileAsync = promisify(execFile);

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
  await prisma.$transaction(async (tx) => {
    await tx.evaluationResult.createMany({
      data: validated.matches.map((match) => ({
        jobId, galleryId: validated.galleryId, mediaId: match.id,
        mediaRevision: manifest.fixtures.find((item) => item.media_id === match.id).revision,
        modelId: validated.model.id, modelVersion: validated.model.version,
        score: match.score, provenance: "isolated-synthetic-docker",
      })), skipDuplicates: true,
    });
    await tx.evaluationJob.update({ where: { id: jobId }, data: { status: "COMPLETED", resultReference, resultSha256, completedAt: new Date(), failureCode: null } });
  });
  return validated;
}

export async function runEvaluationJob({ jobId }) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.isActive === false) throw new Error("Unauthorized.");
  const job = await prisma.evaluationJob.findUnique({ where: { id: jobId } });
  if (!job || job.adminId !== admin.id || !["STAGED", "FAILED"].includes(job.status)) throw new Error("Evaluation job unavailable.");
  const dockerContainer = process.env.EVALUATION_DOCKER_CONTAINER;
  const dockerNetwork = process.env.EVALUATION_DOCKER_NETWORK;
  const image = process.env.EVALUATION_DOCKER_IMAGE;
  const postgresUrl = process.env.EVALUATION_POSTGRES_URL;
  if (!dockerContainer || !dockerNetwork || !image || !postgresUrl) throw new Error("Evaluation Docker runtime is not configured.");
  const directory = path.dirname(job.manifestReference);
  const fixtureDirectory = path.join(directory, "fixtures");
  await prisma.evaluationJob.update({ where: { id: jobId }, data: { status: "RUNNING", startedAt: new Date(), attempts: { increment: 1 }, failureCode: null } });
  try {
    await execFileAsync("docker", ["run", "--rm", "--network", `container:${dockerContainer}`, "--read-only", "--cap-drop=ALL", "--security-opt", "no-new-privileges", "--cpus=2", "--memory=2g", "--tmpfs", "/tmp:rw,noexec,nosuid,size=512m", "-e", "APP_ENV=evaluation", "-e", `DDS_EVALUATION_POSTGRES_URL=${postgresUrl}`, "--mount", `type=bind,source=${path.resolve(process.cwd(), "ai-service", "evaluation")},target=/evaluation/evaluation,readonly`, "--mount", `type=bind,source=${fixtureDirectory},target=/fixtures,readonly`, "--mount", `type=bind,source=${directory},target=/handoff`, image, "python", "-m", "evaluation.handoff", "/handoff/manifest.json", "/fixtures", "/handoff/result.json"], { timeout: 10 * 60 * 1000, maxBuffer: 2 * 1024 * 1024 });
    const manifest = JSON.parse(await readFile(job.manifestReference, "utf8"));
    const media = manifest.fixtures.map((item) => ({ id: item.media_id, galleryId: item.gallery_id, storageStatus: "READY", trash: null, altText: item.media_id, lifecycle: { galleryId: item.gallery_id, revision: item.revision, deleted: false } }));
    return await importEvaluationJob({ jobId, media });
  } catch (error) {
    await prisma.evaluationJob.update({ where: { id: jobId }, data: { status: "FAILED", failureCode: String(error?.code || error?.name || "runner_failed").slice(0, 120) } });
    throw error;
  }
}

export async function getEvaluationJob({ jobId }) {
  const admin = await getCurrentAdmin();
  if (!admin || admin.isActive === false) throw new Error("Unauthorized.");
  const job = await prisma.evaluationJob.findUnique({ where: { id: jobId } });
  if (!job || job.adminId !== admin.id) throw new Error("Evaluation job unavailable.");
  return { id: job.id, datasetId: job.datasetId, status: job.status, attempts: job.attempts, failureCode: job.failureCode, resultReference: job.resultReference, createdAt: job.createdAt, startedAt: job.startedAt, completedAt: job.completedAt };
}
