import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const WORKFLOW_FILES = [
  '01-daily-planning.json',
  '02-video-production-qa.json',
  '03-approval-publishing.json',
  '04-comments-analytics.json',
];

const EXPECTED_WORKFLOW_IDS = new Set([
  'BitsnlogicWF0001',
  'BitsnlogicWF0002',
  'BitsnlogicWF0003',
  'BitsnlogicWF0004',
]);

test('All 4 n8n workflow JSONs have valid structure, nodes, and connections', async () => {
  for (const file of WORKFLOW_FILES) {
    const raw = await fs.readFile(path.resolve('workflows', file), 'utf8');
    const wf = JSON.parse(raw);

    assert.ok(wf.id && EXPECTED_WORKFLOW_IDS.has(wf.id), `${file} missing expected deterministic workflow id`);
    assert.ok(wf.name && typeof wf.name === 'string', `${file} missing workflow name`);
    assert.ok(Array.isArray(wf.nodes) && wf.nodes.length > 0, `${file} missing nodes`);
    assert.ok(wf.connections && typeof wf.connections === 'object', `${file} missing connections`);

    const nodeNames = new Set();
    for (const node of wf.nodes) {
      assert.ok(node.id, `${file} node missing id`);
      assert.ok(node.name, `${file} node missing name`);
      assert.ok(node.type, `${file} node missing type`);
      assert.ok(typeof node.typeVersion === 'number', `${file} node ${node.name} missing typeVersion`);
      assert.ok(Array.isArray(node.position) && node.position.length === 2, `${file} node ${node.name} invalid position`);
      assert.equal(nodeNames.has(node.name), false, `${file} duplicate node name ${node.name}`);
      nodeNames.add(node.name);
    }

    // Verify all connection sources and targets exist
    for (const [sourceName, portMap] of Object.entries(wf.connections)) {
      assert.ok(nodeNames.has(sourceName), `${file} connection source not found: ${sourceName}`);
      for (const outputs of Object.values(portMap)) {
        for (const branch of outputs) {
          for (const edge of branch) {
            assert.ok(nodeNames.has(edge.node), `${file} connection target not found: ${edge.node}`);
          }
        }
      }
    }

    // Verify every LangChain agent node has an incoming ai_languageModel connection
    const agentTargets = new Set();
    for (const portMap of Object.values(wf.connections)) {
      for (const branch of portMap.ai_languageModel || []) {
        for (const edge of branch) agentTargets.add(edge.node);
      }
    }
    for (const node of wf.nodes) {
      if (node.type === '@n8n/n8n-nodes-langchain.agent') {
        assert.ok(agentTargets.has(node.name), `${file} AI Agent "${node.name}" missing ai_languageModel connection`);
      }
      if (node.type === 'n8n-nodes-base.executeWorkflow') {
        assert.ok(node.typeVersion >= 1.2, `${file} Execute Workflow "${node.name}" should be typeVersion >= 1.2`);
        assert.equal(node.parameters?.workflowId?.mode, 'list', `${file} Execute Workflow "${node.name}" should use mode: list`);
        assert.ok(
          EXPECTED_WORKFLOW_IDS.has(node.parameters?.workflowId?.value),
          `${file} Execute Workflow "${node.name}" target id invalid`,
        );
      }
      if (node.type === 'n8n-nodes-base.executeWorkflowTrigger') {
        assert.ok(node.typeVersion >= 1.1, `${file} Execute Workflow Trigger should be typeVersion >= 1.1`);
        assert.equal(node.parameters?.inputSource, 'passthrough', `${file} Execute Workflow Trigger should use passthrough`);
      }
      assert.notEqual(node.type, '@n8n/n8n-nodes-langchain.lmChatOpenAi', `${file} should use Gemini, not OpenAI`);
    }
    assert.equal(raw.includes('api.openai.com'), false, `${file} should not call api.openai.com`);
    if (Array.isArray(wf.tags)) {
      for (const tag of wf.tags) {
        assert.equal(typeof tag, 'object', `${file} tags must be objects (or empty array) for n8n import`);
      }
    }
  }
});

test('Seed data JSON files and schemas parse cleanly and satisfy required fields', async () => {
  const schemaFiles = [
    'content_map.schema.json',
    'hook_bank.schema.json',
    'lessons.schema.json',
    'runs.schema.json',
    'posted.schema.json',
    'reply_drafts.schema.json',
  ];

  for (const schemaFile of schemaFiles) {
    const schema = JSON.parse(await fs.readFile(path.resolve('schemas', schemaFile), 'utf8'));
    assert.ok(schema.$schema, `${schemaFile} missing $schema`);
    assert.equal(schema.type, 'array', `${schemaFile} root type should be array`);

    const dataFile = schemaFile.replace('.schema.json', '.json');
    const records = JSON.parse(await fs.readFile(path.resolve('data', dataFile), 'utf8'));
    assert.ok(Array.isArray(records), `${dataFile} should be JSON array`);

    const required = schema.items?.required || [];
    for (const rec of records) {
      for (const field of required) {
        assert.ok(field in rec, `${dataFile} record missing required field "${field}"`);
      }
    }
  }
});
