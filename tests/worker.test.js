import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

test('tech-shorts HTTP worker renders mock episode and serves artifacts', async () => {
  const tempOut = await fs.mkdtemp(path.join(os.tmpdir(), 'bitsnlogic-worker-'));
  process.env.TECH_SHORTS_MOCK = 'true';
  process.env.TECH_SHORTS_OUTPUT_DIR = tempOut;

  const { createWorkerServer } = await import('../worker/server.js');
  const server = createWorkerServer();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(healthJson.mock, true);

    const renderRes = await fetch(`${baseUrl}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        episodeId: 'e01',
        style: 'box-world',
        voice: 'af_heart',
        topic: 'Why progress bars stall at 99%',
        script: { lines: ['Line 1', 'Line 2'], word_count: 180, estimated_seconds: 54 },
      }),
    });
    assert.equal(renderRes.status, 200);
    const renderJson = await renderRes.json();
    assert.equal(renderJson.ok, true);
    assert.equal(renderJson.episodeId, 'e01');
    assert.ok(renderJson.contactSheetBase64.length > 10);

    const mp4Res = await fetch(`${baseUrl}/artifacts/e01/e01.mp4`);
    assert.equal(mp4Res.status, 200);
    const mp4Text = await mp4Res.text();
    assert.match(mp4Text, /MOCK_MP4_e01/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempOut, { recursive: true, force: true });
  }
});
