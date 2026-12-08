import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { selectCurrentGalleryMatches } from "./search-results.mjs";

const ID = /^synthetic-[A-Za-z0-9_-]{1,50}$/;

export async function exportSyntheticEvaluation({ galleryId, fixtures, query, directory }) {
  if (!ID.test(galleryId) || !Array.isArray(fixtures) || fixtures.length === 0) throw new TypeError("Synthetic fixtures required.");
  const root = path.resolve(directory);
  await mkdir(path.join(root, "fixtures"), { recursive: true });
  const entries = [];
  const seen = new Set();
  for (const fixture of fixtures) {
    if (!ID.test(fixture.mediaId) || seen.has(fixture.mediaId) || fixture.galleryId !== galleryId || fixture.synthetic !== true || fixture.authorization !== "authorized" || !Number.isSafeInteger(fixture.revision) || fixture.revision < 1 || typeof fixture.sourcePath !== "string") throw new TypeError("Unauthorized fixture.");
    const source = path.resolve(fixture.sourcePath);
    if (!source.startsWith(path.resolve(fixture.approvedRoot) + path.sep) || path.extname(source).toLowerCase() !== ".png") throw new TypeError("Fixture outside approved root.");
    const bytes = await readFile(source);
    if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new TypeError("Invalid synthetic PNG.");
    const name = `${fixture.mediaId}.png`;
    await copyFile(source, path.join(root, "fixtures", name));
    entries.push({ media_id: fixture.mediaId, gallery_id: galleryId, revision: fixture.revision, path: name, sha256: createHash("sha256").update(bytes).digest("hex"), synthetic: true, authorization: "authorized" });
    seen.add(fixture.mediaId);
  }
  const manifest = { version: 1, dataset_type: "synthetic", authorization: "authorized", gallery_id: galleryId, fixtures: entries };
  if (query) {
    if (query.synthetic !== true || query.authorization !== "authorized" || typeof query.sourcePath !== "string" || typeof query.approvedRoot !== "string" || !Number.isFinite(query.threshold)) throw new TypeError("Unauthorized synthetic query.");
    const source = path.resolve(query.sourcePath);
    if (!source.startsWith(path.resolve(query.approvedRoot) + path.sep) || path.extname(source).toLowerCase() !== ".png") throw new TypeError("Query outside approved root.");
    const bytes = await readFile(source);
    if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new TypeError("Invalid synthetic query.");
    await copyFile(source, path.join(root, "fixtures", "query.png"));
    manifest.query = { path: "query.png", sha256: createHash("sha256").update(bytes).digest("hex"), synthetic: true, authorization: "authorized", threshold: query.threshold };
  }
  await writeFile(path.join(root, "manifest.json"), JSON.stringify(manifest), { flag: "wx" });
  return manifest;
}

export async function importSyntheticEvaluation({ resultPath, galleryId, manifest, media }) {
  const result = JSON.parse(await readFile(resultPath, "utf8"));
  if (result.version !== 1 || result.dataset_type !== "synthetic" || result.gallery_id !== galleryId || manifest.gallery_id !== galleryId || typeof result.model?.id !== "string" || typeof result.model?.version !== "string" || !Array.isArray(result.matches)) throw new TypeError("Invalid evaluation result.");
  const allowed = new Map(manifest.fixtures.map((item) => [item.media_id, item.revision]));
  const matches = result.matches.filter((item) => allowed.get(item.mediaId) === item.mediaRevision && item.modelId === result.model.id && item.modelVersion === result.model.version && (item.score === undefined || Number.isFinite(item.score)));
  const selected = selectCurrentGalleryMatches({ galleryId, matches, media });
  const scores = new Map(matches.filter((item) => Number.isFinite(item.score)).map((item) => [item.mediaId, item.score]));
  return { evaluationOnly: true, model: result.model, galleryId, matches: selected.map((item) => scores.has(item.id) ? ({ ...item, score: scores.get(item.id) }) : item) };
}
