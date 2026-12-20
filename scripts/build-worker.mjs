import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function workerBuildEnvironment(env) {
	if (env.WORKERS_CI === "1") {
		if (!env.WORKERS_CI_BRANCH) {
			throw new Error("Workers Builds did not supply WORKERS_CI_BRANCH.");
		}
		if (env.WORKERS_CI_BRANCH === "main") {
			if (env.CLOUDFLARE_ENV && env.CLOUDFLARE_ENV !== "production") {
				throw new Error("Workers Builds on main must use CLOUDFLARE_ENV=production.");
			}
			return "production";
		}
	}
	return env.CLOUDFLARE_ENV;
}

function isResourceId(value) {
	const id = typeof value === "string" ? value.replaceAll("-", "") : "";
	return /^[0-9a-f]{32}$/i.test(id) && !/^0{31}/.test(id);
}

export function assertProductionConfig(config) {
	const errors = [];
	if (config.name !== "labelskit" || config.targetEnvironment !== "production" || config.vars?.APP_ENV !== "production") {
		errors.push("expected the labelskit production Worker and APP_ENV=production");
	}
	const db = config.d1_databases?.find(({ binding }) => binding === "DB");
	if (db?.database_name !== "labelskit-db" || !isResourceId(db.database_id)) {
		errors.push("DB must target the production D1 database, not a local placeholder");
	}
	if (config.r2_buckets?.find(({ binding }) => binding === "FILES")?.bucket_name !== "labelskit-files") {
		errors.push("FILES must target the production R2 bucket");
	}
	if (!isResourceId(config.kv_namespaces?.find(({ binding }) => binding === "KV")?.id)) {
		errors.push("KV must have a provisioned namespace ID, not a local placeholder");
	}
	if (config.ai?.binding !== "workersAi") {
		errors.push("the existing workersAi binding is required");
	}
	if (errors.length) throw new Error(`Invalid production Worker config: ${errors.join("; ")}.`);
}

function assertProductionArtifact() {
	// Follow the same redirect that a bare `wrangler deploy` uses.
	const redirect = new URL("../.wrangler/deploy/config.json", import.meta.url);
	const { configPath } = JSON.parse(readFileSync(redirect, "utf8"));
	if (typeof configPath !== "string" || !configPath) {
		throw new Error("Vite did not generate a Wrangler deployment config.");
	}
	const config = JSON.parse(readFileSync(new URL(configPath, redirect), "utf8"));
	assertProductionConfig(config);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	if (process.argv[2] === "--verify-production") {
		assertProductionArtifact();
	} else {
		const environment = workerBuildEnvironment(process.env);
		if (environment) process.env.CLOUDFLARE_ENV = environment;
		// Match `vite build`: run the plugin's app build for both Worker and client.
		const { createBuilder } = await import("vite");
		await (await createBuilder({}, null)).buildApp();
		if (environment === "production") assertProductionArtifact();
	}
}
