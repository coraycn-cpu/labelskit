import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { MaterialType } from "../../shared/catalog";
import {
	CARE_SYMBOL_LABELS,
	findCareSymbolDefinition,
} from "../../shared/care-symbols";
import { deriveEditableRegionMm } from "../../shared/canvas-editable-region";
import type { CanvasElementsMap } from "../../shared/canvas-element-layout";
import { buildCustomItemParams } from "../../shared/custom-defaults";
import { DEFAULT_ITEM_CONTENT } from "../../shared/item-content";
import {
	computeItemQuoteLine,
	computeProjectQuote,
	formatUsd,
} from "../../shared/quote";
import {
	defaultTextStyleForField,
	type TextStyle,
} from "../../shared/text-styles";
import {
	FIX_METHOD_IDS,
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_IDS,
	INSTALL_PLACEMENT_LABELS,
	WOVEN_FOLD_IDS,
	WOVEN_FOLD_LABELS,
	formatWovenSpecSummary,
	type FixMethod,
	type InstallPlacement,
	type WovenFoldMethod,
} from "../../shared/woven-taxonomy";
import {
	applyBrandDraftToProject,
	loadBrandDraft,
	saveBrandDraft,
} from "../lib/brand-draft";
import {
	createProjectFromCustom,
	explainProjectError,
	patchDesignItemContent,
	patchDesignItemParams,
} from "../lib/projects-api";

type LogoMode = "text" | "image";
type Orientation = "landscape" | "portrait";
type PreviewMode = "physical" | "schematic";
type FontStyleId = "serif" | "sans" | "bold" | "mono" | "soft";
type TrackingId = "tight" | "normal" | "wide";

const SCENES = [
	{
		id: "tee",
		label: "T恤 / 卫衣",
		materialType: "double_end_main_label" as MaterialType,
		fold: "end_fold" as WovenFoldMethod,
		fix: "double_end_sew" as FixMethod,
		placement: "back_neck" as InstallPlacement,
		w: 50,
		h: 20,
		foldBackMm: 5,
		seamAllowanceMm: 3,
	},
	{
		id: "shirt",
		label: "衬衫 / 针织",
		materialType: "double_end_main_label" as MaterialType,
		fold: "end_fold" as WovenFoldMethod,
		fix: "double_end_sew" as FixMethod,
		placement: "back_neck" as InstallPlacement,
		w: 60,
		h: 25,
		foldBackMm: 5,
		seamAllowanceMm: 3,
	},
	{
		id: "care",
		label: "洗水标 / 侧缝",
		materialType: "single_end_care_label" as MaterialType,
		fold: "center_fold" as WovenFoldMethod,
		fix: "top_sew" as FixMethod,
		placement: "side_seam" as InstallPlacement,
		w: 25,
		h: 60,
		foldBackMm: 5,
		seamAllowanceMm: 4,
	},
] as const;

const FONT_STYLES: Array<{
	id: FontStyleId;
	label: string;
	className: string;
}> = [
	{ id: "serif", label: "衬线轻奢", className: "font-display font-medium" },
	{ id: "sans", label: "无衬线极简", className: "font-sans font-medium" },
	{ id: "bold", label: "粗黑潮牌", className: "font-sans font-bold" },
	{ id: "mono", label: "复古打字机", className: "font-mono font-medium" },
	{ id: "soft", label: "柔和圆润", className: "font-display italic" },
];

const TRACKING_OPTIONS: Array<{
	id: TrackingId;
	label: string;
	className: string;
}> = [
	{ id: "tight", label: "紧凑", className: "tracking-[0.04em]" },
	{ id: "normal", label: "标准", className: "tracking-[0.12em]" },
	{ id: "wide", label: "宽松", className: "tracking-[0.24em]" },
];

const COMPOSITIONS = [
	{
		id: "cotton100",
		label: "100% 棉",
		careTextZh: "30°C 轻柔机洗\n不可漂白\n悬挂晾干",
		careSymbols: ["wash_30", "no_bleach", "line_dry"],
	},
	{
		id: "cotton_poly",
		label: "65% 棉 35% 聚酯",
		careTextZh: "40°C 常规水洗\n不可漂白\n低温熨烫",
		careSymbols: ["wash_40", "no_bleach", "iron_low"],
	},
	{
		id: "poly100",
		label: "100% 聚酯纤维",
		careTextZh: "40°C 水洗\n不可滚筒烘干\n不可干洗",
		careSymbols: ["wash_40", "no_tumble", "no_dryclean"],
	},
	{
		id: "silk100",
		label: "100% 桑蚕丝",
		careTextZh: "冷水手洗\n不可漂白\n不可拧干",
		careSymbols: ["hand_wash", "no_bleach", "no_wring"],
	},
] as const;

const MATERIALS = [
	{ id: "woven", name: "高密度织唛", desc: "挺括有质感 · 经典主唛", baseCents: 28 },
	{ id: "satin", name: "涤棉缎面带", desc: "柔滑贴肤 · 适合洗标", baseCents: 18 },
	{ id: "cotton", name: "棉麻织带", desc: "自然复古 · 原创/手工", baseCents: 32 },
] as const;

