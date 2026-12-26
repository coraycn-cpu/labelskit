import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
	inferBaseColorFromMaterial,
	isDarkBaseColor,
} from "../../shared/canvas-color-swatches";
import { presetIconIdForCareSymbol } from "../../shared/care-symbol-glyphs";
import {
	CARE_SYMBOL_LABELS,
	findCareSymbolDefinition,
} from "../../shared/care-symbols";
import { PRODUCT_TYPE_LABELS } from "../../shared/catalog";
import { detectCanvasConflicts } from "../../shared/canvas-conflicts";
import { canvasContentPolicy } from "../../shared/customer-canvas-policy";
import type { DesignItemRecord, DesignProjectRecord } from "../../shared/design";
import {
	effectiveCareSymbols,
	effectiveContentText,
} from "../../shared/item-definition";
import {
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../shared/materials";
import {
	paramImageFileUrl,
	resolveCanvasPreviewImages,
} from "../../shared/param-images";
import { getCodeProductTypeSpec } from "../../shared/product-types";
import { projectStatusLabel } from "../../shared/project-status";
import type { ProjectQuoteResponse } from "../../shared/quote";
import { collectPresetIconSlotIds } from "../../shared/canvas-element-layout";
import {
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
} from "../../shared/sew-guide-geometry";
import {
	resolveFontOption,
	resolveTextStyle,
	textStyleToCss,
	type TextStyleField,
} from "../../shared/text-styles";
import { GuideLegend } from "../components/GuideLegend";
import { SewGuideOverlaySvg } from "../components/SewGuideOverlaySvg";
import { PresetIconGlyph } from "../components/canvas/PresetIconGlyph";
import { fetchCatalogMaterials } from "../lib/catalog-api";
import {
	loadCustomerContact,
	saveCustomerContact,
} from "../lib/customer-contact";
import {
	explainProjectError,
	fetchProjectBundle,
	fetchProjectQuote,
	submitProject,
} from "../lib/projects-api";

function formatUsd(cents: number): string {
	return `$${(cents / 100).toFixed(2)}`;
}

function ItemProofCard({
	item,
	materials,
	showSewGuides,
}: {
	item: DesignItemRecord;
	materials: readonly MaterialRecord[];
	showSewGuides: boolean;
}) {
	const typeLabel = PRODUCT_TYPE_LABELS[item.materialType] ?? item.materialType;
	const params = item.params;
	const content = item.content;
	const baseColor =
		content.canvasVisual?.baseColor ??
		inferBaseColorFromMaterial(params.material) ??
		(item.materialType === "single_end_care_label" ? "#fafafa" : "#f5f2eb");
	const isDark = isDarkBaseColor(baseColor);
	const defaultTextColor = isDark ? "#fbfaf6" : "#252422";

	const isCare = item.materialType === "single_end_care_label";
	const isSize = item.materialType === "single_end_size_label";
	const hasBorderFrame = Boolean(content.canvasVisual?.borderFrame);
	const rawBorderFrameColor = content.canvasVisual?.borderFrameColor?.trim();
	const borderFrameColor =
		rawBorderFrameColor && /^#[0-9a-f]{6}$/i.test(rawBorderFrameColor)
			? rawBorderFrameColor
			: undefined;

	const w = Math.max(1, params.finishedWidthMm);
	const h = Math.max(1, params.finishedHeightMm);
	const scale = isCare
		? Math.min(240 / w, 250 / h)
		: Math.min(240 / w, 180 / h);
	const boxW = Math.max(isCare ? 136 : 84, Math.round(w * scale));
	const boxH = Math.max(isCare ? 220 : 60, Math.round(h * scale));
	const sewGeom = computeSewGuideGeometryMm({
		widthMm: w,
		heightMm: h,
		fixMethod: resolveFixMethodForItem(
			item.materialType,
			params.wovenTaxonomy?.fixMethod,
		),
		foldBackMm: params.foldBackMm,
		seamAllowanceMm: params.seamAllowanceMm,
	});
	const stitchInsetPx = Math.ceil(sewGeom.stitchInsetMm * scale) + 4;
	const padTop = sewGeom.stitchLines.some((l) => l.side === "top")
		? Math.max(isCare ? 10 : 8, stitchInsetPx)
		: isCare
			? 10
			: 8;
	const padBottom = sewGeom.stitchLines.some((l) => l.side === "bottom")
		? Math.max(isCare ? 10 : 8, stitchInsetPx)
		: isCare
			? 10
			: 8;
	const padLeft = sewGeom.stitchLines.some((l) => l.side === "left")
		? Math.max(isCare ? 8 : 12, stitchInsetPx)
		: isCare
			? 8
			: 12;
	const padRight = sewGeom.stitchLines.some((l) => l.side === "right")
		? Math.max(isCare ? 8 : 12, stitchInsetPx)
		: isCare
			? 8
			: 12;

	const policy = canvasContentPolicy(item.materialType);
	const spec = getCodeProductTypeSpec(item.materialType);
	const previewImages = resolveCanvasPreviewImages(content, spec, {
		material: params.material,
		baseColorHex: content.canvasVisual?.baseColor,
	});
	const effectiveMaterialTextureUrl =
		previewImages.materialTextureUrl ??
		resolveMaterialTextureUrl(materials, {
			materialId: params.materialId,
			materialName: params.material,
		});
	const dismissed = new Set(content.dismissedCanvasElementKeys ?? []);
	const extraIconImages = (content.paramImages ?? [])
		.filter((img) => img.paramKey.startsWith("extraIcon_"))
		.map((img) => ({
			paramKey: img.paramKey,
			url: paramImageFileUrl(img.assetKey),
			fileName: img.fileName,
		}));
	const careLogoUrl =
		(previewImages.logoUrl && !dismissed.has("logoImage")
			? previewImages.logoUrl
			: undefined) ?? extraIconImages[0]?.url;
	const extraIconsExcludingCareLogo =
		previewImages.logoUrl && !dismissed.has("logoImage")
			? extraIconImages
			: extraIconImages.slice(1);
	const presetIconSlots = collectPresetIconSlotIds(content)
		.map((slotId) => ({
			slotId,
			presetIconId: content.presetIconBySlot?.[slotId] ?? "",
			color: content.presetIconColors?.[slotId] || defaultTextColor,
		}))
		.filter((entry) => Boolean(entry.presetIconId));
	const extraTextEntries = (content.textSlotIds ?? [])
		.map((id) => ({ id, text: content.textSlotText?.[id]?.trim() ?? "" }))
		.filter((entry) => Boolean(entry.text));
	const careHeaderEntries = extraTextEntries.filter(
		(entry) => entry.id === "brand" || entry.id === "subtitle",
	);
	const otherExtraEntries = extraTextEntries.filter(
		(entry) => entry.id !== "brand" && entry.id !== "subtitle",
	);

	const slotTextStyle = (slotId: string) => {
		const s = content.textSlotStyles?.[slotId];
		return {
			fontFamily: s?.fontFamily
				? resolveFontOption(s.fontFamily).cssFamily
				: undefined,
			fontWeight: s?.bold ? 700 : 400,
			color: s?.color || defaultTextColor,
		};
	};

	const fieldStyle = (field: TextStyleField) => {
		const resolved = resolveTextStyle(
			content.textStyles,
			content.companyPresetContent?.textStyles,
			field,
		);
		const css = textStyleToCss(resolved, scale);
		const hasOwnColor =
			Boolean(content.textStyles?.[field]?.color) ||
			Boolean(content.companyPresetContent?.textStyles?.[field]?.color);
		return {
			...css,
			fontSize: isCare
				? Math.max(10, Math.min(13, css.fontSize))
				: Math.max(10, css.fontSize),
			color: hasOwnColor ? css.color : defaultTextColor,
		};
	};

	const sizeText = effectiveContentText(content, "sizeLabel");
	const logoText = effectiveContentText(content, "logoText");
	const composition = effectiveContentText(content, "composition");
	const careTextZh = effectiveContentText(content, "careTextZh");
	const careSymbols = effectiveCareSymbols(content);
	const presetIconsRow =
		presetIconSlots.length > 0 ? (
			<div
				data-proof-preset-icons=""
				className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5"
			>
				{presetIconSlots.map((entry) => (
					<span
						key={entry.slotId}
						className="inline-flex h-4 w-4 shrink-0 items-center justify-center"
						style={{ color: entry.color }}
					>
						<PresetIconGlyph
							presetIconId={entry.presetIconId}
							className="h-full w-full"
						/>
					</span>
				))}
			</div>
		) : null;

	return (
		<article className="grid gap-4 rounded-[var(--radius-sm)] border border-line bg-paper p-5 sm:grid-cols-12">
			<div className="flex flex-col items-center justify-center rounded-[var(--radius-sm)] border border-line bg-linen/70 p-4 sm:col-span-5">
				<div
					data-proof-label-card=""
					className="relative isolate flex flex-col items-center justify-center overflow-hidden border text-center shadow-xs"
					style={{
						backgroundColor: baseColor,
						color: defaultTextColor,
						borderColor: isDark ? "rgba(251,250,246,0.35)" : "#cfc8bb",
						width: boxW,
						minHeight: boxH,
						paddingTop: padTop,
						paddingBottom: padBottom,
						paddingLeft: padLeft,
						paddingRight: padRight,
					}}
				>
					{effectiveMaterialTextureUrl ? (
						<div
							data-proof-material-texture
							data-texture-url={effectiveMaterialTextureUrl}
							aria-hidden
							className="pointer-events-none absolute inset-0"
							style={{
								backgroundImage: `url(${effectiveMaterialTextureUrl})`,
								backgroundSize: "cover",
								backgroundPosition: "center",
								mixBlendMode: isDark ? "soft-light" : "multiply",
								opacity: isDark ? 0.42 : 0.72,
							}}
						/>
					) : null}
					<SewGuideOverlaySvg
						geometry={sewGeom}
						widthMm={w}
						heightMm={h}
						pixelWidth={boxW}
						pixelHeight={boxH}
						darkSurface={isDark}
						showSeamGuides={showSewGuides}
						zIndexClass="z-20"
					/>
					<div
						data-proof-content=""
						data-proof-border-frame={hasBorderFrame ? "" : undefined}
						style={
							hasBorderFrame && borderFrameColor
								? { borderColor: borderFrameColor }
								: undefined
						}
						className={`relative z-10 flex w-full flex-col items-center justify-center gap-1 ${
							hasBorderFrame
								? borderFrameColor
									? "border px-1.5 py-1.5"
									: "border border-current/55 px-1.5 py-1.5"
								: ""
						}`}
					>
					{isSize ? (
						<>
							<span
								className="tracking-wide"
								style={fieldStyle("sizeLabel")}
							>
								{sizeText || "M"}
							</span>
							{extraTextEntries.map((entry) => (
								<span
									key={entry.id}
									className="text-[length:var(--text-mark)]"
									style={slotTextStyle(entry.id)}
								>
									{entry.text}
								</span>
							))}
							{extraIconImages.length > 0 ? (
								<div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
									{extraIconImages.map((img) => (
										<img
											key={img.paramKey}
											src={img.url}
											alt={img.fileName}
											className="max-h-8 max-w-full object-contain"
										/>
									))}
								</div>
							) : null}
							{presetIconsRow}
						</>
					) : isCare ? (
						<div className="flex w-full flex-col items-center gap-1 text-[10px]">
							{careLogoUrl ? (
								<img
									data-proof-care-logo=""
									src={careLogoUrl}
									alt={content.brandName || logoText || "Logo"}
									className="min-h-4 min-w-4 max-h-10 max-w-full object-contain"
								/>
							) : null}
							{careHeaderEntries.length > 0 ? (
								<div className="w-full space-y-0.5 border-b border-dashed border-current/35 pb-1.5">
									{careHeaderEntries.map((entry) => (
										<span
											key={entry.id}
											className={
												entry.id === "brand"
													? "block max-w-full break-words text-[12px] leading-tight tracking-[0.06em] uppercase"
													: "block max-w-full break-words text-[10px] leading-tight opacity-80"
											}
											style={slotTextStyle(entry.id)}
										>
											{entry.text}
										</span>
									))}
								</div>
							) : null}
							{!dismissed.has("sizeLabel") && sizeText ? (
								<span style={fieldStyle("sizeLabel")}>{sizeText}</span>
							) : null}
							{!dismissed.has("composition") && composition ? (
								<p
									className="text-[11px] font-medium leading-snug"
									style={fieldStyle("composition")}
								>
									{composition}
								</p>
							) : null}
							{!dismissed.has("careTextZh") && careTextZh ? (
								<p
									className="whitespace-pre-line text-[10px] leading-snug opacity-85"
									style={fieldStyle("careTextZh")}
								>
									{careTextZh}
								</p>
							) : null}
							{!dismissed.has("careSymbols") && careSymbols.length > 0 ? (
								<div
									data-proof-care-symbols
									className="flex flex-nowrap items-center justify-center gap-1.5 pt-1"
								>
									{careSymbols.map((id) => {
										const presetId = presetIconIdForCareSymbol(id);
										return presetId ? (
											<span
												key={id}
												title={CARE_SYMBOL_LABELS[id] ?? id}
												className="inline-flex h-4 w-4 shrink-0 items-center justify-center"
											>
												<PresetIconGlyph
													presetIconId={presetId}
													className="h-full w-full"
												/>
											</span>
										) : (
											<span key={id} className="shrink-0 opacity-85">
												{findCareSymbolDefinition(id)?.glyph ??
													CARE_SYMBOL_LABELS[id] ??
													id}
											</span>
										);
									})}
								</div>
							) : null}
							{otherExtraEntries.map((entry) => (
								<span key={entry.id} style={slotTextStyle(entry.id)}>
									{entry.text}
								</span>
							))}
							{extraIconsExcludingCareLogo.length > 0 ? (
								<div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
									{extraIconsExcludingCareLogo.map((img) => (
										<img
											key={img.paramKey}
											src={img.url}
											alt={img.fileName}
											className="max-h-8 max-w-full object-contain"
										/>
									))}
								</div>
							) : null}
							{presetIconsRow}
						</div>
					) : (
						<>
							{policy.logoImage &&
							previewImages.logoUrl &&
							!dismissed.has("logoImage") ? (
								<img
									src={previewImages.logoUrl}
									alt={content.brandName || logoText || "Logo"}
									className="min-h-4 min-w-4 max-h-12 max-w-full object-contain"
								/>
							) : null}
							{!dismissed.has("logoText") && logoText ? (
								<span
									className="max-w-full truncate tracking-[0.06em]"
									style={fieldStyle("logoText")}
								>
									{logoText}
								</span>
							) : null}
							{extraTextEntries.length > 0
								? extraTextEntries.map((entry) => (
										<span
											key={entry.id}
											className="max-w-full truncate text-[length:var(--text-mark)]"
											style={slotTextStyle(entry.id)}
										>
											{entry.text}
										</span>
									))
								: content.logoNote ? (
										<span className="max-w-full truncate text-[length:var(--text-mark)] opacity-75">
											{content.logoNote}
										</span>
									) : null}
							{extraIconImages.length > 0 ? (
								<div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
									{extraIconImages.map((img) => (
										<img
											key={img.paramKey}
											src={img.url}
											alt={img.fileName}
											className="max-h-8 max-w-full object-contain"
										/>
									))}
								</div>
							) : null}
							{presetIconsRow}
						</>
					)}
					</div>
				</div>
				<p className="mt-2 text-[length:var(--text-mark)] text-brown tabular-nums">
					{params.finishedWidthMm} × {params.finishedHeightMm} mm
				</p>
			</div>

			<div className="sm:col-span-7">
				<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
					<h3 className="font-display text-[length:var(--text-module)] text-ink">
						{typeLabel}
					</h3>
					<span className="rounded-[var(--radius-sm)] border border-line bg-linen px-2 py-0.5 text-[length:var(--text-mark)] text-brown">
						{params.quantity} pcs
					</span>
				</div>
				<dl className="divide-y divide-line border border-line bg-white text-[length:var(--text-meta)]">
					<div className="grid grid-cols-3 gap-2 px-3 py-2">
						<dt className="text-brown">材质</dt>
						<dd className="col-span-2 text-ink">{params.material}</dd>
					</div>
					<div className="grid grid-cols-3 gap-2 px-3 py-2">
						<dt className="text-brown">工艺</dt>
						<dd className="col-span-2 text-ink">{params.process || "—"}</dd>
					</div>
					<div className="grid grid-cols-3 gap-2 px-3 py-2">
						<dt className="text-brown">成品尺寸</dt>
						<dd className="col-span-2 text-ink tabular-nums">
							{params.finishedWidthMm} × {params.finishedHeightMm} mm
						</dd>
					</div>
					<div className="grid grid-cols-3 gap-2 px-3 py-2">
						<dt className="text-brown">展开尺寸</dt>
						<dd className="col-span-2 text-ink tabular-nums">
							{params.expandedWidthMm} × {params.expandedHeightMm} mm
						</dd>
					</div>
					<div className="grid grid-cols-3 gap-2 px-3 py-2">
						<dt className="text-brown">折法与车缝</dt>
						<dd className="col-span-2 text-ink">
							{params.foldMethod} · {params.sewPlacement}
						</dd>
					</div>
					<div className="grid grid-cols-3 gap-2 px-3 py-2">
						<dt className="text-brown">折回 / 缝份</dt>
						<dd className="col-span-2 text-ink">
							折回 {params.foldBackMm ?? 0} mm · 缝份 {params.seamAllowanceMm ?? 0} mm
						</dd>
					</div>
					{isSize && sizeText ? (
						<div className="grid grid-cols-3 gap-2 px-3 py-2">
							<dt className="text-brown">尺码文案</dt>
							<dd className="col-span-2 text-ink">{sizeText}</dd>
						</div>
					) : null}
					{composition && isCare ? (
						<div className="grid grid-cols-3 gap-2 px-3 py-2">
							<dt className="text-brown">成分说明</dt>
							<dd className="col-span-2 text-ink">{composition}</dd>
						</div>
					) : null}
				</dl>
			</div>
		</article>
	);
}

export function ProofPage() {
	const { projectId } = useParams<{ projectId: string }>();
	const [project, setProject] = useState<DesignProjectRecord | null>(null);
	const [items, setItems] = useState<DesignItemRecord[]>([]);
	const [quoteRes, setQuoteRes] = useState<ProjectQuoteResponse | null>(null);
	const [materials, setMaterials] = useState<MaterialRecord[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const [showSewGuides, setShowSewGuides] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
	const [orderMode, setOrderMode] = useState<"sample_first" | "bulk_direct">("sample_first");
	const [customerNote, setCustomerNote] = useState("");
	const [contactName, setContactName] = useState(
		() => loadCustomerContact().contactName,
	);
	const [contactInfo, setContactInfo] = useState(
		() => loadCustomerContact().contactInfo,
	);
	const [submitting, setSubmitting] = useState(false);
	const [submitMessage, setSubmitMessage] = useState<string | null>(null);

	useEffect(() => {
		if (!projectId) {
			setError("缺少项目 ID。");
			setLoading(false);
			return;
		}
		let cancelled = false;
		setLoading(true);
		setError(null);

		Promise.all([
			fetchProjectBundle(projectId),
			fetchProjectQuote(projectId),
			fetchCatalogMaterials().catch(() => ({ materials: [] as MaterialRecord[] })),
		])
			.then(([bundle, quote, mats]) => {
				if (cancelled) return;
				setProject(bundle.project);
				setItems(bundle.items);
				setQuoteRes(quote);
				setMaterials(mats.materials);
				const ctx = bundle.project.context;
				if (ctx.orderMode === "bulk_direct" || ctx.orderMode === "sample_first") {
					setOrderMode(ctx.orderMode);
				}
				if (ctx.customerNote) setCustomerNote(ctx.customerNote);
				const saved = loadCustomerContact();
				setContactName(ctx.contactName?.trim() || saved.contactName);
				setContactInfo(ctx.contactInfo?.trim() || saved.contactInfo);
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				setError(
					explainProjectError(
						err instanceof Error ? err.message : "load_failed",
					),
				);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [projectId]);

	async function copyShareLink() {
		try {
			await navigator.clipboard.writeText(window.location.href);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} catch {
			setCopied(false);
		}
	}

	async function handleSubmit() {
		const trimmedName = contactName.trim();
		const trimmedInfo = contactInfo.trim();
		if (!projectId || !confirmed || !trimmedName || !trimmedInfo) return;
		setSubmitting(true);
		setSubmitMessage(null);
		try {
			const res = await submitProject(projectId, {
				confirmQuote: true,
				orderMode,
				customerNote: customerNote.trim(),
				contactName: trimmedName,
				contactInfo: trimmedInfo,
			});
			saveCustomerContact({
				contactName: trimmedName,
				contactInfo: trimmedInfo,
			});
			setProject(res.project);
			setQuoteRes(res.quote);
			setSubmitMessage("已提交确认，我们会尽快为您安排核对与打样。");
		} catch (err) {
			setSubmitMessage(
				explainProjectError(
					err instanceof Error ? err.message : "submit_failed",
				),
			);
		} finally {
			setSubmitting(false);
		}
	}

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-6 text-[length:var(--text-body)] text-brown">
				正在加载设计稿确认单…
			</p>
		);
	}

	if (error || !project || !projectId) {
		return (
			<div className="space-y-3 rounded-[var(--radius-sm)] border border-brick/40 bg-paper p-6">
				<p className="text-[length:var(--text-body)] text-brick">
					无法打开确认单：{error ?? "未找到项目"}
				</p>
				<Link to="/projects" className="text-[length:var(--text-meta)] underline">
					返回历史项目
				</Link>
			</div>
		);
	}

	const quote = quoteRes?.quote;
	const alreadySubmitted = project.status === "pending_confirm";

	return (
		<div className="mx-auto max-w-4xl space-y-6">
			{/* Header */}
			<header className="flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-sm)] border border-line bg-paper p-6">
				<div className="space-y-1">
					<div className="flex flex-wrap items-center gap-2">
						<h1 className="font-display text-2xl text-ink">
							设计稿确认单 · {project.name}
						</h1>
						<span className="rounded-[var(--radius-sm)] border border-ochre/50 bg-ai px-2 py-0.5 text-[length:var(--text-mark)] font-medium text-brown">
							{projectStatusLabel(project.status)}
						</span>
					</div>
					<p className="text-[length:var(--text-meta)] text-brown">
						单号 {project.id.slice(0, 8).toUpperCase()} · 品牌{" "}
						{project.context.brandName || "—"} · 款号{" "}
						{project.context.styleCode || "—"}
					</p>
				</div>

				<div className="flex flex-wrap gap-2 print:hidden">
					<Link
						to={`/canvas?projectId=${encodeURIComponent(projectId)}`}
						className="rounded-[var(--radius-sm)] border border-line bg-white px-3 py-1.5 text-[length:var(--text-meta)] text-ink no-underline hover:border-ink"
					>
						返回画板微调
					</Link>
					<button
						type="button"
						onClick={copyShareLink}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-linen px-3 py-1.5 text-[length:var(--text-meta)] text-ink hover:border-ink"
					>
						{copied ? "已复制链接" : "复制分享链接"}
					</button>
					<button
						type="button"
						onClick={() => window.print()}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-ink px-3 py-1.5 text-[length:var(--text-meta)] text-paper hover:opacity-90"
					>
						打印 / 存为 PDF
					</button>
				</div>
			</header>

			{/* Item previews */}
			<section className="space-y-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="font-display text-[length:var(--text-module)] text-ink">
						01 · 设计稿与规格明细（共 {items.length} 件）
					</h2>
					<button
						type="button"
						data-proof-toggle-sew-guides=""
						aria-pressed={showSewGuides}
						title="在设计稿上叠加车缝禁印区与车缝位辅助线（默认关闭）"
						onClick={() => setShowSewGuides((v) => !v)}
						className={`cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-mark)] transition-colors print:hidden ${
							showSewGuides
								? "border-brick bg-brick/10 text-brick"
								: "border-line bg-paper text-brown hover:border-brown"
						}`}
					>
						车缝位辅助
					</button>
				</div>
				<GuideLegend compact keys={["seam", "stitch"]} />
				<div className="space-y-3">
					{items.map((item) => (
						<ItemProofCard
							key={item.id}
							item={item}
							materials={materials}
							showSewGuides={showSewGuides}
						/>
					))}
				</div>
			</section>

			{/* Transparent quote */}
			{quote ? (
				<section className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-paper p-5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 className="font-display text-[length:var(--text-module)] text-ink">
							02 · 报价汇总（{quote.currency}）
						</h2>
						<span className="text-[length:var(--text-mark)] text-brown">
							{quote.statusLabel}
						</span>
					</div>

					<div className="overflow-x-auto border border-line bg-white">
						<table className="w-full border-collapse text-left text-[length:var(--text-meta)]">
							<thead className="border-b border-line bg-linen/60 text-brown">
								<tr>
									<th className="px-3 py-2 font-medium">物料</th>
									<th className="px-3 py-2 font-medium">数量</th>
									<th className="px-3 py-2 font-medium">单价</th>
									<th className="px-3 py-2 font-medium">版费 / 打样 / 附加</th>
									<th className="px-3 py-2 font-medium text-right">小计</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-line">
								{quote.itemLines.map((line) => {
									const surcharges =
										line.materialSurchargeCents +
										line.processSurchargeCents +
										line.sewSurchargeCents;
									return (
										<tr key={line.itemId}>
											<td className="px-3 py-2 text-ink">{line.name}</td>
											<td className="px-3 py-2 tabular-nums text-brown">
												{line.quantity} pcs（{line.tierLabel}）
											</td>
											<td className="px-3 py-2 tabular-nums text-brown">
												{formatUsd(line.unitCents)}
											</td>
											<td className="px-3 py-2 tabular-nums text-brown">
												版费 {formatUsd(line.plateFeeCents)} + 打样{" "}
												{formatUsd(line.sampleFeeCents)}
												{surcharges > 0
													? ` · 附加 ${formatUsd(surcharges)}`
													: ""}
											</td>
											<td className="px-3 py-2 text-right tabular-nums text-ink">
												{formatUsd(line.lineTotalCents)}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
					<p className="text-[length:var(--text-mark)] text-brown/85">
						每行小计 = 数量 × 阶梯单价 + 材质/工艺/车缝附加 + 制版费 + 打样费。
					</p>

					<dl className="space-y-1.5 text-[length:var(--text-meta)] text-brown">
						<div className="flex items-baseline justify-between gap-2">
							<dt>物料小计</dt>
							<dd className="tabular-nums text-ink">
								{formatUsd(quote.itemsSubtotalCents)}
							</dd>
						</div>
						{quote.fees.bundleDiscountCents > 0 ? (
							<div className="flex items-baseline justify-between gap-2 text-moss">
								<dt>套装折扣（{quote.fees.bundleDiscountPercent}%）</dt>
								<dd className="tabular-nums">
									−{formatUsd(quote.fees.bundleDiscountCents)}
								</dd>
							</div>
						) : null}
						<div className="flex items-baseline justify-between gap-2">
							<dt>包装费</dt>
							<dd className="tabular-nums text-ink">
								{formatUsd(quote.fees.packagingCents)}
							</dd>
						</div>
						<div className="flex items-baseline justify-between gap-2">
							<dt>合并物流</dt>
							<dd className="tabular-nums text-ink">
								{formatUsd(quote.fees.combinedShippingCents)}
							</dd>
						</div>
						{quote.fees.rushFeeCents > 0 ? (
							<div className="flex items-baseline justify-between gap-2">
								<dt>加急费</dt>
								<dd className="tabular-nums text-ink">
									{formatUsd(quote.fees.rushFeeCents)}
								</dd>
							</div>
						) : null}
					</dl>

					<div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-dashed border-line pt-3">
						<span className="text-[length:var(--text-body)] font-medium text-ink">
							合计金额
						</span>
						<span className="font-display text-2xl tabular-nums text-brick">
							{formatUsd(quote.projectTotalCents)}
						</span>
					</div>
				</section>
			) : null}

			{/* Customer-only confirmation block */}
			<section className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-paper p-5 print:hidden">
				<h2 className="font-display text-[length:var(--text-module)] text-ink">
					03 · 客户确认
				</h2>
				{(() => {
					const itemConflicts = items
						.map((it) => ({
							item: it,
							conflicts: detectCanvasConflicts(it),
						}))
						.filter((entry) => entry.conflicts.length > 0);
					if (itemConflicts.length === 0) return null;
					return (
						<div
							data-proof-conflicts-summary
							role="status"
							className="space-y-2 rounded-[var(--radius-sm)] border border-brick/35 bg-brick/5 p-3 text-[length:var(--text-mark)] text-brick"
						>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<p className="font-medium">
									⚠ 提交前风险提示（不影响保存，建议先核对避免打样返工）：
								</p>
								<Link
									to={`/canvas?projectId=${encodeURIComponent(project.id)}`}
									className="shrink-0 rounded-[var(--radius-sm)] border border-brick bg-paper px-2 py-0.5 text-brick no-underline hover:bg-brick hover:text-paper"
								>
									返回画板修改
								</Link>
							</div>
							<ul className="list-disc space-y-1 pl-4">
								{itemConflicts.flatMap(({ item: it, conflicts }) =>
									conflicts.map((c) => (
										<li key={`${it.id}-${c.code}`}>
											<span className="font-medium">
												{PRODUCT_TYPE_LABELS[it.materialType]}
											</span>
											：{c.message}
										</li>
									)),
								)}
							</ul>
						</div>
					);
				})()}
				{alreadySubmitted ? (
					<div className="space-y-3">
						<p className="text-[length:var(--text-body)] text-moss">
							本确认单当前状态为「{projectStatusLabel(project.status)}」，无需重复提交。如需修改内容，请返回画板或复制新版本。
						</p>
						<div className="flex flex-wrap gap-2 text-[length:var(--text-mark)] text-brown">
							<span className="rounded-[var(--radius-sm)] border border-line bg-linen px-2 py-0.5 text-ink">
								下单意向：
								{project.context.orderMode === "bulk_direct"
									? "确认稿件直接大货"
									: "先打样看实物"}
							</span>
							{project.context.contactName || project.context.contactInfo ? (
								<span
									data-proof-customer-contact=""
									className="rounded-[var(--radius-sm)] border border-line bg-white px-2 py-0.5 text-ink"
								>
									联系人：
									{[project.context.contactName, project.context.contactInfo]
										.filter(Boolean)
										.join(" · ")}
								</span>
							) : null}
							{project.context.customerNote ? (
								<span
									data-proof-customer-note
									className="rounded-[var(--radius-sm)] border border-line bg-white px-2 py-0.5 text-ink"
								>
									备注：{project.context.customerNote}
								</span>
							) : null}
						</div>
						<div className="flex flex-wrap gap-2 pt-1">
							<button
								type="button"
								onClick={copyShareLink}
								className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-linen px-3 py-1.5 text-[length:var(--text-mark)] text-ink hover:border-ink"
							>
								{copied ? "已复制确认单链接" : "复制确认单链接"}
							</button>
							<Link
								to="/configure"
								className="rounded-[var(--radius-sm)] border border-line bg-white px-3 py-1.5 text-[length:var(--text-mark)] text-brown no-underline hover:border-ink hover:text-ink"
							>
								+ 新建下一款
							</Link>
						</div>
					</div>
				) : (
					<div className="space-y-4">
						<div className="grid gap-3 sm:grid-cols-2">
							<label className="block space-y-1">
								<span className="text-[length:var(--text-mark)] text-brown">
									联系人 *
								</span>
								<input
									type="text"
									required
									maxLength={80}
									data-proof-contact-name=""
									value={contactName}
									onChange={(e) => setContactName(e.target.value)}
									placeholder="您的称呼或品牌联系人"
									className="w-full rounded-[var(--radius-sm)] border border-line bg-white px-3 py-2 text-[length:var(--text-meta)] text-ink outline-none focus:border-brick"
								/>
							</label>
							<label className="block space-y-1">
								<span className="text-[length:var(--text-mark)] text-brown">
									联系方式（微信 / 手机 / 邮箱）*
								</span>
								<input
									type="text"
									required
									maxLength={120}
									data-proof-contact-info=""
									value={contactInfo}
									onChange={(e) => setContactInfo(e.target.value)}
									placeholder="微信号、手机号或邮箱"
									className="w-full rounded-[var(--radius-sm)] border border-line bg-white px-3 py-2 text-[length:var(--text-meta)] text-ink outline-none focus:border-brick"
								/>
							</label>
						</div>

						<div className="space-y-1.5">
							<p className="text-[length:var(--text-mark)] text-brown">
								本次意向（可选，便于跟单快速安排）
							</p>
							<div className="flex flex-wrap gap-2">
								{(
									[
										["sample_first", "先打样看实物"],
										["bulk_direct", "确认稿件直接大货"],
									] as const
								).map(([id, label]) => (
									<button
										key={id}
										type="button"
										aria-pressed={orderMode === id}
										onClick={() => setOrderMode(id)}
										className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-mark)] ${
											orderMode === id
												? "border-ink bg-ink text-paper"
												: "border-line bg-white text-brown hover:border-ink"
										}`}
									>
										{label}
									</button>
								))}
							</div>
						</div>

						<label className="block space-y-1">
							<span className="text-[length:var(--text-mark)] text-brown">
								工艺 / 颜色 / 交期备注（可选）
							</span>
							<textarea
								rows={2}
								maxLength={300}
								value={customerNote}
								onChange={(e) => setCustomerNote(e.target.value)}
								placeholder="例如：织唛底色偏暖米白，希望 7 天内先出产前样。"
								className="w-full rounded-[var(--radius-sm)] border border-line bg-white px-3 py-2 text-[length:var(--text-meta)] text-ink outline-none focus:border-brick"
							/>
						</label>

						<label className="flex cursor-pointer items-center gap-2 text-[length:var(--text-meta)] text-ink">
							<input
								type="checkbox"
								checked={confirmed}
								onChange={(e) => setConfirmed(e.target.checked)}
								className="h-4 w-4 accent-brick"
							/>
							<span>我已核对品牌拼写、尺寸、材质、成分与报价无误。</span>
						</label>

						{!contactName.trim() || !contactInfo.trim() ? (
							<p className="text-[length:var(--text-mark)] text-brown">
								请填写联系人与联系方式，以便跟单人员联系您确认与打样。
							</p>
						) : null}

						{quote && !quote.canLock && quote.lockBlockedReason ? (
							<p className="text-[length:var(--text-mark)] text-brick">
								暂不能提交：{quote.lockBlockedReason}（请先返回画板补全）
							</p>
						) : null}

						{submitMessage ? (
							<p className="text-[length:var(--text-meta)] text-brown">
								{submitMessage}
							</p>
						) : null}

						<button
							type="button"
							disabled={
								submitting ||
								!confirmed ||
								!contactName.trim() ||
								!contactInfo.trim() ||
								Boolean(quote && !quote.canLock)
							}
							onClick={handleSubmit}
							className="h-10 cursor-pointer rounded-[var(--radius-sm)] bg-brick px-5 text-[length:var(--text-meta)] font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
						>
							{submitting ? "正在提交…" : "确认无误，提交设计稿"}
						</button>
					</div>
				)}
			</section>
		</div>
	);
}
