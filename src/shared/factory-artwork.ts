import { deriveEditableRegionMm, hasPrintableEditableRegion } from "./canvas-editable-region";
import {
	canvasElementIsVisible,
	elementRectOutsideEditableRegion,
	extraIconParamKey,
	extraIconSlotIdFromElementKey,
	freeTextSlotFontSizeMm,
	isExtraIconElementKey,
	isPresetIconElementKey,
	isTextSlotElementKey,
	presetIconSlotIdFromElementKey,
	resolveCanvasElements,
	textSlotIdFromElementKey,
	type CanvasElementKey,
	type CanvasElementRect,
} from "./canvas-element-layout";
import { inferBaseColorFromMaterial, isDarkBaseColor } from "./canvas-color-swatches";
import { findPresetIconDefinition } from "./canvas-preset-icons";
import { CANVAS_PX_PER_MM } from "./canvas-ui";
import {
	CARE_SYMBOL_VIEW_BOX,
	REGISTERED_MARK_VECTORS,
	careSymbolVectors,
	type SymbolShape,
} from "./care-symbol-vectors";
import { canvasContentPolicy } from "./customer-canvas-policy";
import type { DesignItemRecord } from "./design";
import {
	FACTORY_ARTWORK_WARNINGS,
	type FactoryArtworkWarningCode,
} from "./factory-artwork-contract";
import {
	effectiveCareSymbols,
	effectiveContentText,
	listItemDefinitionGaps,
} from "./item-definition";
import { withParamDefaults } from "./item-params";
import { findParamImage, resolveCanvasPreviewImageRefs } from "./param-images";
import type { ProductTypeSpec } from "./product-types";
import {
	DEFAULT_TEXT_STYLE,
	fitSingleLineFontSizeMm,
	resolveFontOption,
	resolveTextStyle,
	type TextStyleField,
} from "./text-styles";

interface ArtworkWarning {
	code: FactoryArtworkWarningCode;
	message: string;
	element?: string;
	detail?: string;
}

export interface FactoryArtworkImageRef {
	assetKey: string;
	paramKey: string;
	source: "upload" | "preset";
}

export type FactoryImageResult =
	| { mimeType: string; bytes: Uint8Array }
	| { warning: Extract<FactoryArtworkWarningCode, `asset_${string}`> };

export type ReadFactoryImage = (
	ref: FactoryArtworkImageRef,
) => Promise<FactoryImageResult>;

export interface FactoryArtwork {
	svg: string;
	warnings: ArtworkWarning[];
}

const HEX_COLOR = /^#[\da-f]{6}$/i;

/** Replaces XML 1.0-invalid characters, including unpaired UTF-16 surrogates. */
function xml(value: string | number): string {
	return String(value)
		.replace(/[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, (ch) =>
			ch === "\t" || ch === "\r" || ch === "\n" ? ch : "\uFFFD",
		)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

function attrs(values: Readonly<Record<string, string | number>>): string {
	return Object.entries(values)
		.map(([key, value]) => `${key}="${xml(value)}"`)
		.join(" ");
}

function rectAttrs(rect: CanvasElementRect, left = 0, top = 0) {
	return {
		x: left + rect.xMm,
		y: top + rect.yMm,
		width: rect.widthMm,
		height: rect.heightMm,
	};
}

function validLength(value: number): boolean {
	return Number.isFinite(value) && value > 0;
}

function vectorGlyph(shapes: readonly SymbolShape[], rect: CanvasElementRect) {
	return `<svg ${attrs(rectAttrs(rect))} viewBox="${CARE_SYMBOL_VIEW_BOX}" preserveAspectRatio="xMidYMid meet">${shapes
		.map(({ tag, attrs: shapeAttrs }) => `<${tag} ${attrs(shapeAttrs)}/>`)
		.join("")}</svg>`;
}

function rasterDataUrl({ mimeType, bytes }: Extract<FactoryImageResult, { bytes: Uint8Array }>) {
	const signature = mimeType === "image/png"
		? [137, 80, 78, 71, 13, 10, 26, 10]
		: mimeType === "image/jpeg" ? [255, 216, 255] : [];
	if (!signature.length || !signature.every((b, i) => bytes[i] === b)) return;
	// Each non-final chunk is a multiple of 3; concatenated base64 has no middle padding.
	const chunks: string[] = [];
	for (let i = 0; i < bytes.length; i += 24_576) {
		chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24_576))));
	}
	return `data:${mimeType};base64,${chunks.join("")}`;
}