const THEMES = [
	{ id: "paper", name: "米白黑字", bg: "#fbfaf6", fg: "#252422", border: "#cfc8bb" },
	{ id: "ink", name: "炭黑暗金", bg: "#252422", fg: "#e7d8b8", border: "#4b3830" },
	{ id: "moss", name: "苔绿米字", bg: "#536457", fg: "#fbfaf6", border: "#3d4d42" },
	{ id: "brick", name: "砖红奶白", bg: "#a24f3f", fg: "#fbfaf6", border: "#843d30" },
] as const;

const LANDSCAPE_SIZES = [
	{ label: "45×16 mm", w: 45, h: 16 },
	{ label: "50×20 mm", w: 50, h: 20 },
	{ label: "60×25 mm", w: 60, h: 25 },
];

const PORTRAIT_SIZES = [
	{ label: "20×50 mm", w: 20, h: 50 },
	{ label: "25×60 mm", w: 25, h: 60 },
	{ label: "30×70 mm", w: 30, h: 70 },
];

const QTY_OPTIONS = [100, 500, 1000, 3000] as const;

function foldDisplayLabel(fold: WovenFoldMethod): string {
	switch (fold) {
		case "end_fold":
			return "两端折";
		case "center_fold":
			return "中折";
		case "straight_cut":
			return "平标";
		case "loop_fold":
			return "顶缝折";
		default:
			return "单端折";
	}
}

function fontStyleToCanvasSpec(id: FontStyleId): Pick<TextStyle, "fontFamily" | "bold"> {
	switch (id) {
		case "serif":
			return { fontFamily: "system-serif", bold: false };
		case "sans":
			return { fontFamily: "system-sans", bold: false };
		case "bold":
			return { fontFamily: "system-sans", bold: true };
		case "mono":
			return { fontFamily: "courier", bold: false };
		case "soft":
			return { fontFamily: "georgia", bold: false };
	}
}

