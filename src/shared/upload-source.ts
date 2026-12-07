import type { MaterialType } from "./catalog";
import type { ItemContent } from "./item-content";
import { buildCustomItemParams } from "./custom-defaults";

export type UploadFileKind = "logo" | "reference_image" | "legacy_label";

export interface UploadRecognitionFields {
	suggestedMaterialType: MaterialType;
	suggestedWidthMm: number;
	suggestedHeightMm: number;
	suggestedComposition?: string;
	suggestedLanguages: string[];
	confidence: number;
	notes: string[];
}

export interface ItemUploadSource {
	fileName: string;
	mimeType: string;
	kind: UploadFileKind;
	uploadedAt: string;
	/** Mock R2 key — not a production print file */
	assetKey: string;
	recognition: UploadRecognitionFields;
	/** User reviewed OCR / 结构化识别结果 */
	userConfirmedRecognition: boolean;
	/**
	 * User agrees derived params may drive design — raw upload is still not print-ready.
	 */
	userConfirmedForDesign: boolean;
	disclaimer: string;
}

export const UPLOAD_PRODUCTION_DISCLAIMER =
	"上传文件仅作参考；可生产文件须由画板与导出工单生成，不可直接使用原上传件。";

export function mockRecognizeUpload(input: {
	fileName: string;
	mimeType: string;
	kind: UploadFileKind;
	materialType: MaterialType;
}): UploadRecognitionFields {
	const base = buildCustomItemParams(input.materialType);
	const legacy = input.kind === "legacy_label";
	return {
		suggestedMaterialType: input.materialType,
		suggestedWidthMm: base.finishedWidthMm,
		suggestedHeightMm: base.finishedHeightMm,
		suggestedComposition: legacy ? "80% COTTON · 20% POLY（识别 mock）" : undefined,
		suggestedLanguages: legacy ? ["English", "中文"] : ["English"],
		confidence: input.kind === "logo" ? 0.72 : legacy ? 0.81 : 0.65,
		notes: [
			"Phase 8 mock 识别：尺寸与文字为推测值，须人工确认",
			input.fileName.toLowerCase().endsWith(".pdf")
				? "PDF 分层未解析，仅用于预览占位"
				: "位图/PDF 未矢量化工序验证",
		],
	};
}

export function createUploadSource(input: {
	fileName: string;
	mimeType: string;
	kind: UploadFileKind;
	materialType: MaterialType;
	assetKey?: string;
}): ItemUploadSource {
	const recognition = mockRecognizeUpload(input);
	return {
		fileName: input.fileName,
		mimeType: input.mimeType,
		kind: input.kind,
		uploadedAt: new Date().toISOString(),
		assetKey: input.assetKey ?? `mock-upload/${crypto.randomUUID()}`,
		recognition,
		userConfirmedRecognition: false,
		userConfirmedForDesign: false,
		disclaimer: UPLOAD_PRODUCTION_DISCLAIMER,
	};
}

export function applyRecognitionToContent(
	content: ItemContent,
	upload: ItemUploadSource,
): ItemContent {
	const r = upload.recognition;
	return {
		...content,
		uploadSource: upload,
		composition: r.suggestedComposition ?? content.composition,
		languages: r.suggestedLanguages.length
			? r.suggestedLanguages
			: content.languages,
		logoNote: content.logoNote || `参考上传：${upload.fileName}`,
	};
}

export function uploadBlocksLockedProduction(content: ItemContent): string | null {
	const u = content.uploadSource;
	if (!u) return null;
	if (!u.userConfirmedRecognition) {
		return "上传文件的结构化识别尚未经人工确认";
	}
	if (!u.userConfirmedForDesign) {
		return "上传参考尚未确认可用于画板设计（原文件不可作为可生产文件）";
	}
	return null;
}