/** Approximate the canvas' CSS word wrapping; the SVG still relies on local fonts. */
function wrapText(value: string, width: number, fontSize: number): string[] {
	const lines: string[] = [];
	const capacity = width / fontSize;
	const advance = (ch: string) =>
		ch.trim() === "" ? 0.32 : ch.codePointAt(0)! >= 0x2e80 ? 1 : 0.57;
	for (const paragraph of value.split(/\r\n?|\n/u)) {
		let line = "";
		let units = 0;
		for (const token of paragraph.match(/[^\s\u2E80-\uFFFF]+|[\u2E80-\uFFFF]|\s+/gu) ?? []) {
			const size = [...token].reduce((n, ch) => n + advance(ch), 0);
			if (line && units + size > capacity && token.trim()) {
				lines.push(line.trimEnd());
				line = "";
				units = 0;
			}
			if (!line && !token.trim()) continue;
			for (const ch of token) {
				const charWidth = advance(ch);
				if (line && units + charWidth > capacity && ch.trim()) {
					lines.push(line.trimEnd());
					line = "";
					units = 0;
				}
				line += ch;
				units += charWidth;
			}
		}
		lines.push(line.trimEnd());
	}
	return lines;
}

const CORE_TEXT_FIELDS = [
	"logoText", "brandName", "composition", "careTextZh", "sizeLabel",
] as const satisfies readonly TextStyleField[];
type CoreTextField = typeof CORE_TEXT_FIELDS[number];

function isCoreTextField(key: CanvasElementKey): key is CoreTextField {
	return (CORE_TEXT_FIELDS as readonly string[]).includes(key);
}

function drawText(
	value: string,
	rect: CanvasElementRect,
	style: ReturnType<typeof resolveTextStyle>,
	field?: CoreTextField,
): string {
	const multiline = field === "composition" || field === "careTextZh";
	const effectiveFontSize =
		field === "sizeLabel"
			? fitSingleLineFontSizeMm(
					style.fontSizeMm,
					value,
					rect.widthMm,
					rect.heightMm,
				)
			: style.fontSizeMm;
	const x = rect.xMm + rect.widthMm / 2;
	const lineHeight = effectiveFontSize * (multiline ? 1.375 : 1);
	const lines = multiline
		? wrapText(value, Math.max(rect.widthMm - 0.2, 0), effectiveFontSize)
		: [value.replace(/\s+/gu, " ")];
	const y = rect.yMm + rect.heightMm / 2 - (lines.length - 1) * lineHeight / 2;
	return `<text ${attrs({
		"font-family": resolveFontOption(style.fontFamily).cssFamily,
		"font-size": effectiveFontSize,
		"font-weight": style.bold ? 700 : 400,
		"text-anchor": "middle",
		"dominant-baseline": "central",
		"letter-spacing": field === "logoText" ? effectiveFontSize * 0.025 : 0,
		fill: style.color,
		"xml:space": "preserve",
	})}>${lines.map((line, i) =>
		`<tspan ${attrs({ x, y: y + i * lineHeight })}>${xml(line)}</tspan>`,
	).join("")}</text>`;
}