export function ConfigurePage() {
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const initialDraft = useMemo(() => loadBrandDraft(), []);
	const initialBrand = searchParams.get("brand") ?? initialDraft.brandName;

	const [sceneId, setSceneId] = useState<string>("tee");
	const [materialType, setMaterialType] =
		useState<MaterialType>("double_end_main_label");

	const [logoMode, setLogoMode] = useState<LogoMode>(
		initialDraft.logoDataUrl ? "image" : "text",
	);
	const [brandName, setBrandName] = useState(initialBrand);
	const [subtitle, setSubtitle] = useState("EST. 2026");
	const [fontStyleId, setFontStyleId] = useState<FontStyleId>("serif");
	const [trackingId, setTrackingId] = useState<TrackingId>("normal");
	const [showFrame, setShowFrame] = useState(false);
	const [logoDataUrl, setLogoDataUrl] = useState<string | null>(
		initialDraft.logoDataUrl,
	);
	const [logoFileName, setLogoFileName] = useState<string | undefined>(
		initialDraft.logoFileName,
	);

	useEffect(() => {
		saveBrandDraft({ brandName, logoDataUrl, logoFileName });
	}, [brandName, logoDataUrl, logoFileName]);

	const [compId, setCompId] = useState<string>("cotton100");
	const [materialId, setMaterialId] = useState<string>("woven");
	const [themeId, setThemeId] = useState<string>("paper");
	const [orientation, setOrientation] = useState<Orientation>("landscape");

	const [widthMm, setWidthMm] = useState(50);
	const [heightMm, setHeightMm] = useState(20);
	const [foldMethod, setFoldMethod] = useState<WovenFoldMethod>("end_fold");
	const [fixMethod, setFixMethod] = useState<FixMethod>("double_end_sew");
	const [installPlacement, setInstallPlacement] =
		useState<InstallPlacement>("back_neck");
	const [foldBackMm, setFoldBackMm] = useState(5);
	const [seamAllowanceMm, setSeamAllowanceMm] = useState(3);
	const [showAdvanced, setShowAdvanced] = useState(false);

	const [qty, setQty] = useState<number>(500);
	const [previewMode, setPreviewMode] = useState<PreviewMode>("physical");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const activeFont =
		FONT_STYLES.find((f) => f.id === fontStyleId) ?? FONT_STYLES[0];
	const activeTracking =
		TRACKING_OPTIONS.find((t) => t.id === trackingId) ?? TRACKING_OPTIONS[1];
	const activeComp =
		COMPOSITIONS.find((c) => c.id === compId) ?? COMPOSITIONS[0];
	const activeMaterial =
		MATERIALS.find((m) => m.id === materialId) ?? MATERIALS[0];
	const activeTheme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];

	const isCare = materialType === "single_end_care_label";
	const sizePresets = orientation === "landscape" ? LANDSCAPE_SIZES : PORTRAIT_SIZES;

	const horizontalDeduction =
		foldMethod === "end_fold" ? foldBackMm * 2 : seamAllowanceMm * 2;
	const printableW = Math.max(0, widthMm - horizontalDeduction);
	const printableH = Math.max(0, heightMm - seamAllowanceMm * 2);
	const regionTooSmall = printableW < 6 || printableH < 6;

	const taxonomy = useMemo(
		() => ({
			labelKind: isCare ? ("care" as const) : ("main" as const),
			wovenFoldMethod: foldMethod,
			fixMethod,
			installPlacement,
		}),
		[isCare, foldMethod, fixMethod, installPlacement],
	);

	const sharedItemParams = useMemo(
		() => ({
			material: activeMaterial.name,
			finishedWidthMm: widthMm,
			finishedHeightMm: heightMm,
			foldMethod: foldDisplayLabel(foldMethod),
			sewPlacement: `${INSTALL_PLACEMENT_LABELS[installPlacement]} · ${FIX_METHOD_LABELS[fixMethod]}`,
			foldBackMm,
			seamAllowanceMm,
			moq: 100,
			quantity: qty,
			referencePriceCents: activeMaterial.baseCents,
			wovenTaxonomy: taxonomy,
			wovenSpecSummary: formatWovenSpecSummary(activeMaterial.name, taxonomy),
		}),
		[
			activeMaterial.name,
			activeMaterial.baseCents,
			widthMm,
			heightMm,
			foldMethod,
			installPlacement,
			fixMethod,
			foldBackMm,
			seamAllowanceMm,
			qty,
			taxonomy,
		],
	);

	const liveQuote = useMemo(() => {
		const params = buildCustomItemParams(materialType, {
			...sharedItemParams,
			paramConfirmations: {
				material: true,
				dimensions: true,
				process: true,
				sewPlacement: true,
			},
		});
		const quote = computeProjectQuote([
			{
				id: "configure-preview",
				projectId: "configure-preview",
				templateId: null,
				source: "custom",
				materialType,
				name: activeMaterial.name,
				params,
				content: DEFAULT_ITEM_CONTENT,
				status: "draft",
				sortOrder: 0,
			},
		]);
		return { quote, line: quote.itemLines[0] };
	}, [materialType, sharedItemParams, activeMaterial.name]);

	const qtyTierLines = useMemo(
		() =>
			QTY_OPTIONS.map((tierQty) => {
				const params = buildCustomItemParams(materialType, {
					...sharedItemParams,
					quantity: tierQty,
				});
				const line = computeItemQuoteLine({
					id: `tier-${tierQty}`,
					materialType,
					name: activeMaterial.name,
					params,
				});
				return { qty: tierQty, line };
			}),
		[materialType, sharedItemParams, activeMaterial.name],
	);

	function applyScene(id: string) {
		const scene = SCENES.find((s) => s.id === id);
		if (!scene) return;
		setSceneId(scene.id);
		setMaterialType(scene.materialType);
		setFoldMethod(scene.fold);
		setFixMethod(scene.fix);
		setInstallPlacement(scene.placement);
		setWidthMm(scene.w);
		setHeightMm(scene.h);
		setFoldBackMm(scene.foldBackMm);
		setSeamAllowanceMm(scene.seamAllowanceMm);
		setOrientation(scene.w >= scene.h ? "landscape" : "portrait");
	}

	function switchOrientation(next: Orientation) {
		if (next === orientation) return;
		setOrientation(next);
		setWidthMm(heightMm);
		setHeightMm(widthMm);
	}

	function handleLogoUpload(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") {
				setLogoDataUrl(reader.result);
				setLogoFileName(file.name);
			}
		};
		reader.readAsDataURL(file);
	}

	async function createProjectAndOpen() {
		setSubmitting(true);
		setError(null);
		try {
			const cleanBrand = brandName.trim() || "YOUR BRAND";
			const cleanSubtitle = subtitle.trim();
			const result = await createProjectFromCustom({
				materialType,
				projectContext: {
					brandName: cleanBrand,
					styleCode: `CFG-${Date.now().toString(36).toUpperCase().slice(-5)}`,
					targetLanguages: ["English"],
				},
				itemParams: sharedItemParams,
			});

			const firstItemId = result.firstItem?.id;
			if (firstItemId) {
				// 配置器里已逐项选择了材质/尺寸/工艺/车缝位，视为客户已确认。
				await patchDesignItemParams(result.project.id, firstItemId, {
					paramConfirmations: {
						material: true,
						dimensions: true,
						process: true,
						sewPlacement: true,
					},
				});

				const region = deriveEditableRegionMm(materialType, result.firstItem.params);
				const pad = Math.min(0.8, region.width * 0.04, region.height * 0.08);
				const usableW = Math.max(2, region.width - pad * 2);
				const usableH = Math.max(2, region.height - pad * 2);

				if (isCare) {
					await patchDesignItemContent(result.project.id, firstItemId, {
						logoText: cleanBrand,
						brandName: cleanBrand,
						logoNote: "",
						canvasVisual: { baseColor: activeTheme.bg },
						composition: activeComp.label,
						careTextZh: activeComp.careTextZh,
						careSymbols: [...activeComp.careSymbols],
						careCompositionEntered: true,
						careRecommendationMode: "selected",
						textStyles: {
							composition: { color: activeTheme.fg },
							careTextZh: { color: activeTheme.fg },
							sizeLabel: { color: activeTheme.fg },
						},
					});
				} else {
					const isImageOnly = logoMode === "image" && Boolean(logoDataUrl);
					const logoStyle: TextStyle = {
						...fontStyleToCanvasSpec(fontStyleId),
						color: activeTheme.fg,
					};
					const hasSubtitleSlot = Boolean(cleanSubtitle) && region.width > 0 && region.height > 0;
					const subtitleElements: CanvasElementsMap | undefined = hasSubtitleSlot
						? isImageOnly
							? {
									logoImage: {
										xMm: pad,
										yMm: pad,
										widthMm: usableW,
										heightMm: Math.max(2, usableH * 0.66),
										zIndex: 1,
									},
									"text:subtitle": {
										xMm: pad,
										yMm: pad + usableH * 0.7,
										widthMm: usableW,
										heightMm: Math.max(2, usableH * 0.28),
										zIndex: 2,
										fitText: true,
									},
								}
							: {
									logoText: {
										xMm: pad,
										yMm: pad,
										widthMm: usableW,
										heightMm: Math.max(2, usableH * 0.58),
										zIndex: 1,
									},
									"text:subtitle": {
										xMm: pad,
										yMm: pad + usableH * 0.62,
										widthMm: usableW,
										heightMm: Math.max(2, usableH * 0.34),
										zIndex: 2,
										fitText: true,
									},
								}
						: undefined;

					await patchDesignItemContent(result.project.id, firstItemId, {
						logoText: isImageOnly ? "" : cleanBrand,
						brandName: cleanBrand,
						logoNote: cleanSubtitle,
						canvasVisual: { baseColor: activeTheme.bg },
						textStyles: {
							logoText: logoStyle,
							logoNote: defaultTextStyleForField("logoNote"),
						},
						...(isImageOnly ? { dismissedCanvasElementKeys: ["logoText"] } : {}),
						...(hasSubtitleSlot
							? {
									textSlotIds: ["subtitle"],
									textSlotText: { subtitle: cleanSubtitle },
									textSlotStyles: {
										subtitle: {
											fontFamily: logoStyle.fontFamily,
											color: activeTheme.fg,
										},
									},
									canvasElements: subtitleElements,
								}
							: {}),
					});
					if (isImageOnly && logoDataUrl) {
						await applyBrandDraftToProject(result.project.id, [result.firstItem], {
							brandName: cleanBrand,
							logoDataUrl,
							logoFileName,
							includeText: false,
							includeImage: true,
						});
					}
				}
			}

			void navigate(`/canvas?projectId=${encodeURIComponent(result.project.id)}`);
		} catch (err) {
			setError(
				err instanceof Error
					? explainProjectError(err.message)
					: "创建项目失败，请重试",
			);
		} finally {
			setSubmitting(false);
		}
	}

	const schematicScale = Math.min(220 / Math.max(widthMm, 1), 160 / Math.max(heightMm, 1));
	const sw = widthMm * schematicScale;
	const sh = heightMm * schematicScale;
	const padX = 40;
	const padY = 34;
	const leftDeductPx =
		(foldMethod === "end_fold" ? foldBackMm : seamAllowanceMm) * schematicScale;

	return (
		<div className="space-y-6">
			<header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
				<div>
					<p className="text-[length:var(--text-mark)] uppercase tracking-[0.14em] text-brick">
						Guided Configurator · 4 步快速配置
					</p>
					<h1 className="font-display text-[length:var(--text-hero)] leading-tight text-ink">
						分段式标签配置器
					</h1>
					<p className="text-[length:var(--text-body)] text-brown">
						选场景、排文字 Logo 或传图、定材质与尺寸；完成后自动生成可微调的设计稿项目。
					</p>
				</div>
				<Link
					to="/styles"
					className="rounded-[var(--radius-sm)] border border-line bg-paper px-3 py-1.5 text-[length:var(--text-meta)] text-brown no-underline hover:border-ink hover:text-ink"
				>
					← 浏览全部样式模板
				</Link>
			</header>

			<div className="grid items-start gap-6 lg:grid-cols-12">
				{/* Left Column: 4-step form */}
				<div className="space-y-4 lg:col-span-7">
					{/* Step 1 */}
					<section className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-paper p-5">
						<div className="flex items-center justify-between gap-2">
							<h2 className="text-[length:var(--text-body)] font-medium text-ink">
								01 · 选择场景与标种
							</h2>
							<span className="text-[length:var(--text-mark)] text-brown">
								自动带入常用尺寸与折法
							</span>
						</div>
						<div className="flex flex-wrap gap-2">
							{SCENES.map((scene) => (
								<button
									key={scene.id}
									type="button"
									onClick={() => applyScene(scene.id)}
									className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-meta)] transition-colors ${
										sceneId === scene.id
											? "border-ink bg-ink text-paper"
											: "border-line bg-white text-brown hover:border-ink"
									}`}
								>
									{scene.label}
								</button>
							))}
						</div>
					</section>

					{/* Step 2 */}
					<section className="space-y-4 rounded-[var(--radius-sm)] border border-line bg-paper p-5">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className="text-[length:var(--text-body)] font-medium text-ink">
								02 · 品牌标识与内容
							</h2>
							<div className="flex rounded-[var(--radius-sm)] border border-line bg-linen p-0.5 text-[length:var(--text-mark)]">
								<button
									type="button"
									onClick={() => setLogoMode("text")}
									className={`cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 ${
										logoMode === "text" ? "bg-paper text-ink shadow-xs" : "text-brown"
									}`}
								>
									文字 Logo
								</button>
								<button
									type="button"
									onClick={() => setLogoMode("image")}
									className={`cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 ${
										logoMode === "image" ? "bg-paper text-ink shadow-xs" : "text-brown"
									}`}
								>
									上传图片
								</button>
							</div>
						</div>

						<div className="grid gap-3 sm:grid-cols-2">
							<label className="space-y-1">
								<span className="block text-[length:var(--text-mark)] text-brown">
									品牌名
								</span>
								<input
									type="text"
									maxLength={24}
									value={brandName}
									onChange={(e) => setBrandName(e.target.value)}
									className="h-10 w-full rounded-[var(--radius-sm)] border border-line bg-white px-3 text-[length:var(--text-body)] text-ink outline-none focus:border-brick"
								/>
							</label>
							<label className="space-y-1">
								<span className="block text-[length:var(--text-mark)] text-brown">
									副标 / 产地（可选）
								</span>
								<input
									type="text"
									maxLength={28}
									value={subtitle}
									onChange={(e) => setSubtitle(e.target.value)}
									className="h-10 w-full rounded-[var(--radius-sm)] border border-line bg-white px-3 text-[length:var(--text-body)] text-ink outline-none focus:border-brick"
								/>
							</label>
						</div>

						{logoMode === "text" ? (
							<div className="space-y-3 border-t border-dashed border-line pt-3">
								<div>
									<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
										字体风格
									</p>
									<div className="flex flex-wrap gap-1.5">
										{FONT_STYLES.map((f) => (
											<button
												key={f.id}
												type="button"
												onClick={() => setFontStyleId(f.id)}
												className={`cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-mark)] ${
													fontStyleId === f.id
														? "border-ink bg-ink text-paper"
														: "border-line bg-white text-brown hover:border-ink"
												}`}
											>
												{f.label}
											</button>
										))}
									</div>
								</div>

								<div className="flex flex-wrap items-center gap-4">
									<div className="flex items-center gap-1.5">
										<span className="text-[length:var(--text-mark)] text-brown">
											字间距
										</span>
										{TRACKING_OPTIONS.map((t) => (
											<button
												key={t.id}
												type="button"
												onClick={() => setTrackingId(t.id)}
												className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-mark)] ${
													trackingId === t.id
														? "border-brick bg-brick/10 text-brick"
														: "border-line bg-white text-brown"
												}`}
											>
												{t.label}
											</button>
										))}
									</div>

									<label className="inline-flex cursor-pointer items-center gap-1.5 text-[length:var(--text-mark)] text-brown">
										<input
											type="checkbox"
											checked={showFrame}
											onChange={(e) => setShowFrame(e.target.checked)}
											className="accent-brick"
										/>
										<span>加细边框</span>
									</label>
								</div>
							</div>
						) : (
							<div className="flex flex-wrap items-center gap-3 border-t border-dashed border-line pt-3">
								<label className="inline-flex h-10 cursor-pointer items-center rounded-[var(--radius-sm)] border border-line bg-linen px-3 text-[length:var(--text-meta)] text-ink hover:border-brown">
									<span>{logoDataUrl ? "更换 Logo 图片" : "选择 PNG / JPG / SVG"}</span>
									<input
										type="file"
										accept="image/png,image/jpeg,image/svg+xml"
										onChange={handleLogoUpload}
										className="hidden"
									/>
								</label>
								{logoDataUrl ? (
									<button
										type="button"
										onClick={() => setLogoDataUrl(null)}
										className="cursor-pointer text-[length:var(--text-mark)] text-brick underline"
									>
										移除图片
									</button>
								) : null}
								<p className="text-[length:var(--text-mark)] text-brown/80">
									当前仅作即时预览；进入画板后可正式上传保存原图。
								</p>
							</div>
						)}

						{isCare ? (
							<div className="space-y-2 border-t border-dashed border-line pt-3">
								<p className="text-[length:var(--text-mark)] text-brown">
									一键选常用成分（自动配齐合规护理符号与中文说明）
								</p>
								<div className="flex flex-wrap gap-2">
									{COMPOSITIONS.map((comp) => (
										<button
											key={comp.id}
											type="button"
											onClick={() => setCompId(comp.id)}
											className={`cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-mark)] ${
												compId === comp.id
													? "border-moss bg-moss text-paper"
													: "border-line bg-white text-brown hover:border-moss"
											}`}
										>
											{comp.label}
										</button>
									))}
								</div>
							</div>
						) : null}
					</section>

					{/* Step 3 */}
					<section className="space-y-4 rounded-[var(--radius-sm)] border border-line bg-paper p-5">
						<h2 className="text-[length:var(--text-body)] font-medium text-ink">
							03 · 材质、方向与尺寸
						</h2>

						<div className="grid gap-2 sm:grid-cols-3">
							{MATERIALS.map((m) => (
								<button
									key={m.id}
									type="button"
									onClick={() => setMaterialId(m.id)}
									className={`cursor-pointer rounded-[var(--radius-sm)] border p-2.5 text-left transition-colors ${
										materialId === m.id
											? "border-brick bg-brick/5"
											: "border-line bg-white hover:border-brown"
									}`}
								>
									<span className="block text-[length:var(--text-meta)] font-medium text-ink">
										{m.name}
									</span>
									<span className="mt-0.5 block text-[length:var(--text-mark)] text-brown">
										{m.desc}
									</span>
								</button>
							))}
						</div>

						<div className="grid gap-4 sm:grid-cols-2">
							<div>
								<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
									底色与配色
								</p>
								<div className="flex items-center gap-2">
									{THEMES.map((t) => (
										<button
											key={t.id}
											type="button"
											title={t.name}
											onClick={() => setThemeId(t.id)}
											className={`h-8 w-8 cursor-pointer rounded-full border-2 transition-transform ${
												themeId === t.id ? "scale-110 border-brick" : "border-line"
											}`}
											style={{ backgroundColor: t.bg }}
										/>
									))}
									<span className="ml-1 text-[length:var(--text-mark)] text-brown">
										{activeTheme.name}
									</span>
								</div>
							</div>

							<div>
								<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
									方向切换
								</p>
								<div className="inline-flex rounded-[var(--radius-sm)] border border-line bg-linen p-0.5 text-[length:var(--text-mark)]">
									<button
										type="button"
										onClick={() => switchOrientation("landscape")}
										className={`cursor-pointer rounded-[var(--radius-sm)] px-3 py-1 ${
											orientation === "landscape"
												? "bg-paper text-ink shadow-xs"
												: "text-brown"
										}`}
									>
										横标
									</button>
									<button
										type="button"
										onClick={() => switchOrientation("portrait")}
										className={`cursor-pointer rounded-[var(--radius-sm)] px-3 py-1 ${
											orientation === "portrait"
												? "bg-paper text-ink shadow-xs"
												: "text-brown"
										}`}
									>
										竖标
									</button>
								</div>
							</div>
						</div>

						<div>
							<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
								常用成品尺寸
							</p>
							<div className="flex flex-wrap gap-2">
								{sizePresets.map((preset) => {
									const active = widthMm === preset.w && heightMm === preset.h;
									return (
										<button
											key={preset.label}
											type="button"
											onClick={() => {
												setWidthMm(preset.w);
												setHeightMm(preset.h);
											}}
											className={`cursor-pointer rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-mark)] ${
												active
													? "border-ink bg-ink text-paper"
													: "border-line bg-white text-brown hover:border-ink"
											}`}
										>
											{preset.label}
										</button>
									);
								})}
							</div>
						</div>

						{/* Progressive disclosure drawer for real backend mm/taxonomy params */}
						<div className="border-t border-dashed border-line pt-3">
							<button
								type="button"
								onClick={() => setShowAdvanced((prev) => !prev)}
								className="cursor-pointer text-[length:var(--text-meta)] text-brick hover:underline"
							>
								{showAdvanced
									? "收起自定义尺寸、折位与车缝位 ▴"
									: "自定义毫米尺寸、折位与车缝位（进阶） ▾"}
							</button>

							{showAdvanced ? (
								<div className="mt-3 grid gap-3 rounded-[var(--radius-sm)] border border-line bg-linen/50 p-3 sm:grid-cols-2">
									<label className="space-y-1">
										<span className="block text-[length:var(--text-mark)] text-brown">
											成品宽度 (mm, 8–120)
										</span>
										<input
											type="number"
											min={8}
											max={120}
											value={widthMm}
											onChange={(e) => setWidthMm(Math.min(120, Math.max(8, Number(e.target.value) || 8)))}
											className="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-white px-2.5 text-[length:var(--text-meta)]"
										/>
									</label>
									<label className="space-y-1">
										<span className="block text-[length:var(--text-mark)] text-brown">
											成品高度 (mm, 8–150)
										</span>
										<input
											type="number"
											min={8}
											max={150}
											value={heightMm}
											onChange={(e) => setHeightMm(Math.min(150, Math.max(8, Number(e.target.value) || 8)))}
											className="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-white px-2.5 text-[length:var(--text-meta)]"
										/>
									</label>
									<label className="space-y-1">
										<span className="block text-[length:var(--text-mark)] text-brown">
											折回位 foldBack (mm, 0–30)
										</span>
										<input
											type="number"
											min={0}
											max={30}
											value={foldBackMm}
											onChange={(e) => setFoldBackMm(Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
											className="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-white px-2.5 text-[length:var(--text-meta)]"
										/>
									</label>
									<label className="space-y-1">
										<span className="block text-[length:var(--text-mark)] text-brown">
											车缝位 seamAllowance (mm, 0–20)
										</span>
										<input
											type="number"
											min={0}
											max={20}
											value={seamAllowanceMm}
											onChange={(e) => setSeamAllowanceMm(Math.min(20, Math.max(0, Number(e.target.value) || 0)))}
											className="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-white px-2.5 text-[length:var(--text-meta)]"
										/>
									</label>
									<label className="space-y-1">
										<span className="block text-[length:var(--text-mark)] text-brown">
											折叠方式
										</span>
										<select
											value={foldMethod}
											onChange={(e) => setFoldMethod(e.target.value as WovenFoldMethod)}
											className="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-white px-2 text-[length:var(--text-meta)]"
										>
											{WOVEN_FOLD_IDS.map((id) => (
												<option key={id} value={id}>
													{WOVEN_FOLD_LABELS[id]}
												</option>
											))}
										</select>
									</label>
									<label className="space-y-1">
										<span className="block text-[length:var(--text-mark)] text-brown">
											固定方式
										</span>
										<select
											value={fixMethod}
											onChange={(e) => setFixMethod(e.target.value as FixMethod)}
											className="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-white px-2 text-[length:var(--text-meta)]"
										>
											{FIX_METHOD_IDS.map((id) => (
												<option key={id} value={id}>
													{FIX_METHOD_LABELS[id]}
												</option>
											))}
										</select>
									</label>
									<label className="space-y-1 sm:col-span-2">
										<span className="block text-[length:var(--text-mark)] text-brown">
											安装位置
										</span>
										<select
											value={installPlacement}
											onChange={(e) => setInstallPlacement(e.target.value as InstallPlacement)}
											className="h-9 w-full rounded-[var(--radius-sm)] border border-line bg-white px-2 text-[length:var(--text-meta)]"
										>
											{INSTALL_PLACEMENT_IDS.map((id) => (
												<option key={id} value={id}>
													{INSTALL_PLACEMENT_LABELS[id]}
												</option>
											))}
										</select>
									</label>
								</div>
							) : null}
						</div>
					</section>

					{/* Step 4 */}
					<section className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-paper p-5">
						<div className="flex items-center justify-between gap-2">
							<h2 className="text-[length:var(--text-body)] font-medium text-ink">
								04 · 数量与透明阶梯价（USD）
							</h2>
							<span className="text-[length:var(--text-mark)] text-moss">
								与画板 / 确认单同口径实时计算
							</span>
						</div>
						<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
							{qtyTierLines.map(({ qty: tierQty, line }) => (
								<button
									key={tierQty}
									type="button"
									onClick={() => setQty(tierQty)}
									className={`cursor-pointer rounded-[var(--radius-sm)] border p-2.5 text-center transition-colors ${
										qty === tierQty
											? "border-brick bg-brick/5 text-ink"
											: "border-line bg-white text-brown hover:border-ink"
									}`}
								>
									<span className="block text-[length:var(--text-body)] font-medium tabular-nums">
										{tierQty} pcs
									</span>
									<span className="mt-0.5 block text-[length:var(--text-mark)] tabular-nums text-brown">
										{formatUsd(line.unitCents)}/pc · {line.tierLabel}
									</span>
								</button>
							))}
						</div>
					</section>
				</div>

				{/* Right Sticky Column: Dual Preview + Action */}
				<aside className="space-y-4 lg:sticky lg:top-6 lg:col-span-5">
					<div className="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-paper">
						<div className="flex gap-1 border-b border-line bg-linen p-1">
							<button
								type="button"
								onClick={() => setPreviewMode("physical")}
								className={`flex-1 cursor-pointer rounded-[var(--radius-sm)] py-2 text-[length:var(--text-mark)] font-medium ${
									previewMode === "physical"
										? "bg-paper text-ink shadow-xs"
										: "text-brown hover:text-ink"
								}`}
							>
								实物感预览
							</button>
							<button
								type="button"
								onClick={() => setPreviewMode("schematic")}
								className={`flex-1 cursor-pointer rounded-[var(--radius-sm)] py-2 text-[length:var(--text-mark)] font-medium ${
									previewMode === "schematic"
										? "bg-paper text-ink shadow-xs"
										: "text-brown hover:text-ink"
								}`}
							>
								工艺尺寸图 (mm)
							</button>
						</div>

						<div className="flex min-h-[260px] flex-col items-center justify-center p-6">
							{previewMode === "physical" ? (
								<div className="flex w-full flex-col items-center gap-3">
									<div
										className="relative flex flex-col items-center justify-center border px-5 py-4 text-center shadow-sm"
										style={{
											backgroundColor: activeTheme.bg,
											color: activeTheme.fg,
											borderColor: activeTheme.border,
											width: Math.max(96, Math.round(widthMm * schematicScale)),
											minHeight: Math.max(56, Math.round(heightMm * schematicScale)),
										}}
									>
										<div
											className={`w-full px-3 py-2 ${
												showFrame ? "border border-current/45" : ""
											}`}
										>
											{logoMode === "image" && logoDataUrl ? (
												<img
													src={logoDataUrl}
													alt={brandName}
													className="mx-auto max-h-10 max-w-[140px] object-contain"
												/>
											) : (
												<p
													className={`truncate text-base uppercase ${activeFont.className} ${activeTracking.className}`}
												>
													{brandName.trim() || "YOUR BRAND"}
												</p>
											)}
											{subtitle.trim() ? (
												<p className="mt-1 truncate text-[length:var(--text-mark)] opacity-75">
													{subtitle}
												</p>
											) : null}
											{isCare ? (
												<div className="mt-2 space-y-1 border-t border-dashed border-current/30 pt-2 text-[length:var(--text-mark)]">
													<p className="font-medium">{activeComp.label}</p>
													<p className="whitespace-pre-line opacity-80">
														{activeComp.careTextZh}
													</p>
													<p className="opacity-85">
														{activeComp.careSymbols
															.map((id) => findCareSymbolDefinition(id)?.glyph ?? CARE_SYMBOL_LABELS[id] ?? id)
															.join(" · ")}
													</p>
												</div>
											) : null}
										</div>
									</div>
									<p className="text-[length:var(--text-mark)] text-brown">
										{activeMaterial.name} · {WOVEN_FOLD_LABELS[foldMethod]} · {FIX_METHOD_LABELS[fixMethod]} · {widthMm}×{heightMm} mm
									</p>
								</div>
							) : (
								<div className="flex flex-col items-center gap-2">
									<svg
										viewBox={`0 0 ${sw + padX * 2} ${sh + padY * 2}`}
										className="h-auto w-full max-w-[320px]"
										role="img"
										aria-label="工艺尺寸图"
									>
										<rect
											x={padX}
											y={padY}
											width={sw}
											height={sh}
											fill={activeTheme.bg}
											stroke="#252422"
											strokeWidth={1.5}
										/>
										{leftDeductPx > 0 ? (
											<>
												<line
													x1={padX + leftDeductPx}
													y1={padY}
													x2={padX + leftDeductPx}
													y2={padY + sh}
													stroke="#a24f3f"
													strokeDasharray="3 2"
													strokeWidth={1}
												/>
												<line
													x1={padX + sw - leftDeductPx}
													y1={padY}
													x2={padX + sw - leftDeductPx}
													y2={padY + sh}
													stroke="#a24f3f"
													strokeDasharray="3 2"
													strokeWidth={1}
												/>
											</>
										) : null}
										<text
											x={padX + sw / 2}
											y={padY - 10}
											textAnchor="middle"
											fontSize={12}
											fill="#4b3830"
										>
											{widthMm} mm
										</text>
										<text
											x={padX + sw + 8}
											y={padY + sh / 2 + 4}
											fontSize={12}
											fill="#4b3830"
										>
											{heightMm} mm
										</text>
										<text
											x={padX + sw / 2}
											y={padY + sh / 2 + 4}
											textAnchor="middle"
											fontSize={12}
											fill={activeTheme.fg}
										>
											{brandName.trim() || "BRAND"}
										</text>
									</svg>
									<p className="text-[length:var(--text-mark)] text-brown">
										可印区约 {printableW}×{printableH} mm（折回 {foldBackMm}mm · 缝份 {seamAllowanceMm}mm）
									</p>
								</div>
							)}

							{regionTooSmall ? (
								<p className="mt-3 rounded-[var(--radius-sm)] border border-brick/40 bg-brick/5 px-3 py-1.5 text-[length:var(--text-mark)] text-brick">
									当前扣除折回/车缝位后可印区不足 6mm，请适当加大成品尺寸或减小缝份。
								</p>
							) : null}
						</div>

						<div className="space-y-2 border-t border-line bg-white p-5">
							<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-meta)]">
								<span className="text-brown">参考单价</span>
								<span className="font-medium tabular-nums text-ink">
									{formatUsd(liveQuote.line.unitCents)} / pc（阶梯 {liveQuote.line.tierLabel}）
								</span>
							</div>
							<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-mark)] text-brown">
								<span>标签小计（{qty} pcs）</span>
								<span className="tabular-nums text-ink">
									{formatUsd(
										liveQuote.line.subtotalCents +
											liveQuote.line.materialSurchargeCents +
											liveQuote.line.processSurchargeCents +
											liveQuote.line.sewSurchargeCents,
									)}
								</span>
							</div>
							{liveQuote.line.materialSurchargeCents > 0 ||
							liveQuote.line.sewSurchargeCents > 0 ? (
								<p className="text-[length:var(--text-mark)] text-brown/80">
									含附加费：
									{[
										liveQuote.line.materialSurchargeCents > 0
											? `材质 ${formatUsd(liveQuote.line.materialSurchargeCents)}`
											: null,
										liveQuote.line.sewSurchargeCents > 0
											? `车缝 ${formatUsd(liveQuote.line.sewSurchargeCents)}`
											: null,
									]
										.filter(Boolean)
										.join(" · ")}
								</p>
							) : null}
							<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-mark)] text-brown">
								<span>制版费 + 打样费</span>
								<span className="tabular-nums text-ink">
									{formatUsd(liveQuote.line.plateFeeCents)} +{" "}
									{formatUsd(liveQuote.line.sampleFeeCents)}
								</span>
							</div>
							<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-mark)] text-brown">
								<span>包装 + 合并物流</span>
								<span className="tabular-nums text-ink">
									{formatUsd(liveQuote.quote.fees.packagingCents)} +{" "}
									{formatUsd(liveQuote.quote.fees.combinedShippingCents)}
								</span>
							</div>
							<div className="flex items-baseline justify-between border-t border-dashed border-line pt-2">
								<span className="text-[length:var(--text-body)] font-medium text-ink">
									预计总价
								</span>
								<span
									data-configure-total
									className="font-display text-2xl tabular-nums text-brick"
								>
									{formatUsd(liveQuote.quote.projectTotalCents)}
								</span>
							</div>

							{error ? (
								<p role="alert" className="text-[length:var(--text-mark)] text-brick">
									{error}
								</p>
							) : null}

							<button
								type="button"
								disabled={submitting || regionTooSmall}
								onClick={createProjectAndOpen}
								className="h-11 w-full cursor-pointer rounded-[var(--radius-sm)] bg-brick text-[length:var(--text-body)] font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
							>
								{submitting ? "正在创建项目…" : "保存并进入设计稿确认 →"}
							</button>
						</div>
					</div>
				</aside>
			</div>
		</div>
	);
}
