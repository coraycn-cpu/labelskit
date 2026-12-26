import { isMainLabelType } from "../../shared/catalog";
import type { DesignItemRecord } from "../../shared/design";
import { primaryLogoImageParamKey } from "../../shared/item-definition";
import { getCodeProductTypeSpec } from "../../shared/product-types";
import { patchDesignItemContent, uploadParamImage } from "./projects-api";

const STORAGE_KEY = "labelskit.brandDraft.v1";

export interface BrandDraft {
	brandName: string;
	logoDataUrl: string | null;
	logoFileName?: string;
}

const DEFAULT_DRAFT: BrandDraft = {
	brandName: "STUDIO K",
	logoDataUrl: null,
};

export function hasSavedBrandDraft(): boolean {
	try {
		return Boolean(window.sessionStorage.getItem(STORAGE_KEY));
	} catch {
		return false;
	}
}

export function loadBrandDraft(): BrandDraft {
	try {
		const raw = window.sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return DEFAULT_DRAFT;
		const parsed = JSON.parse(raw) as Partial<BrandDraft>;
		return {
			brandName:
				typeof parsed.brandName === "string"
					? parsed.brandName
					: DEFAULT_DRAFT.brandName,
			logoDataUrl:
				typeof parsed.logoDataUrl === "string" &&
				parsed.logoDataUrl.startsWith("data:image/")
					? parsed.logoDataUrl
					: null,
			logoFileName:
				typeof parsed.logoFileName === "string" ? parsed.logoFileName : undefined,
		};
	} catch {
		return DEFAULT_DRAFT;
	}
}

export function saveBrandDraft(draft: BrandDraft): void {
	try {
		window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
	} catch {
		// Ignore quota errors (e.g. very large local preview image).
	}
}

export function dataUrlToFile(dataUrl: string, fallbackName = "brand-logo.png"): File | null {
	try {
		const comma = dataUrl.indexOf(",");
		if (comma < 0) return null;
		const header = dataUrl.slice(0, comma);
		const body = dataUrl.slice(comma + 1);
		const mimeMatch = /^data:(image\/[a-zA-Z0-9+.-]+)/.exec(header);
		const mimeType = mimeMatch?.[1] ?? "image/png";
		const isBase64 = header.includes(";base64");
		const binary = isBase64 ? window.atob(body) : decodeURIComponent(body);
		const bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i += 1) {
			bytes[i] = binary.charCodeAt(i);
		}
		return new File([bytes], fallbackName, { type: mimeType });
	} catch {
		return null;
	}
}

/**
 * Applies the customer's homepage/configurator brand text and uploaded logo image
 * to newly created project items so the canvas renders them immediately.
 */
export async function applyBrandDraftToProject(
	projectId: string,
	items: readonly DesignItemRecord[],
	draft: {
		brandName?: string;
		logoDataUrl?: string | null;
		logoFileName?: string;
		includeText?: boolean;
		includeImage?: boolean;
	},
): Promise<void> {
	const cleanBrand = draft.brandName?.trim() ?? "";
	const logoFile =
		draft.includeImage !== false && draft.logoDataUrl
			? dataUrlToFile(draft.logoDataUrl, draft.logoFileName || "brand-logo.png")
			: null;

	for (const item of items) {
		const isMain = isMainLabelType(item.materialType);
		if (draft.includeText !== false && cleanBrand && isMain) {
			await patchDesignItemContent(projectId, item.id, {
				logoText: cleanBrand,
				brandName: cleanBrand,
			});
		}

		if (logoFile && item.materialType !== "single_end_size_label") {
			const spec = getCodeProductTypeSpec(item.materialType);
			const logoParamKey =
				primaryLogoImageParamKey(spec) ??
				(item.materialType === "single_end_care_label"
					? "extraIcon_logo"
					: undefined);
			if (logoParamKey) {
				await uploadParamImage(projectId, item.id, logoParamKey, logoFile);
			}
		}
	}
}
