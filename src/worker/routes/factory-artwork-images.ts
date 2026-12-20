import type { DesignItemRecord } from "../../shared/design";
import type { ReadFactoryImage } from "../../shared/factory-artwork";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_ARTWORK_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_READS = 9; // One logo and the eight canvas image slots.

/** Project content is editable, so an asset reference alone does not grant R2 access. */
export function factoryArtworkImageReader(
	files: R2Bucket | undefined,
	item: Pick<DesignItemRecord, "projectId" | "id" | "materialType">,
): ReadFactoryImage {
	let imageBytes = 0;
	let reads = 0;
	return async ({ assetKey, paramKey, source }) => {
		if (typeof assetKey !== "string" || !/^[\w-]+$/u.test(paramKey)) {
			return { warning: "asset_blocked" };
		}
		const prefix = source === "preset"
			? `product-types/${item.materialType}/preset-images/${paramKey}/`
			: `projects/${item.projectId}/items/${item.id}/params/${paramKey}/`;
		const suffix = assetKey.slice(prefix.length).split("/");
		if (!assetKey.startsWith(prefix) ||
			suffix.length !== (source === "preset" ? 2 : 1) ||
			suffix.some((segment) => !segment || segment === "." || segment === "..")) {
			return { warning: "asset_blocked" };
		}
		if (!files) return { warning: "asset_unavailable" };
		if (reads >= MAX_IMAGE_READS || imageBytes >= MAX_ARTWORK_IMAGE_BYTES) {
			return { warning: "asset_too_large" };
		}
		reads++;
		try {
			const metadata = await files.head(assetKey);
			if (!metadata) return { warning: "asset_unavailable" };
			const mimeType = metadata.httpMetadata?.contentType?.toLowerCase();
			if (mimeType !== "image/png" && mimeType !== "image/jpeg") {
				return { warning: "asset_unsupported" };
			}
			const limit = Math.min(MAX_IMAGE_BYTES, MAX_ARTWORK_IMAGE_BYTES - imageBytes);
			if (metadata.size > limit) return { warning: "asset_too_large" };
			if (metadata.size <= 0) return { warning: "asset_unsupported" };
			const stored = await files.get(assetKey, {
				onlyIf: { etagMatches: metadata.etag },
				range: { offset: 0, length: metadata.size },
			});
			if (!stored || !("body" in stored)) return { warning: "asset_unavailable" };
			if (stored.size > limit) {
				await stored.body.cancel();
				return { warning: "asset_too_large" };
			}
			const bytes = new Uint8Array(await stored.arrayBuffer());
			imageBytes += bytes.byteLength;
			return bytes.byteLength === metadata.size
				? { mimeType, bytes }
				: { warning: "asset_unavailable" };
		} catch {
			return { warning: "asset_unavailable" };
		}
	};
}
