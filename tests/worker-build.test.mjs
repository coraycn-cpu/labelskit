import assert from "node:assert/strict";
import { test } from "node:test";
import { assertProductionConfig, workerBuildEnvironment } from "../scripts/build-worker.mjs";

test("Workers Builds main selects production, without selecting it for local or preview builds", () => {
	assert.equal(workerBuildEnvironment({ WORKERS_CI: "1", WORKERS_CI_BRANCH: "main" }), "production");
	assert.equal(workerBuildEnvironment({ WORKERS_CI: "1", WORKERS_CI_BRANCH: "cursor/feature" }), undefined);
	assert.equal(workerBuildEnvironment({ CI: "true", GITHUB_REF_NAME: "main" }), undefined);
	assert.equal(workerBuildEnvironment({ CLOUDFLARE_ENV: "production" }), "production");
	assert.equal(workerBuildEnvironment({ CLOUDFLARE_ENV: "staging" }), "staging");
	assert.throws(
		() => workerBuildEnvironment({ WORKERS_CI: "1", WORKERS_CI_BRANCH: "main", CLOUDFLARE_ENV: "staging" }),
		/must use CLOUDFLARE_ENV=production/,
	);
	assert.throws(() => workerBuildEnvironment({ WORKERS_CI: "1" }), /WORKERS_CI_BRANCH/);
});

const config = {
	name: "labelskit",
	targetEnvironment: "production",
	vars: { APP_ENV: "production" },
	d1_databases: [{ binding: "DB", database_name: "labelskit-db", database_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }],
	r2_buckets: [{ binding: "FILES", bucket_name: "labelskit-files" }],
	kv_namespaces: [{ binding: "KV", id: "abcdef0123456789abcdef0123456789" }],
	ai: { binding: "workersAi" },
};

test("production preflight rejects development artifacts and placeholder IDs even if marked production", () => {
	assert.doesNotThrow(() => assertProductionConfig(config));
	assert.throws(
		() => assertProductionConfig({ ...config, targetEnvironment: undefined, vars: { APP_ENV: "development" } }),
		/APP_ENV=production/,
	);
	assert.throws(
		() => assertProductionConfig({ ...config, kv_namespaces: [{ binding: "KV", id: "00000000000000000000000000000001" }] }),
		/KV must have a provisioned namespace ID/,
	);
	assert.throws(
		() => assertProductionConfig({ ...config, d1_databases: [{ ...config.d1_databases[0], database_id: "00000000-0000-0000-0000-000000000001" }] }),
		/DB must target the production D1 database/,
	);
	assert.throws(
		() => assertProductionConfig({ ...config, r2_buckets: [{ binding: "FILES", bucket_name: "labelskit-files-local" }] }),
		/FILES must target the production R2 bucket/,
	);
	assert.throws(() => assertProductionConfig({ ...config, ai: undefined }), /workersAi binding is required/);
});
