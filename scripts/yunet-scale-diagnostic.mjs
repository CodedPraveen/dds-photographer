#!/usr/bin/env node

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import sharp from "sharp";

import { normalizeDevelopmentImage } from "../src/features/private-gallery/server/face-search-client.mjs";

function usage() {
  console.error(
    "Usage: node --conditions=react-server scripts/yunet-scale-diagnostic.mjs <selfie> [--crop=x,y,w,h] [--python=python] [--manifest=path] [--model-dir=path]",
  );
}

function option(name, fallback) {
  const value = process.argv.find((argument) => argument.startsWith(`${name}=`));
  return value ? value.slice(name.length + 1) : fallback;
}

function parseCrop(value) {
  if (!value) return null;
  const numbers = value.split(",").map(Number);
  if (numbers.length !== 4 || numbers.some((number) => !Number.isInteger(number) || number < 0))
    throw new Error("crop must be x,y,width,height using non-negative integers");
  if (!numbers[2] || !numbers[3]) throw new Error("crop width and height must be positive");
  return { left: numbers[0], top: numbers[1], width: numbers[2], height: numbers[3] };
}

function runPython(python, cwd, manifest, modelDir, files) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      python,
      ["-m", "development.scale_experiment", "--manifest", manifest, "--model-dir", modelDir, ...files],
      { cwd, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(stderr.trim() || `Python diagnostic exited with ${code}`));
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error("Python diagnostic returned invalid metadata"));
      }
    });
  });
}

async function main() {
  const input = process.argv[2];
  if (!input || input.startsWith("--")) {
    usage();
    return 2;
  }
  const crop = parseCrop(option("--crop", null));
  const python = option("--python", process.platform === "win32" ? "python" : "python3");
  const manifest = option("--manifest", path.resolve("ai-service/evaluation/models.json"));
  const modelDir = option("--model-dir", path.resolve("ai-service/evaluation/models"));
  const workspace = path.resolve("ai-service");
  const temporary = await mkdtemp(path.join(os.tmpdir(), "dds-yunet-scale-"));
  try {
    const normalized = await normalizeDevelopmentImage(await readFile(path.resolve(input)));
    const metadata = await sharp(normalized).metadata();
    const candidates = [
      ["original", normalized],
      ["resized-864x1152", await normalizeDevelopmentImage(await sharp(normalized).resize({ width: 864, height: 1152, fit: "fill" }).png().toBuffer())],
      ["resized-768x1024", await normalizeDevelopmentImage(await sharp(normalized).resize({ width: 768, height: 1024, fit: "fill" }).png().toBuffer())],
      ["resized-720x960", await normalizeDevelopmentImage(await sharp(normalized).resize({ width: 720, height: 960, fit: "fill" }).png().toBuffer())],
      ["resized-640x853", await normalizeDevelopmentImage(await sharp(normalized).resize({ width: 640, height: 853, fit: "fill" }).png().toBuffer())],
      ["resized-576x768", await normalizeDevelopmentImage(await sharp(normalized).resize({ width: 576, height: 768, fit: "fill" }).png().toBuffer())],
      ["resized-512x683", await normalizeDevelopmentImage(await sharp(normalized).resize({ width: 512, height: 683, fit: "fill" }).png().toBuffer())],
      ["resized-480x640", await normalizeDevelopmentImage(await sharp(normalized).resize({ width: 480, height: 640, fit: "fill" }).png().toBuffer())],
    ];
    if (crop) {
      if (crop.left + crop.width > metadata.width || crop.top + crop.height > metadata.height)
        throw new Error("crop is outside normalized image bounds");
      candidates.push(["crop", await normalizeDevelopmentImage(await sharp(normalized).extract(crop).png().toBuffer())]);
    }
    const files = [];
    for (const [label, bytes] of candidates) {
      const file = path.join(temporary, `${label}.png`);
      await writeFile(file, bytes);
      files.push(file);
    }
    const results = await runPython(python, workspace, manifest, modelDir, files);
    console.log(JSON.stringify({ normalized_dimensions: { width: metadata.width, height: metadata.height }, results }, null, 2));
    return 0;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
