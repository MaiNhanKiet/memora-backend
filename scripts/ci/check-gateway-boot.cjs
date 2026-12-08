#!/usr/bin/env node
/**
 * Boots the built API Gateway and asks for /health/live and the OpenAPI document.
 * Catches errors that only appear at runtime (for example a DTO class referenced
 * before it is declared), which typecheck and webpack build do not report.
 *
 * Needs `nest build api-gateway` first. Runs in an empty temp folder with a
 * minimal environment, so the repository `.env` is never loaded.
 */
'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const entry = path.join(root, 'dist', 'apps', 'api-gateway', 'main.js');
const TIMEOUT_MS = 45_000;
const DUMMY_SECRET = '0123456789abcdef0123456789abcdef';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function systemEnv() {
  const keys = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME'];
  return Object.fromEntries(
    keys.filter((key) => process.env[key]).map((key) => [key, process.env[key]]),
  );
}

async function waitFor(url, child, deadline) {
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`gateway exited with code ${child.exitCode}`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`no answer from ${url}`);
}

async function main() {
  if (!fs.existsSync(entry)) {
    throw new Error('dist/apps/api-gateway/main.js is missing: build it first');
  }
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'memora-boot-'));
  fs.cpSync(path.join(root, 'proto'), path.join(workDir, 'proto'), {
    recursive: true,
  });
  const port = await freePort();
  let log = '';
  const child = spawn(process.execPath, [entry], {
    cwd: workDir,
    env: {
      ...systemEnv(),
      NODE_ENV: 'production',
      API_GATEWAY_PORT: String(port),
      SWAGGER_ENABLED: 'true',
      IAM_GRPC_URL: 'iam-service:50051',
      IAM_INTERNAL_GRPC_SECRET: DUMMY_SECRET,
      EXPERIENCE_GRPC_URL: 'experience-service:50054',
      EXPERIENCE_INTERNAL_GRPC_SECRET: DUMMY_SECRET,
    },
  });
  const collect = (chunk) => {
    log = (log + chunk).slice(-6000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  try {
    const deadline = Date.now() + TIMEOUT_MS;
    const base = `http://127.0.0.1:${port}`;
    await waitFor(`${base}/health/live`, child, deadline);
    const docs = await (
      await waitFor(`${base}/api/docs-json`, child, deadline)
    ).json();
    const operations = Object.values(docs.paths).reduce(
      (total, item) =>
        total +
        Object.keys(item).filter((method) =>
          ['get', 'post', 'put', 'patch', 'delete'].includes(method),
        ).length,
      0,
    );
    console.log(`gateway boot ok: ${operations} operations`);
  } catch (error) {
    console.error(log.trim().split(/\r?\n/).slice(-18).join('\n'));
    throw error;
  } finally {
    if (child.exitCode === null) {
      const closed = new Promise((resolve) => child.once('close', resolve));
      child.kill();
      await closed;
    }
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`gateway boot failed: ${error.message}`);
  process.exitCode = 1;
});