/** Null indicates that exact physical sizing isn't possible from the saved item. */
export async function buildFactoryArtwork(
	item: DesignItemRecord,
	spec: ProductTypeSpec,
	readImage: ReadFactoryImage,
): Promise<FactoryArtwork | null> {
	const p = withParamDefaults(item.params);
	const { finishedWidthMm: w, finishedHeightMm: h } = p;
	const region = deriveEditableRegionMm(item.materialType, p);
	if (!hasPrintableEditableRegion(region, w, h)) return null;

	const warnings: ArtworkWarning[] = [];
	const warn = (code: FactoryArtworkWarningCode, element?: string, detail?: string) => {
		if (!warnings.some((a) => a.code === code && a.element === element && a.detail === detail)) {
			warnings.push({ code, message: FACTORY_ARTWORK_WARNINGS[code], element, detail });
		}
	};
	const expandedWidth = validLength(p.expandedWidthMm) ? p.expandedWidthMm : null;
	const expandedHeight = validLength(p.expandedHeightMm) ? p.expandedHeightMm : null;
	if (expandedWidth == null || expandedHeight == null) warn("expanded_dimensions_unavailable");
	const straightCut = p.wovenTaxonomy?.wovenFoldMethod
		? p.wovenTaxonomy.wovenFoldMethod === "straight_cut"
		: /直切|无折|平标/u.test(p.foldMethod);
	if (!straightCut || expandedWidth !== w || expandedHeight !== h) warn("unfolded_layout_unavailable");

	const content = item.content;
	const policy = canvasContentPolicy(item.materialType);
	const refs = resolveCanvasPreviewImageRefs(content, spec, {
		material: p.material,
		baseColorHex: content.canvasVisual?.baseColor,
	});
	const gaps = listItemDefinitionGaps(p, content, spec);
	if (gaps.length) warn("definition_incomplete", undefined, gaps.map((gap) => gap.label).join("、"));
	if (refs.material || refs.color || content.uploadSource || p.physicalCaseAssetKey) {
		warn("reference_images_omitted");
	}

	const baseColor = content.canvasVisual?.baseColor ??
		inferBaseColorFromMaterial(p.material) ??
		(item.materialType === "single_end_care_label" ? "#fafafa" : "#f5f2eb");
	const darkSurface = isDarkBaseColor(baseColor);
	const ink = darkSurface ? "#fbfaf6" : DEFAULT_TEXT_STYLE.color;
	const visibility = {
		policy,
		hasLogoImage: Boolean(refs.logo?.assetKey),
		logoImageRequired: gaps.some((gap) => gap.code === "logo_image"),
	};
	const artwork: string[] = [];
	const clipPaths: string[] = [];
	const images = new Map<string, ReturnType<ReadFactoryImage>>();
	const regionFits = [region.left, region.top].every(Number.isFinite) &&
		validLength(region.width) && validLength(region.height);
	if (regionFits) {
		const elements = resolveCanvasElements(
			content, item.materialType, region.width, region.height, policy,
			visibility.hasLogoImage, visibility.logoImageRequired,
		);
		const keys = (Object.keys(elements) as CanvasElementKey[])
			.filter((key) => canvasElementIsVisible(key, visibility, content))
			.sort((a, b) => elements[a].zIndex - elements[b].zIndex);

		for (const key of keys) {
			const rect = elements[key];
			if (![rect.xMm, rect.yMm, rect.widthMm, rect.heightMm, rect.zIndex].every(Number.isFinite)) {
				warn("invalid_layer", key);
				continue;
			}
			const { x, y, width, height } = rectAttrs(rect, region.left, region.top);
			if (x + width <= Math.max(region.left, 0) || x >= Math.min(w, region.left + region.width) ||
				y + height <= Math.max(region.top, 0) || y >= Math.min(h, region.top + region.height)) {
				warn("artwork_clipped", key);
				continue;
			}
			let layer = "";
			if (key === "logoImage" || isExtraIconElementKey(key)) {
				const extra = isExtraIconElementKey(key)
					? findParamImage(content, extraIconParamKey(extraIconSlotIdFromElementKey(key)))
					: undefined;
				const ref = key === "logoImage" ? refs.logo
					: extra && { assetKey: extra.assetKey, paramKey: extra.paramKey, source: "upload" as const };
				if (!ref) continue; // An empty canvas slot is not artwork.
				const cacheKey = JSON.stringify(ref);
				let pending = images.get(cacheKey);
				if (!pending) {
					pending = readImage(ref);
					images.set(cacheKey, pending);
				}
				const asset = await pending;
				if ("warning" in asset) {
					warn(asset.warning, key);
					continue;
				}
				const href = rasterDataUrl(asset);
				if (!href) {
					warn("asset_unsupported", key);
					continue;
				}
				warn("raster_image", key, asset.mimeType);
				layer = `<image ${attrs(rectAttrs(rect))} preserveAspectRatio="xMidYMid meet" xlink:href="${href}"/>`;
			} else if (isPresetIconElementKey(key)) {
				const slotId = presetIconSlotIdFromElementKey(key);
				const presetId = content.presetIconBySlot?.[slotId] ?? "";
				const iconColor = content.presetIconColors?.[slotId];
				const safeColor = iconColor && /^#[0-9a-fA-F]{3,8}$/.test(iconColor) ? iconColor : undefined;
				const def = findPresetIconDefinition(presetId);
				if (def?.category === "line") {
					const { xMm: x, yMm: y, widthMm: width, heightMm: height } = rect;
					const vertical = presetId === "line_vertical";
					const d = vertical ? `M${x + width / 2} ${y}v${height}` : `M${x} ${y + height / 2}h${width}`;
					layer = `<path d="${d}" fill="none" stroke="${safeColor ?? "currentColor"}" stroke-width="${1 / CANVAS_PX_PER_MM}"${presetId === "line_dotted" ? ' stroke-dasharray="0.6 0.4"' : ""}/>`;
				} else {
					const shapes = def?.category === "registered"
						? REGISTERED_MARK_VECTORS
						: def?.category === "care" ? careSymbolVectors(presetId.slice("care_".length)) : undefined;
					if (shapes) {
						const glyphSvg = vectorGlyph(shapes, rect);
						layer = safeColor ? `<g color="${safeColor}">${glyphSvg}</g>` : glyphSvg;
					}
					else warn("unsupported_symbol", key, presetId);
				}
			} else if (key === "careSymbols") {
				const symbols = effectiveCareSymbols(content);
				if (symbols.length && !content.careSymbols?.length) warn("company_preset_content", key);
				const pad = 2 / CANVAS_PX_PER_MM;
				const innerW = Math.max(0, rect.widthMm - 2 * pad);
				const slotW = innerW * Math.min(0.18, 0.94 / symbols.length);
				const gap = innerW * 0.02;
				const size = Math.min(slotW, Math.max(0, rect.heightMm - 2 * pad));
				const left = rect.xMm + (rect.widthMm - symbols.length * slotW - (symbols.length - 1) * gap) / 2;
				layer = symbols.map((id, i) => {
					const shapes = careSymbolVectors(id);
					if (!shapes) {
						warn("unsupported_symbol", key, id);
						return "";
					}
					if (!validLength(size)) return "";
					return vectorGlyph(shapes, {
						...rect,
						xMm: left + i * (slotW + gap) + (slotW - size) / 2,
						yMm: rect.yMm + (rect.heightMm - size) / 2,
						widthMm: size, heightMm: size,
					});
				}).join("");
			} else if (isCoreTextField(key) || isTextSlotElementKey(key)) {
				const field = isTextSlotElementKey(key) ? undefined : key;
				const value = isTextSlotElementKey(key)
					? content.textSlotText?.[textSlotIdFromElementKey(key)]
					: effectiveContentText(content, key);
				if (typeof value !== "string" || !value.trim()) continue;
				if (field && !content[field]?.trim()) warn("company_preset_content", key);
				const slotStyle = isTextSlotElementKey(key)
					? content.textSlotStyles?.[textSlotIdFromElementKey(key)]
					: undefined;
				const style = field
					? resolveTextStyle(content.textStyles, content.companyPresetContent?.textStyles, field)
					: {
							fontFamily: slotStyle?.fontFamily ?? DEFAULT_TEXT_STYLE.fontFamily,
							fontSizeMm: slotStyle?.fontSizeMm ?? freeTextSlotFontSizeMm(rect, value),
							bold: slotStyle?.bold ?? false,
							color: slotStyle?.color ?? ink,
						};
				const hasOwnColor = field
					? Boolean(content.textStyles?.[field]?.color || content.companyPresetContent?.textStyles?.[field]?.color)
					: Boolean(slotStyle?.color);
				const invalidColor = hasOwnColor && !HEX_COLOR.test(style.color);
				if (invalidColor || !validLength(style.fontSizeMm)) warn("invalid_layer", key);
				layer = drawText(value, rect, {
					...style,
					fontSizeMm: validLength(style.fontSizeMm) ? Math.max(0.8, style.fontSizeMm) : DEFAULT_TEXT_STYLE.fontSizeMm,
					color: hasOwnColor && !invalidColor ? style.color
						: field && darkSurface ? "#f5f2eb" : ink,
				}, field);
				warn("live_text");
			}
			if (!layer) continue;
			if (elementRectOutsideEditableRegion(rect, region.width, region.height, 0)) {
				warn("artwork_clipped", key);
			}
			const clipId = `element-clip-${artwork.length}`;
			const clip = isPresetIconElementKey(key) ? "" : ` clip-path="url(#${clipId})"`;
			if (clip) clipPaths.push(`<clipPath id="${clipId}"><rect ${attrs(rectAttrs(rect))}/></clipPath>`);
			artwork.push(`<g data-element="${xml(key)}"${clip}>${layer}</g>`);
		}
	}
	if (Boolean(content.canvasVisual?.borderFrame) && regionFits && region.width > 2 && region.height > 2) {
		const rawBorderColor = content.canvasVisual?.borderFrameColor?.trim();
		const customBorderColor =
			rawBorderColor && HEX_COLOR.test(rawBorderColor)
				? rawBorderColor
				: undefined;
		artwork.unshift(
			`<g data-element="borderFrame"><rect ${attrs({
				x: 0.8,
				y: 0.8,
				width: Math.max(0.2, region.width - 1.6),
				height: Math.max(0.2, region.height - 1.6),
				fill: "none",
				stroke: customBorderColor ?? "currentColor",
				"stroke-width": 0.25,
				opacity: customBorderColor ? 1 : 0.7,
			})}/></g>`,
		);
	}
	if (regionFits && (region.left < 0 || region.top < 0 ||
		region.left + region.width > w || region.top + region.height > h)) {
		warn("artwork_clipped");
	}
	if (!artwork.length) warn("empty_artwork");

	const metadata = {
		version: 1,
		layout: "finished_front",
		units: "mm",
		itemId: item.id,
		materialType: item.materialType,
		finishedMm: { width: w, height: h },
		expandedMm: { width: expandedWidth, height: expandedHeight },
		editableRegionMm: region,
		material: p.material,
		materialId: p.materialId ?? null,
		substrateColor: HEX_COLOR.test(baseColor) ? baseColor : null,
		process: p.process,
		foldMethod: p.foldMethod,
		foldBackMm: p.foldBackMm ?? null,
		// The scalar UI guide is not an authoritative dieline or a two-end fold axis.
		canvasFoldGuide: p.wovenTaxonomy?.wovenFoldMethod === "center_fold"
			? { fromTopMm: h * p.foldLineRatio, referenceOnly: true }
			: null,
		sewPlacement: p.sewPlacement,
		sewEdge: p.sewEdge,
		sewGuideOffsetMm: p.sewGuideOffsetMm,
		seamAllowanceMm: p.seamAllowanceMm,
		safetyInsetMm: p.safetyInsetMm,
		sizePipMm: p.sizePipMm ?? null,
		wovenTaxonomy: p.wovenTaxonomy ?? null,
		wovenSpecSummary: p.wovenSpecSummary ?? null,
		warnings,
	};
	const warningText = [...new Set(warnings.map(({ message }) => message))].join(" ");
	const svg = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
		`<title>${xml(item.name)} — 成品正面工厂稿</title>`,
		`<desc>${xml(`成品 ${w} × ${h} mm；请按 100% 原尺寸打开。材料底色和工艺辅助线仅作记录，不属于印刷图层。${warningText}`)}</desc>`,
		`<metadata id="labelskit-production">${xml(JSON.stringify(metadata))}</metadata>`,
		"<defs>",
		`<clipPath id="finished-clip"><rect ${attrs({ width: w, height: h })}/></clipPath>`,
		`<clipPath id="editable-clip"><rect ${attrs({
			width: regionFits ? region.width : 0,
			height: regionFits ? region.height : 0,
		})}/></clipPath>`,
		...clipPaths,
		"</defs>",
		`<g id="artwork" clip-path="url(#finished-clip)" color="${ink}">`,
		`<g transform="translate(${regionFits ? region.left : 0} ${regionFits ? region.top : 0})" clip-path="url(#editable-clip)">`,
		...artwork,
		"</g></g></svg>",
	].join("\n");
	return { svg, warnings };
}
