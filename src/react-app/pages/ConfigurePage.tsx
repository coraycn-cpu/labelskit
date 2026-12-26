import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { MaterialType, StyleCard } from "../../shared/catalog";
import {
	defaultTextColorForBaseColor,
	isDarkBaseColor,
} from "../../shared/canvas-color-swatches";
import { presetIconIdForCareSymbol } from "../../shared/care-symbol-glyphs";
import {
	CARE_SYMBOL_LABELS,
	findCareSymbolDefinition,
} from "../../shared/care-symbols";
import {
	deriveEditableRegionMm,
	hasPrintableEditableRegion,
} from "../../shared/canvas-editable-region";
import type { CanvasElementsMap } from "../../shared/canvas-element-layout";
import { buildCustomItemParams } from "../../shared/custom-defaults";
import { DEFAULT_ITEM_CONTENT } from "../../shared/item-content";
import {
	DEFAULT_MATERIAL_IMAGE_KEYS,
	materialImageUrl,
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../shared/materials";
import { findPresetParamImage } from "../../shared/preset-param-images";
import {
	getCodeProductTypeSpec,
	type ProductTypeSpec,
} from "../../shared/product-types";
import {
	computeItemQuoteLine,
	computeProjectQuote,
	formatUsd,
} from "../../shared/quote";
import {
	defaultTextStyleForField,
	resolveFontOption,
	type TextStyle,
} from "../../shared/text-styles";
import {
	FIX_METHOD_LABELS,
	INSTALL_PLACEMENT_LABELS,
	STANDARD_WOVEN_MATERIAL_SEEDS,
	WOVEN_FOLD_LABELS,
	formatWovenSpecSummary,
	type FixMethod,
	type InstallPlacement,
	type WovenFoldMethod,
} from "../../shared/woven-taxonomy";
import { GUIDE_COLORS } from "../../shared/guide-legend";
import {
	computeFoldGuideGeometryMm,
	computeSewGuideGeometryMm,
	resolveFixMethodForItem,
	resolveFoldMethodForItem,
} from "../../shared/sew-guide-geometry";
import { GuideLegend } from "../components/GuideLegend";
import { SewGuideOverlaySvg } from "../components/SewGuideOverlaySvg";
import { CareSymbolSvg } from "../components/canvas/CareSymbolSvg";
import { PresetIconGlyph } from "../components/canvas/PresetIconGlyph";
import {
	applyBrandDraftToProject,
	loadBrandDraft,
	saveBrandDraft,
} from "../lib/brand-draft";
import { fetchCatalog, fetchCatalogMaterials } from "../lib/catalog-api";
import {
	fetchStyleDetail,
	type StyleDetailResponse,
} from "../lib/detail-api";
import { fetchProductTypes } from "../lib/product-types-api";
import {
	addProjectItem,
	createProjectFromCustom,
	createProjectFromDetail,
	explainProjectError,
	patchDesignItemContent,
	patchDesignItemParams,
} from "../lib/projects-api";

type LogoMode = "text" | "image";
type PreviewMode = "physical" | "schematic";
type FontStyleId = "serif" | "sans" | "bold" | "mono" | "soft";
type TrackingId = "tight" | "normal" | "wide";

const SIZE_OPTIONS = ["XS", "S", "M", "L", "XL", "XXL", "F"] as const;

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
		label: "衬衫 / 外套（单端主唛）",
		materialType: "single_end_main_label" as MaterialType,
		fold: "center_fold" as WovenFoldMethod,
		fix: "top_sew" as FixMethod,
		placement: "back_neck" as InstallPlacement,
		w: 35,
		h: 40,
		foldBackMm: 0,
		seamAllowanceMm: 4,
	},
	{
		id: "size",
		label: "码标 / 领口·侧缝",
		materialType: "single_end_size_label" as MaterialType,
		fold: "straight_cut" as WovenFoldMethod,
		fix: "top_sew" as FixMethod,
		placement: "back_neck" as InstallPlacement,
		w: 15,
		h: 25,
		foldBackMm: 0,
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

interface MaterialOption {
	id: string;
	name: string;
	desc: string;
	baseCents: number;
	imageAssetKey: string | null;
}

const STANDARD_MATERIAL_ORDER = [
	"mat-damask-woven",
	"mat-satin-label",
	"mat-cotton-label",
	"mat-recycled-poly",
] as const;

function materialBaseCents(m: { id: string; name: string }): number {
	if (
		m.id === "mat-satin-label" ||
		m.id === "mat-satin-care" ||
		m.id === "mat-narrow-satin" ||
		(/缎面|satin/i.test(m.name) && !/damask|织唛/i.test(m.name))
	) {
		return 18;
	}
	if (m.id === "mat-cotton-label" || /棉|麻|cotton|linen/i.test(m.name)) {
		return 32;
	}
	if (m.id === "mat-recycled-poly" || /再生|recycled/i.test(m.name)) {
		return 26;
	}
	return 28;
}

const FALLBACK_MATERIALS: MaterialOption[] = STANDARD_WOVEN_MATERIAL_SEEDS.map(
	(seed) => ({
		id: seed.id,
		name: seed.name,
		desc: seed.description,
		baseCents: materialBaseCents(seed),
		imageAssetKey: DEFAULT_MATERIAL_IMAGE_KEYS[seed.id] ?? null,
	}),
);

const THEMES = [
	{ id: "paper", name: "本白黑字", bg: "#f5f2eb", fg: "#252422", border: "#cfc8bb" },
	{ id: "ink", name: "炭黑暗金", bg: "#1a1a1a", fg: "#e7d8b8", border: "#4b3830" },
	{ id: "navy", name: "藏青米字", bg: "#1e3a5f", fg: "#fbfaf6", border: "#162b47" },
	{ id: "bleach", name: "漂白黑字", bg: "#fafafa", fg: "#252422", border: "#cfc8bb" },
	{ id: "moss", name: "苔绿米字", bg: "#536457", fg: "#fbfaf6", border: "#3d4d42" },
	{ id: "brick", name: "砖红奶白", bg: "#a24f3f", fg: "#fbfaf6", border: "#843d30" },
] as const;

const QTY_OPTIONS = [100, 500, 1000, 3000] as const;

function foldDisplayLabel(fold: WovenFoldMethod): string {
	return WOVEN_FOLD_LABELS[fold];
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

function fitSvgFontSize(
	text: string,
	maxPx: number,
	maxSize: number,
	minSize = 5,
	trackingEm = 0,
): number {
	const chars = Array.from(text);
	if (chars.length === 0) return maxSize;
	const estEm = chars.reduce((sum, ch) => {
		const w = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch)
			? 1.0
			: ch === " "
				? 0.35
				: 0.65;
		return sum + w + trackingEm;
	}, 0);
	return Math.max(minSize, Math.min(maxSize, maxPx / Math.max(estEm, 1)));
}

export function ConfigurePage() {
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const initialDraft = useMemo(() => loadBrandDraft(), []);
	const initialBrand = searchParams.get("brand") ?? initialDraft.brandName;

	const initialSceneParam = searchParams.get("scene")?.trim().toLowerCase() ?? "";
	const initialScene =
		SCENES.find((s) => s.id === initialSceneParam) ??
		(initialSceneParam === "main"
			? SCENES[0]
			: initialSceneParam === "size"
				? SCENES.find((s) => s.id === "size") ?? SCENES[0]
				: initialSceneParam === "care"
					? SCENES.find((s) => s.id === "care") ?? SCENES[0]
					: SCENES[0]);

	const [sceneId, setSceneId] = useState<string>(initialScene.id);
	const [materialType, setMaterialType] = useState<MaterialType>(
		initialScene.materialType,
	);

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
	const [materialId, setMaterialId] = useState<string>(
		initialScene.id === "care" ? "mat-satin-label" : "mat-damask-woven",
	);
	const [backendMaterials, setBackendMaterials] = useState<MaterialRecord[]>([]);
	const [materialsLoaded, setMaterialsLoaded] = useState(false);
	const [catalogStyles, setCatalogStyles] = useState<StyleCard[]>([]);
	const [catalogLoaded, setCatalogLoaded] = useState(false);
	const [templateDetailCache, setTemplateDetailCache] = useState<
		Record<string, StyleDetailResponse>
	>({});
	const [failedDetailIds, setFailedDetailIds] = useState<Record<string, true>>({});
	const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
		null,
	);
	const lastSyncedTemplateIdRef = useRef<string | null>(null);
	const [productTypeSpecs, setProductTypeSpecs] = useState<
		Partial<Record<MaterialType, ProductTypeSpec>>
	>({});
	const [themeId, setThemeId] = useState<string>("paper");

	const [widthMm, setWidthMm] = useState<number>(initialScene.w);
	const [heightMm, setHeightMm] = useState<number>(initialScene.h);
	const [foldMethod, setFoldMethod] = useState<WovenFoldMethod>(initialScene.fold);
	const [fixMethod, setFixMethod] = useState<FixMethod>(initialScene.fix);
	const [installPlacement, setInstallPlacement] = useState<InstallPlacement>(
		initialScene.placement,
	);
	const [foldBackMm, setFoldBackMm] = useState<number>(initialScene.foldBackMm);
	const [seamAllowanceMm, setSeamAllowanceMm] = useState<number>(initialScene.seamAllowanceMm);
	const [sizePipMm, setSizePipMm] = useState<number>(0);

	const [qty, setQty] = useState<number>(500);
	const [sizeValue, setSizeValue] = useState<string>("M");
	const [includeSuiteCompanions, setIncludeSuiteCompanions] = useState(false);
	const [previewMode, setPreviewMode] = useState<PreviewMode>("physical");
	const [showSewGuides, setShowSewGuides] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void fetchCatalogMaterials()
			.then((res) => {
				if (!cancelled && res.materials.length > 0) {
					setBackendMaterials(res.materials);
				}
			})
			.catch(() => {
				/* 回退标准种子材料 */
			})
			.finally(() => {
				if (!cancelled) setMaterialsLoaded(true);
			});
		void fetchCatalog()
			.then((res) => {
				if (!cancelled) {
					setCatalogStyles(res.styles.filter((s) => s.status === "published"));
				}
			})
			.catch(() => {
				/* 无目录时回退场景预设 */
			})
			.finally(() => {
				if (!cancelled) setCatalogLoaded(true);
			});
		void fetchProductTypes()
			.then((payload) => {
				if (cancelled) return;
				setProductTypeSpecs(
					Object.fromEntries(payload.productTypes.map((t) => [t.id, t])),
				);
			})
			.catch(() => {
				/* 回退代码默认规格 */
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const activeFont =
		FONT_STYLES.find((f) => f.id === fontStyleId) ?? FONT_STYLES[0];
	const activeTracking =
		TRACKING_OPTIONS.find((t) => t.id === trackingId) ?? TRACKING_OPTIONS[1];
	const activeComp =
		COMPOSITIONS.find((c) => c.id === compId) ?? COMPOSITIONS[0];
	const availableMaterials = useMemo<(MaterialOption & { colors?: MaterialRecord["colors"] })[]>(() => {
		if (backendMaterials.length === 0) return FALLBACK_MATERIALS;
		const filtered = backendMaterials.filter(
			(m) =>
				m.compatibleProductTypes.length === 0 ||
				m.compatibleProductTypes.includes(materialType),
		);
		const pool = filtered.length > 0 ? filtered : backendMaterials;
		const orderIndex = (id: string) => {
			const idx = STANDARD_MATERIAL_ORDER.indexOf(
				id as (typeof STANDARD_MATERIAL_ORDER)[number],
			);
			return idx === -1 ? 99 : idx;
		};
		return [...pool]
			.sort((a, b) => orderIndex(a.id) - orderIndex(b.id))
			.map((m) => ({
				id: m.id,
				name: m.name,
				desc: m.description || m.composition || "标准标签材质",
				baseCents: materialBaseCents(m),
				imageAssetKey: m.imageAssetKey,
				colors: m.colors,
			}));
	}, [backendMaterials, materialType]);
	const activeMaterial =
		availableMaterials.find((m) => m.id === materialId) ?? availableMaterials[0];
	const themeOptions = useMemo(() => {
		const out: Array<{
			id: string;
			name: string;
			bg: string;
			fg: string;
			border: string;
		}> = THEMES.map((t) => ({ ...t }));
		for (const c of activeMaterial.colors ?? []) {
			const hex = c.swatch?.trim();
			if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) continue;
			if (out.some((item) => item.bg.toLowerCase() === hex.toLowerCase())) continue;
			const fg = defaultTextColorForBaseColor(hex);
			out.push({
				id: `mat-color-${hex.slice(1).toLowerCase()}`,
				name: c.label || hex,
				bg: hex,
				fg,
				border: fg === "#FBFAF6" ? "rgba(251,250,246,0.35)" : "#cfc8bb",
			});
		}
		return out;
	}, [activeMaterial.colors]);
	const activeTheme =
		themeOptions.find((t) => t.id === themeId) ?? themeOptions[0];
	const darkTheme = isDarkBaseColor(activeTheme.bg);

	const activeSpec =
		productTypeSpecs[materialType] ?? getCodeProductTypeSpec(materialType);
	const presetMatImg = findPresetParamImage(
		activeSpec,
		"material",
		activeMaterial.name,
	);
	const activeMaterialTextureUrl =
		materialImageUrl(activeMaterial.imageAssetKey) ??
		(presetMatImg ? materialImageUrl(presetMatImg.assetKey) : undefined) ??
		resolveMaterialTextureUrl(backendMaterials, {
			materialId: activeMaterial.id,
			materialName: activeMaterial.name,
		});

	const isCare = materialType === "single_end_care_label";
	const isSize = materialType === "single_end_size_label";

	const matchingTemplates = useMemo(
		() => catalogStyles.filter((s) => s.materialType === materialType),
		[catalogStyles, materialType],
	);

	useEffect(() => {
		const missing = matchingTemplates.filter(
			(t) => !templateDetailCache[t.id] && !failedDetailIds[t.id],
		);
		if (missing.length === 0) return;
		let cancelled = false;
		void Promise.all(
			missing.map((t) =>
				fetchStyleDetail(t.id)
					.then((detail) => ({ id: t.id, detail }))
					.catch(() => ({ id: t.id, detail: null })),
			),
		).then((entries) => {
			if (cancelled) return;
			const next: Record<string, StyleDetailResponse> = {};
			const failed: Record<string, true> = {};
			for (const entry of entries) {
				if (entry.detail) next[entry.id] = entry.detail;
				else failed[entry.id] = true;
			}
			if (Object.keys(next).length > 0) {
				setTemplateDetailCache((prev) => ({ ...prev, ...next }));
			}
			if (Object.keys(failed).length > 0) {
				setFailedDetailIds((prev) => ({ ...prev, ...failed }));
			}
		});
		return () => {
			cancelled = true;
		};
	}, [matchingTemplates, templateDetailCache, failedDetailIds]);

	const templatesLoading =
		!materialsLoaded ||
		!catalogLoaded ||
		matchingTemplates.some(
			(t) => !templateDetailCache[t.id] && !failedDetailIds[t.id],
		);

	const printableTemplates = useMemo(
		() =>
			matchingTemplates
				.map((tpl) => ({ tpl, detail: templateDetailCache[tpl.id] }))
				.filter((entry): entry is { tpl: StyleCard; detail: StyleDetailResponse } => {
					if (!entry.detail) return false;
					const d = entry.detail.detail.itemDefaults;
					const region = deriveEditableRegionMm(d.materialType, d);
					return hasPrintableEditableRegion(
						region,
						d.finishedWidthMm,
						d.finishedHeightMm,
					);
				}),
		[matchingTemplates, templateDetailCache],
	);

	const selectedTemplateEntry = useMemo(() => {
		if (printableTemplates.length === 0) return null;
		return (
			printableTemplates.find((e) => e.tpl.id === selectedTemplateId) ??
			printableTemplates[0]
		);
	}, [printableTemplates, selectedTemplateId]);

	const selectedTemplateDetail = selectedTemplateEntry?.detail ?? null;

	useEffect(() => {
		if (!materialsLoaded) return;
		if (!selectedTemplateDetail) {
			if (lastSyncedTemplateIdRef.current !== null && matchingTemplates.length === 0) {
				lastSyncedTemplateIdRef.current = null;
			}
			return;
		}
		const tplId = selectedTemplateDetail.style.id;
		if (lastSyncedTemplateIdRef.current === tplId) return;
		lastSyncedTemplateIdRef.current = tplId;
		setSelectedTemplateId(tplId);
		const d = selectedTemplateDetail.detail.itemDefaults;
		setWidthMm(d.finishedWidthMm);
		setHeightMm(d.finishedHeightMm);
		setFoldMethod(
			resolveFoldMethodForItem(
				d.materialType,
				d.wovenTaxonomy?.wovenFoldMethod,
				d.foldMethod,
			),
		);
		setFixMethod(
			resolveFixMethodForItem(d.materialType, d.wovenTaxonomy?.fixMethod),
		);
		setInstallPlacement(
			d.wovenTaxonomy?.installPlacement ??
				(d.materialType === "single_end_care_label" ? "side_seam" : "back_neck"),
		);
		setFoldBackMm(d.foldBackMm ?? 0);
		setSeamAllowanceMm(d.seamAllowanceMm ?? 0);
		setSizePipMm(d.sizePipMm ?? 0);
		if (
			selectedTemplateDetail.style.materialId &&
			availableMaterials.some((m) => m.id === selectedTemplateDetail.style.materialId)
		) {
			setMaterialId(selectedTemplateDetail.style.materialId);
		}
	}, [materialsLoaded, selectedTemplateDetail, matchingTemplates.length, availableMaterials]);

	const effectiveMoq = selectedTemplateDetail?.detail.itemDefaults.moq ?? 100;
	const effectiveQty = Math.max(effectiveMoq, qty);
	const effectiveRefPriceCents =
		selectedTemplateDetail?.detail.itemDefaults.referencePriceCents ??
		activeMaterial.baseCents;

	const taxonomy = useMemo(
		() => ({
			labelKind: isCare
				? ("care" as const)
				: isSize
					? ("size" as const)
					: ("main" as const),
			wovenFoldMethod: foldMethod,
			fixMethod,
			installPlacement,
		}),
		[isCare, isSize, foldMethod, fixMethod, installPlacement],
	);

	const sharedItemParams = useMemo(
		() => ({
			materialId: activeMaterial.id,
			material: activeMaterial.name,
			finishedWidthMm: widthMm,
			finishedHeightMm: heightMm,
			foldMethod: foldDisplayLabel(foldMethod),
			sewPlacement: `${INSTALL_PLACEMENT_LABELS[installPlacement]} · ${FIX_METHOD_LABELS[fixMethod]}`,
			foldBackMm,
			seamAllowanceMm,
			...(isSize ? { sizePipMm } : {}),
			moq: effectiveMoq,
			quantity: effectiveQty,
			referencePriceCents: effectiveRefPriceCents,
			wovenTaxonomy: taxonomy,
			wovenSpecSummary: formatWovenSpecSummary(activeMaterial.name, taxonomy),
		}),
		[
			activeMaterial.id,
			activeMaterial.name,
			effectiveRefPriceCents,
			effectiveMoq,
			effectiveQty,
			widthMm,
			heightMm,
			foldMethod,
			installPlacement,
			fixMethod,
			foldBackMm,
			seamAllowanceMm,
			sizePipMm,
			isSize,
			taxonomy,
		],
	);

	const schematicParams = useMemo(
		() => buildCustomItemParams(materialType, sharedItemParams),
		[materialType, sharedItemParams],
	);
	const schematicRegion = useMemo(
		() => deriveEditableRegionMm(materialType, schematicParams),
		[materialType, schematicParams],
	);
	const printableW = Math.round(schematicRegion.width * 10) / 10;
	const printableH = Math.round(schematicRegion.height * 10) / 10;
	const regionTooSmall = schematicRegion.width < 6 || schematicRegion.height < 6;

	const liveQuote = useMemo(() => {
		const confirmed = {
			material: true,
			dimensions: true,
			process: true,
			sewPlacement: true,
		};
		const params = selectedTemplateDetail
			? {
					...selectedTemplateDetail.detail.itemDefaults,
					quantity: effectiveQty,
					material: activeMaterial.name,
					materialId: activeMaterial.id,
					paramConfirmations: confirmed,
				}
			: buildCustomItemParams(materialType, {
					...sharedItemParams,
					paramConfirmations: confirmed,
				});
		const quoteItems = [
			{
				id: "configure-preview",
				projectId: "configure-preview",
				templateId: selectedTemplateDetail?.style.id ?? null,
				source: selectedTemplateDetail ? "template" : "custom",
				materialType,
				name: activeMaterial.name,
				params,
				content: DEFAULT_ITEM_CONTENT,
				status: "draft" as const,
				sortOrder: 0,
			},
		];
		if (!isCare && !isSize && includeSuiteCompanions) {
			const companionTypes = [
				"single_end_size_label",
				"single_end_care_label",
			] as const;
			companionTypes.forEach((cType, idx) => {
				const tpl = catalogStyles.find((s) => s.materialType === cType);
				const cached = tpl ? templateDetailCache[tpl.id] : undefined;
				const companionParams = cached
					? {
							...cached.detail.itemDefaults,
							quantity: effectiveQty,
							paramConfirmations: confirmed,
						}
					: buildCustomItemParams(cType, {
							quantity: effectiveQty,
							...(tpl
								? {
										moq: tpl.moq,
										referencePriceCents: tpl.referencePriceCents,
									}
								: {}),
							paramConfirmations: confirmed,
						});
				quoteItems.push({
					id: `configure-companion-${cType}`,
					projectId: "configure-preview",
					templateId: tpl?.id ?? null,
					source: tpl ? "template" : "custom",
					materialType: cType,
					name: tpl?.name ?? (cType === "single_end_size_label" ? "配套码标" : "配套洗水标"),
					params: companionParams,
					content: DEFAULT_ITEM_CONTENT,
					status: "draft" as const,
					sortOrder: idx + 1,
				});
			});
		}
		const quote = computeProjectQuote(quoteItems);
		return { quote, line: quote.itemLines[0] };
	}, [
		selectedTemplateDetail,
		effectiveQty,
		activeMaterial.id,
		activeMaterial.name,
		materialType,
		sharedItemParams,
		isCare,
		isSize,
		includeSuiteCompanions,
		catalogStyles,
		templateDetailCache,
	]);

	const qtyTierLines = useMemo(
		() =>
			QTY_OPTIONS.map((tierQty) => {
				const params = selectedTemplateDetail
					? {
							...selectedTemplateDetail.detail.itemDefaults,
							quantity: tierQty,
							material: activeMaterial.name,
							materialId: activeMaterial.id,
						}
					: buildCustomItemParams(materialType, {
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
		[
			selectedTemplateDetail,
			materialType,
			sharedItemParams,
			activeMaterial.id,
			activeMaterial.name,
		],
	);

	function handleSelectTemplate(entry: { tpl: StyleCard; detail: StyleDetailResponse }) {
		const tplId = entry.tpl.id;
		lastSyncedTemplateIdRef.current = tplId;
		setSelectedTemplateId(tplId);
		const d = entry.detail.detail.itemDefaults;
		setWidthMm(d.finishedWidthMm);
		setHeightMm(d.finishedHeightMm);
		setFoldMethod(
			resolveFoldMethodForItem(
				d.materialType,
				d.wovenTaxonomy?.wovenFoldMethod,
				d.foldMethod,
			),
		);
		setFixMethod(
			resolveFixMethodForItem(d.materialType, d.wovenTaxonomy?.fixMethod),
		);
		setInstallPlacement(
			d.wovenTaxonomy?.installPlacement ??
				(d.materialType === "single_end_care_label" ? "side_seam" : "back_neck"),
		);
		setFoldBackMm(d.foldBackMm ?? 0);
		setSeamAllowanceMm(d.seamAllowanceMm ?? 0);
		setSizePipMm(d.sizePipMm ?? 0);
		if (
			entry.tpl.materialId &&
			availableMaterials.some((m) => m.id === entry.tpl.materialId)
		) {
			setMaterialId(entry.tpl.materialId);
		}
	}

	function applyScene(id: string) {
		const scene = SCENES.find((s) => s.id === id);
		if (!scene) return;
		lastSyncedTemplateIdRef.current = null;
		setSelectedTemplateId(null);
		setSceneId(scene.id);
		setMaterialType(scene.materialType);
		setFoldMethod(scene.fold);
		setFixMethod(scene.fix);
		setInstallPlacement(scene.placement);
		setWidthMm(scene.w);
		setHeightMm(scene.h);
		setFoldBackMm(scene.foldBackMm);
		setSeamAllowanceMm(scene.seamAllowanceMm);
		setSizePipMm(0);
		const compat = backendMaterials.filter(
			(m) =>
				m.compatibleProductTypes.length === 0 ||
				m.compatibleProductTypes.includes(scene.materialType),
		);
		const currentCompat = compat.length === 0 || compat.some((m) => m.id === materialId);
		if (scene.id === "care" && (!currentCompat || materialId === "mat-damask-woven")) {
			const preferred =
				compat.find((m) => m.id === "mat-satin-label") ?? compat[0];
			setMaterialId(preferred?.id ?? "mat-satin-label");
		} else if (
			(scene.id === "tee" || scene.id === "shirt" || scene.id === "size") &&
			(!currentCompat || materialId === "mat-satin-label")
		) {
			const preferred =
				compat.find((m) => m.id === "mat-damask-woven") ?? compat[0];
			setMaterialId(preferred?.id ?? "mat-damask-woven");
		}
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
			const projectContext = {
				brandName: cleanBrand,
				styleCode: `CFG-${Date.now().toString(36).toUpperCase().slice(-5)}`,
				targetLanguages: ["English"],
			};
			const result = selectedTemplateDetail
				? await createProjectFromDetail({
						sourceStyleId: selectedTemplateDetail.style.id,
						projectContext,
						itemParams: {
							quantity: Math.max(effectiveMoq, qty),
							material: activeMaterial.name,
							materialId: activeMaterial.id,
						},
					})
				: await createProjectFromCustom({
						materialType,
						projectContext,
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
					const isCareImage = logoMode === "image" && Boolean(logoDataUrl);
					const careFontSpec = fontStyleToCanvasSpec(fontStyleId);
					const rawBrand = brandName.trim();
					const hasSub = Boolean(cleanSubtitle);
					const careSlotIds: string[] = [];
					const careSlotText: Record<string, string> = {};
					const careSlotStyles: Record<string, TextStyle> = {};
					const careElements: CanvasElementsMap = {};
					const gap = 1.0;
					let curY = pad;

					if (isCareImage) {
						const imgH = Math.max(5.5, usableH * 0.16);
						careElements["extraIcon:logo"] = {
							xMm: pad,
							yMm: curY,
							widthMm: usableW,
							heightMm: imgH,
							zIndex: 1,
						};
						curY += imgH + gap;
					} else if (rawBrand) {
						const brandH = Math.max(2.6, usableH * 0.13);
						careSlotIds.push("brand");
						careSlotText.brand = rawBrand;
						careSlotStyles.brand = {
							...careFontSpec,
							bold: fontStyleId === "bold" || true,
							color: activeTheme.fg,
						};
						careElements["text:brand"] = {
							xMm: pad,
							yMm: curY,
							widthMm: usableW,
							heightMm: brandH,
							zIndex: 1,
							fitText: true,
						};
						curY += brandH + gap;
					}
					if (hasSub) {
						const subH = Math.max(2.0, usableH * 0.08);
						careSlotIds.push("subtitle");
						careSlotText.subtitle = cleanSubtitle;
						careSlotStyles.subtitle = {
							fontFamily: careFontSpec.fontFamily,
							bold: false,
							color: activeTheme.fg,
						};
						careElements["text:subtitle"] = {
							xMm: pad,
							yMm: curY,
							widthMm: usableW,
							heightMm: subH,
							zIndex: 2,
							fitText: true,
						};
						curY += subH + gap;
					}

					const restH = Math.max(12, pad + usableH - curY);
					const compH = Math.max(3.5, restH * 0.2);
					const careTextH = Math.max(7.0, restH * 0.48);
					const symH = Math.max(4.5, restH - compH - careTextH - gap * 2);

					careElements.composition = {
						xMm: pad,
						yMm: curY,
						widthMm: usableW,
						heightMm: compH,
						zIndex: 3,
					};
					curY += compH + gap;
					careElements.careTextZh = {
						xMm: pad,
						yMm: curY,
						widthMm: usableW,
						heightMm: careTextH,
						zIndex: 4,
					};
					curY += careTextH + gap;
					careElements.careSymbols = {
						xMm: pad,
						yMm: curY,
						widthMm: usableW,
						heightMm: symH,
						zIndex: 5,
					};

					await patchDesignItemContent(result.project.id, firstItemId, {
						logoText: isCareImage ? "" : rawBrand || cleanBrand,
						brandName: cleanBrand,
						logoNote: cleanSubtitle,
						sizeLabel: "",
						dismissedCanvasElementKeys: isCareImage
							? ["sizeLabel", "logoText"]
							: ["sizeLabel"],
						canvasVisual: { baseColor: activeTheme.bg, borderFrame: showFrame },
						composition: activeComp.label,
						careTextZh: activeComp.careTextZh,
						careSymbols: [...activeComp.careSymbols],
						careCompositionEntered: true,
						careRecommendationMode: "selected",
						textStyles: {
							composition: { ...careFontSpec, fontSizeMm: 1.9, color: activeTheme.fg },
							careTextZh: { ...careFontSpec, fontSizeMm: 1.6, color: activeTheme.fg },
							sizeLabel: { ...careFontSpec, color: activeTheme.fg },
						},
						...(isCareImage ? { extraIconSlotIds: ["logo"] } : {}),
						...(careSlotIds.length > 0
							? {
									textSlotIds: careSlotIds,
									textSlotText: careSlotText,
									textSlotStyles: careSlotStyles,
								}
							: {}),
						canvasElements: careElements,
					});
					if (isCareImage && logoDataUrl) {
						await applyBrandDraftToProject(result.project.id, [result.firstItem], {
							brandName: cleanBrand,
							logoDataUrl,
							logoFileName,
							includeText: false,
							includeImage: true,
						});
					}
				} else if (isSize) {
					const sizeFontSpec = fontStyleToCanvasSpec(fontStyleId);
					await patchDesignItemContent(result.project.id, firstItemId, {
						logoText: cleanBrand,
						brandName: cleanBrand,
						logoNote: cleanSubtitle,
						sizeLabel: sizeValue,
						canvasVisual: { baseColor: activeTheme.bg, borderFrame: showFrame },
						textStyles: {
							sizeLabel: { ...sizeFontSpec, color: activeTheme.fg },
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
						canvasVisual: { baseColor: activeTheme.bg, borderFrame: showFrame },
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

					if (includeSuiteCompanions) {
						const allConfirmed = {
							material: true,
							dimensions: true,
							process: true,
							sewPlacement: true,
						};
						const suiteFontSpec = fontStyleToCanvasSpec(fontStyleId);
						const sizeRes = await addProjectItem(result.project.id, {
							materialType: "single_end_size_label",
						});
						await patchDesignItemParams(result.project.id, sizeRes.addedItemId, {
							quantity: effectiveQty,
							paramConfirmations: allConfirmed,
						});
						await patchDesignItemContent(result.project.id, sizeRes.addedItemId, {
							brandName: cleanBrand,
							sizeLabel: sizeValue,
							canvasVisual: { baseColor: activeTheme.bg, borderFrame: showFrame },
							textStyles: {
								sizeLabel: { ...suiteFontSpec, color: activeTheme.fg },
							},
						});

						const careRes = await addProjectItem(result.project.id, {
							materialType: "single_end_care_label",
						});
						await patchDesignItemParams(result.project.id, careRes.addedItemId, {
							quantity: effectiveQty,
							paramConfirmations: allConfirmed,
						});
						await patchDesignItemContent(result.project.id, careRes.addedItemId, {
							brandName: cleanBrand,
							logoText: cleanBrand,
							logoNote: cleanSubtitle,
							sizeLabel: "",
							dismissedCanvasElementKeys: ["sizeLabel"],
							canvasVisual: { baseColor: activeTheme.bg, borderFrame: showFrame },
							composition: activeComp.label,
							careTextZh: activeComp.careTextZh,
							careSymbols: [...activeComp.careSymbols],
							careCompositionEntered: true,
							careRecommendationMode: "selected",
							textStyles: {
								composition: { ...suiteFontSpec, fontSizeMm: 1.9, color: activeTheme.fg },
								careTextZh: { ...suiteFontSpec, fontSizeMm: 1.6, color: activeTheme.fg },
							},
							textSlotIds: cleanSubtitle ? ["brand", "subtitle"] : ["brand"],
							textSlotText: cleanSubtitle
								? { brand: cleanBrand, subtitle: cleanSubtitle }
								: { brand: cleanBrand },
							textSlotStyles: cleanSubtitle
								? {
										brand: { ...suiteFontSpec, bold: true, color: activeTheme.fg },
										subtitle: { fontFamily: suiteFontSpec.fontFamily, bold: false, color: activeTheme.fg },
									}
								: {
										brand: { ...suiteFontSpec, bold: true, color: activeTheme.fg },
									},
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

	const physScale = Math.min(250 / Math.max(widthMm, 1), 240 / Math.max(heightMm, 1));
	const physW = Math.max(isCare ? 132 : isSize ? 96 : 120, Math.round(widthMm * physScale));
	const physH = Math.max(isCare ? 220 : isSize ? 128 : 68, Math.round(heightMm * physScale));

	const schematicScale = Math.min(220 / Math.max(widthMm, 1), 190 / Math.max(heightMm, 1));
	const sw = widthMm * schematicScale;
	const sh = heightMm * schematicScale;
	const padLeft = 28;
	const padRight = 64;
	const padTop = 28;
	const padBottom = 26;
	const svgW = sw + padLeft + padRight;
	const svgH = sh + padTop + padBottom;
	const edX = padLeft + schematicRegion.left * schematicScale;
	const edY = padTop + schematicRegion.top * schematicScale;
	const edW = Math.max(0, schematicRegion.width * schematicScale);
	const edH = Math.max(0, schematicRegion.height * schematicScale);
	const sewGeom = useMemo(
		() =>
			computeSewGuideGeometryMm({
				widthMm,
				heightMm,
				fixMethod,
				foldBackMm,
				seamAllowanceMm,
			}),
		[widthMm, heightMm, fixMethod, foldBackMm, seamAllowanceMm],
	);
	const foldGeom = useMemo(
		() =>
			computeFoldGuideGeometryMm({
				widthMm,
				heightMm,
				foldMethod,
				fixMethod,
				foldBackMm,
			}),
		[widthMm, heightMm, foldMethod, fixMethod, foldBackMm],
	);

	const cleanBrandText = (brandName.trim() || "YOUR BRAND").toUpperCase();
	const cleanSubText = subtitle.trim();
	const fontSpec = fontStyleToCanvasSpec(fontStyleId);
	const svgFontFamily = resolveFontOption(fontSpec.fontFamily).cssFamily;
	const svgFontWeight = fontSpec.bold ? 700 : 500;
	const svgFontStyle = fontStyleId === "soft" ? "italic" : "normal";
	const svgTrackingEm =
		trackingId === "tight" ? 0.04 : trackingId === "wide" ? (isCare ? 0.1 : 0.2) : 0.1;
	const innerW = Math.max(8, edW - (showFrame ? 10 : 6));
	const cx = edX + edW / 2;

	const careLines = activeComp.careTextZh.split("\n").filter(Boolean);
	const careSymCount = activeComp.careSymbols.length;
	const careIconGap = 4;
	const careIconBaseSize = Math.max(
		9,
		Math.min(16, (innerW - careIconGap * Math.max(0, careSymCount - 1)) / Math.max(careSymCount, 1)),
	);
	const careBrandSize = fitSvgFontSize(cleanBrandText, innerW, 11, 5.5, svgTrackingEm);
	const careSubSize = fitSvgFontSize(cleanSubText, innerW, 7.5, 4.8, 0.04);
	const careCompSize = fitSvgFontSize(activeComp.label, innerW, 8.5, 5);
	const careLineSize = careLines.reduce(
		(min, line) => Math.min(min, fitSvgFontSize(line, innerW, 7.5, 4.8)),
		7.5,
	);
	const availCareH = Math.max(20, edH - 12);
	const rawBrandH =
		logoMode === "image" && logoDataUrl ? Math.min(24, availCareH * 0.18) : careBrandSize * 1.25;
	const rawSubH = cleanSubText ? careSubSize * 1.3 : 0;
	const rawDividerH = 10;
	const rawCompH = careCompSize * 1.35;
	const rawLinesH = careLines.length * (careLineSize * 1.35);
	const rawIconsH = careSymCount > 0 ? careIconBaseSize + 4 : 0;
	const rawGapSum = 4 + (cleanSubText ? 2 : 0) + 5 + 4 + (careSymCount > 0 ? 6 : 0);
	const careVScale = Math.min(
		1,
		availCareH / Math.max(1, rawBrandH + rawSubH + rawDividerH + rawCompH + rawLinesH + rawIconsH + rawGapSum),
	);
	const scaledCareBrandH = rawBrandH * careVScale;
	const scaledCareSubH = rawSubH * careVScale;
	const scaledCareCompH = rawCompH * careVScale;
	const scaledCareLineStep = careLineSize * 1.35 * careVScale;
	const scaledCareIconSize = careIconBaseSize * careVScale;
	const scaledCareIconGap = careIconGap * careVScale;
	const careContentTotalH =
		scaledCareBrandH +
		(cleanSubText ? 2 * careVScale + scaledCareSubH : 0) +
		rawDividerH * careVScale +
		scaledCareCompH +
		4 * careVScale +
		careLines.length * scaledCareLineStep +
		(careSymCount > 0 ? 6 * careVScale + scaledCareIconSize : 0);
	let careCursorY = edY + Math.max(6, (edH - careContentTotalH) / 2);
	const careBrandTopY = careCursorY;
	careCursorY += scaledCareBrandH + (cleanSubText ? 2 * careVScale : 0);
	const careSubBaseY = careCursorY + scaledCareSubH * 0.78;
	careCursorY += scaledCareSubH;
	const careDividerY = careCursorY + (rawDividerH * careVScale) / 2;
	careCursorY += rawDividerH * careVScale;
	const careCompBaseY = careCursorY + scaledCareCompH * 0.8;
	careCursorY += scaledCareCompH + 4 * careVScale;
	const careFirstLineBaseY = careCursorY + scaledCareLineStep * 0.78;
	careCursorY += careLines.length * scaledCareLineStep + 6 * careVScale;
	const careIconsTopY = careCursorY;
	const careIconsRowW =
		careSymCount * scaledCareIconSize + Math.max(0, careSymCount - 1) * scaledCareIconGap;
	const careIconsStartX = cx - careIconsRowW / 2;

	const mainBrandSize = fitSvgFontSize(cleanBrandText, innerW, 13, 6, svgTrackingEm);
	const mainSubSize = fitSvgFontSize(cleanSubText, innerW, 8.5, 5, 0.06);
	const mainLogoImgH = Math.max(10, Math.min(edH * (cleanSubText ? 0.56 : 0.78), 40));
	const mainLogoImgW = Math.max(12, Math.min(innerW, mainLogoImgH * 2.8));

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
						<p className="text-[length:var(--text-mark)] text-brown/80">
							新手建议：不确定尺寸或折法可直接沿用默认值，进入画板后还能随时调整文字、颜色、图标与对齐。
						</p>
					</section>

					{/* Step 2 */}
					<section className="space-y-4 rounded-[var(--radius-sm)] border border-line bg-paper p-5">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className="text-[length:var(--text-body)] font-medium text-ink">
								{isSize ? "02 · 尺码内容与样式" : "02 · 品牌标识与内容"}
							</h2>
							{!isSize ? (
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
							) : null}
						</div>

						{isSize ? (
							<div className="space-y-3">
								<div className="space-y-2">
									<p className="text-[length:var(--text-mark)] text-brown">
										选择尺码内容（进入画板后可继续调整字体与位置）
									</p>
									<div className="flex flex-wrap gap-1.5" data-configure-size-picker>
										{SIZE_OPTIONS.map((opt) => (
											<button
												key={opt}
												type="button"
												onClick={() => setSizeValue(opt)}
												className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1 text-[length:var(--text-mark)] font-medium transition-colors ${
													sizeValue === opt
														? "border-ink bg-ink text-paper"
														: "border-line bg-white text-brown hover:border-ink"
												}`}
											>
												{opt}
											</button>
										))}
									</div>
								</div>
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
							<>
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
											已选图片将随项目自动上传至画板；进入后可继续微调位置与大小。
										</p>
									</div>
								)}

								{!isCare && includeSuiteCompanions ? (
									<div className="space-y-2 border-t border-dashed border-line pt-3">
										<p className="text-[length:var(--text-mark)] text-brown">
											配套码标默认尺码
										</p>
										<div className="flex flex-wrap gap-1.5" data-configure-size-picker>
											{SIZE_OPTIONS.map((opt) => (
												<button
													key={opt}
													type="button"
													onClick={() => setSizeValue(opt)}
													className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1 text-[length:var(--text-mark)] font-medium transition-colors ${
														sizeValue === opt
															? "border-ink bg-ink text-paper"
															: "border-line bg-white text-brown hover:border-ink"
													}`}
												>
													{opt}
												</button>
											))}
										</div>
									</div>
								) : null}
							</>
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
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<h2 className="text-[length:var(--text-body)] font-medium text-ink">
								03 · 空白标模板与材质配色
							</h2>
							<Link
								to="/styles"
								className="text-[length:var(--text-mark)] text-brown underline hover:text-brick"
							>
								去样式库浏览全部空白标模板 →
							</Link>
						</div>

						{printableTemplates.length > 0 ? (
							<div className="space-y-1.5" data-configure-template-picker>
								<p className="text-[length:var(--text-mark)] text-brown">
									选择标准空白标模板（决定成品尺寸、折法与固定方式）
								</p>
								<div className="grid gap-2 sm:grid-cols-2">
									{printableTemplates.map((entry) => {
										const d = entry.detail.detail.itemDefaults;
										const active = selectedTemplateEntry?.tpl.id === entry.tpl.id;
										const tplFold = resolveFoldMethodForItem(
											d.materialType,
											d.wovenTaxonomy?.wovenFoldMethod,
											d.foldMethod,
										);
										const tplFix = resolveFixMethodForItem(
											d.materialType,
											d.wovenTaxonomy?.fixMethod,
										);
										return (
											<button
												key={entry.tpl.id}
												type="button"
												onClick={() => handleSelectTemplate(entry)}
												className={`cursor-pointer rounded-[var(--radius-sm)] border p-2.5 text-left transition-colors ${
													active
														? "border-brick bg-brick/5"
														: "border-line bg-white hover:border-brown"
												}`}
											>
												<span className="block truncate text-[length:var(--text-meta)] font-medium text-ink">
													{entry.tpl.name}
												</span>
												<span className="mt-0.5 block truncate text-[length:var(--text-mark)] text-brown">
													{d.finishedWidthMm}×{d.finishedHeightMm}mm · {WOVEN_FOLD_LABELS[tplFold]} · {FIX_METHOD_LABELS[tplFix]}
												</span>
											</button>
										);
									})}
								</div>
							</div>
						) : null}

						<div
							data-configure-locked-specs
							className="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-linen/50 p-3 text-[length:var(--text-mark)]"
						>
							<p className="font-medium text-ink">
								工艺规格（由模板统一锁定，只读）
							</p>
							<dl className="grid gap-x-4 gap-y-1 text-brown sm:grid-cols-2">
								<div className="flex justify-between gap-2 sm:block">
									<dt className="inline">当前模板：</dt>
									<dd className="inline text-ink">
										{selectedTemplateEntry?.tpl.name ?? "默认场景预设"}
									</dd>
								</div>
								<div className="flex justify-between gap-2 sm:block">
									<dt className="inline">成品尺寸：</dt>
									<dd className="inline tabular-nums text-ink">
										{widthMm}×{heightMm} mm
									</dd>
								</div>
								<div className="flex justify-between gap-2 sm:block">
									<dt className="inline">折叠方式：</dt>
									<dd className="inline text-ink">
										{WOVEN_FOLD_LABELS[foldMethod]}
									</dd>
								</div>
								<div className="flex justify-between gap-2 sm:block">
									<dt className="inline">折位 / 对折：</dt>
									<dd className="inline text-ink">
										{foldGeom.label || "无折位（直切）"}
									</dd>
								</div>
								<div className="flex justify-between gap-2 sm:block">
									<dt className="inline">固定方式：</dt>
									<dd className="inline text-ink">
										{FIX_METHOD_LABELS[fixMethod]}
									</dd>
								</div>
								<div className="flex justify-between gap-2 sm:block">
									<dt className="inline">缝份：</dt>
									<dd className="inline tabular-nums text-ink">
										{seamAllowanceMm} mm
									</dd>
								</div>
								<div className="flex justify-between gap-2 sm:block">
									<dt className="inline">安装位置：</dt>
									<dd className="inline text-ink">
										{INSTALL_PLACEMENT_LABELS[installPlacement]}
									</dd>
								</div>
								{isSize && sizePipMm > 0 ? (
									<div className="flex justify-between gap-2 sm:block">
										<dt className="inline">可见高：</dt>
										<dd className="inline tabular-nums text-ink">
											{sizePipMm} mm
										</dd>
									</div>
								) : null}
							</dl>
							<p className="text-[11px] text-brown/85">
								折位、固定方式与成品尺寸由标准模板统一锁定，确保打样与大货生产严格对齐。
							</p>
						</div>

						<div className="grid gap-2 sm:grid-cols-2">
							{availableMaterials.map((m) => {
								const thumbUrl = materialImageUrl(m.imageAssetKey);
								return (
									<button
										key={m.id}
										type="button"
										onClick={() => setMaterialId(m.id)}
										className={`flex cursor-pointer items-center gap-3 rounded-[var(--radius-sm)] border p-2.5 text-left transition-colors ${
											activeMaterial.id === m.id
												? "border-brick bg-brick/5"
												: "border-line bg-white hover:border-brown"
										}`}
									>
										{thumbUrl ? (
											<img
												src={thumbUrl}
												alt={m.name}
												className="h-10 w-10 shrink-0 rounded-[var(--radius-sm)] border border-line object-cover"
											/>
										) : (
											<span
												className="h-10 w-10 shrink-0 rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/60"
												aria-hidden
											/>
										)}
										<span className="min-w-0 flex-1">
											<span className="block truncate text-[length:var(--text-meta)] font-medium text-ink">
												{m.name}
											</span>
											<span className="mt-0.5 block truncate text-[length:var(--text-mark)] text-brown">
												{m.desc}
											</span>
										</span>
									</button>
								);
							})}
						</div>

						<div>
							<p className="mb-1.5 text-[length:var(--text-mark)] text-brown">
								底色与配色
							</p>
							<div className="flex flex-wrap items-center gap-2">
								{themeOptions.map((t) => (
									<button
										key={t.id}
										type="button"
										title={t.name}
										aria-label={`底色：${t.name}`}
										onClick={() => setThemeId(t.id)}
										className={`h-8 w-8 cursor-pointer rounded-full border-2 transition-transform ${
											activeTheme.id === t.id ? "scale-110 border-brick" : "border-line"
										}`}
										style={{ backgroundColor: t.bg }}
									/>
								))}
								<span className="ml-1 text-[length:var(--text-mark)] text-brown">
									{activeTheme.name}
								</span>
							</div>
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
						<div className="flex flex-wrap items-center gap-3 pt-1 text-[length:var(--text-mark)]">
							<label className="inline-flex items-center gap-2 text-brown">
								<span>自定义数量（pcs）</span>
								<input
									type="number"
									data-configure-custom-qty=""
									min={effectiveMoq}
									step={50}
									value={qty}
									onChange={(e) => {
										const n = Number(e.target.value);
										if (Number.isFinite(n) && n > 0) setQty(Math.round(n));
									}}
									className="h-8 w-28 rounded-[var(--radius-sm)] border border-line bg-white px-2 text-[length:var(--text-meta)] tabular-nums text-ink outline-none focus:border-brick"
								/>
							</label>
							<span className="text-brown/80">起订量 {effectiveMoq} pcs</span>
							{qty < effectiveMoq ? (
								<span className="text-ochre">
									低于起订量，将按 {effectiveMoq} pcs 计价
								</span>
							) : null}
						</div>
						{!isCare && !isSize ? (
							<label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-sm)] border border-dashed border-line bg-linen/45 px-3 py-2.5 text-[length:var(--text-mark)] text-brown hover:border-brick/60">
								<input
									type="checkbox"
									data-configure-include-suite
									checked={includeSuiteCompanions}
									onChange={(e) => setIncludeSuiteCompanions(e.target.checked)}
									className="mt-0.5 accent-brick"
								/>
								<span>
									<span className="font-medium text-ink">
										顺带生成同风格码标与洗水标（一套进画板）
									</span>
									<span className="mt-0.5 block text-brown/80">
										默认仅生成当前 1 款主标；勾选后将自动创建同配色、同字体的码标（{sizeValue}）与洗水标一起进入画板微调。
									</span>
								</span>
							</label>
						) : null}
					</section>
				</div>

				{/* Right Sticky Column: Dual Preview + Action */}
				<aside className="space-y-4 lg:sticky lg:top-6 lg:col-span-5">
					<div className="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-paper">
						<div className="flex gap-1 border-b border-line bg-linen p-1">
							<button
								type="button"
								aria-pressed={previewMode === "physical"}
								onClick={() => setPreviewMode("physical")}
								className={`flex-1 cursor-pointer rounded-[var(--radius-sm)] py-2 text-[length:var(--text-mark)] font-medium transition-colors ${
									previewMode === "physical"
										? "bg-brick text-paper"
										: "text-brown hover:text-ink"
								}`}
							>
								实缝效果
							</button>
							<button
								type="button"
								aria-pressed={previewMode === "schematic"}
								onClick={() => setPreviewMode("schematic")}
								className={`flex-1 cursor-pointer rounded-[var(--radius-sm)] py-2 text-[length:var(--text-mark)] font-medium transition-colors ${
									previewMode === "schematic"
										? "bg-brick text-paper"
										: "text-brown hover:text-ink"
								}`}
							>
								规格线稿
							</button>
						</div>

						{previewMode === "physical" && sewGeom.edge !== "none" ? (
							<div className="flex items-center justify-between border-b border-line bg-linen/45 px-3 py-1.5 text-[length:var(--text-mark)]">
								<span className="text-brown/85">
									默认显示真实针迹，开启辅助可查看缝份禁印区
								</span>
								<button
									type="button"
									data-configure-toggle-sew-guides
									aria-pressed={showSewGuides}
									title="在实缝效果中叠加车缝禁印区与车缝位辅助线（默认关闭）"
									onClick={() => setShowSewGuides((v) => !v)}
									className={`shrink-0 cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-mark)] transition-colors ${
										showSewGuides
											? "border-brick bg-brick/10 text-brick"
											: "border-line bg-paper text-brown hover:border-brown"
									}`}
								>
									车缝位辅助
								</button>
							</div>
						) : null}

						<div className="flex min-h-[260px] flex-col items-center justify-center p-6">
							{previewMode === "physical" ? (
								<div className="flex w-full flex-col items-center gap-3">
									<div
										data-configure-physical-label
										className={`relative isolate flex flex-col items-center justify-center overflow-hidden border text-center shadow-sm ${
											isCare ? "px-2 py-2.5" : "px-3.5 py-2.5"
										}`}
										style={{
											backgroundColor: activeTheme.bg,
											color: activeTheme.fg,
											borderColor: activeTheme.border,
											width: physW,
											minHeight: physH,
										}}
									>
										{activeMaterialTextureUrl ? (
											<div
												data-configure-material-texture
												data-texture-url={activeMaterialTextureUrl}
												aria-hidden
												className="pointer-events-none absolute inset-0"
												style={{
													backgroundImage: `url(${activeMaterialTextureUrl})`,
													backgroundSize: "cover",
													backgroundPosition: "center",
													mixBlendMode: darkTheme ? "soft-light" : "multiply",
													opacity: darkTheme ? 0.42 : 0.72,
												}}
											/>
										) : null}
										<SewGuideOverlaySvg
											geometry={sewGeom}
											widthMm={widthMm}
											heightMm={heightMm}
											pixelWidth={physW}
											pixelHeight={physH}
											darkSurface={darkTheme}
											showSeamGuides={showSewGuides}
											zIndexClass="z-20"
										/>
										<div
											className={`relative z-10 w-full ${
												isCare ? "px-1.5 py-1.5" : isSize ? "px-1.5 py-3" : "px-2.5 py-1.5"
											} ${showFrame ? "border border-current/55" : ""}`}
										>
											{isSize ? (
												<p
													data-configure-size-preview
													className={`text-2xl font-semibold uppercase tracking-[0.08em] ${activeFont.className}`}
												>
													{sizeValue}
												</p>
											) : logoMode === "image" && logoDataUrl ? (
												<img
													src={logoDataUrl}
													alt={brandName}
													className="mx-auto max-h-10 max-w-full object-contain"
												/>
											) : (
												<p
													className={
														isCare
															? `max-w-full break-words text-[12px] leading-tight uppercase ${activeFont.className} ${
																	trackingId === "wide"
																		? "tracking-[0.12em]"
																		: activeTracking.className
																}`
															: `truncate text-base uppercase ${activeFont.className} ${activeTracking.className}`
													}
												>
													{brandName.trim() || "YOUR BRAND"}
												</p>
											)}
											{!isSize && subtitle.trim() ? (
												<p
													className={
														isCare
															? "mt-0.5 max-w-full break-words text-[10px] leading-tight opacity-80"
															: "mt-1 truncate text-[length:var(--text-mark)] opacity-75"
													}
												>
													{subtitle}
												</p>
											) : null}
											{isCare ? (
												<div className="mt-1.5 space-y-1 border-t border-dashed border-current/35 pt-1.5 text-[10px] leading-snug">
													<p className="font-medium">{activeComp.label}</p>
													<p className="whitespace-pre-line opacity-85">
														{activeComp.careTextZh}
													</p>
													<div
														data-configure-care-symbols
														className="flex flex-nowrap items-center justify-center gap-1.5 pt-1"
													>
														{activeComp.careSymbols.map((id) => {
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
												</div>
											) : null}
										</div>
									</div>
									<div className="space-y-0.5 text-center">
										<p className="text-[length:var(--text-mark)] text-brown">
											{activeMaterial.name} · {WOVEN_FOLD_LABELS[foldMethod]} · {FIX_METHOD_LABELS[fixMethod]} · {widthMm}×{heightMm} mm
										</p>
										{activeMaterialTextureUrl ? (
											<p className="text-[11px] text-brown/75">
												材质纹理示意（实拍布面）
											</p>
										) : null}
									</div>
								</div>
							) : (
								<div className="flex w-full flex-col items-center gap-2">
									<svg
										data-configure-schematic
										viewBox={`0 0 ${svgW} ${svgH}`}
										className="h-auto w-full max-w-[340px]"
										role="img"
										aria-label="规格线稿"
									>
										<defs>
											<clipPath id="cfg-label-clip">
												<rect x={padLeft} y={padTop} width={sw} height={sh} />
											</clipPath>
											<clipPath id="cfg-editable-clip">
												<rect x={edX} y={edY} width={edW} height={edH} />
											</clipPath>
										</defs>
										<rect
											data-configure-schematic-label
											x={padLeft}
											y={padTop}
											width={sw}
											height={sh}
											fill={activeTheme.bg}
										/>
										{activeMaterialTextureUrl ? (
											<image
												href={activeMaterialTextureUrl}
												x={padLeft}
												y={padTop}
												width={sw}
												height={sh}
												preserveAspectRatio="xMidYMid slice"
												clipPath="url(#cfg-label-clip)"
												opacity={darkTheme ? 0.35 : 0.45}
												style={{ mixBlendMode: darkTheme ? "soft-light" : "multiply" }}
											/>
										) : null}
										<rect
											x={padLeft}
											y={padTop}
											width={sw}
											height={sh}
											fill="none"
											stroke="#252422"
											strokeWidth={1.5}
										/>
										{edW > 0 && edH > 0 ? (
											<rect
												x={edX}
												y={edY}
												width={edW}
												height={edH}
												fill="none"
												stroke={darkTheme ? GUIDE_COLORS.safeArea.strokeDark : GUIDE_COLORS.safeArea.stroke}
												strokeDasharray={GUIDE_COLORS.safeArea.dasharray}
												strokeWidth={0.9}
												opacity={0.9}
											/>
										) : null}
										{foldGeom.lines.map((line, idx) => (
											<line
												key={`cfg-fold-${line.kind}-${idx}`}
												data-spec-fold-line={line.kind}
												x1={padLeft + line.x1 * schematicScale}
												y1={padTop + line.y1 * schematicScale}
												x2={padLeft + line.x2 * schematicScale}
												y2={padTop + line.y2 * schematicScale}
												stroke={darkTheme ? GUIDE_COLORS.fold.strokeDark : GUIDE_COLORS.fold.stroke}
												strokeDasharray={
													line.kind === "fold_edge"
														? GUIDE_COLORS.fold.dasharray
														: GUIDE_COLORS.fold.creaseDasharray
												}
												strokeWidth={line.kind === "fold_edge" ? 1.5 : 1.0}
												opacity={0.95}
											/>
										))}
										{sewGeom.seamZones.map((zone) => (
											<rect
												key={`cfg-zone-${zone.side}`}
												data-sew-guide-zone={zone.side}
												x={padLeft + zone.x * schematicScale}
												y={padTop + zone.y * schematicScale}
												width={zone.width * schematicScale}
												height={zone.height * schematicScale}
												fill={darkTheme ? GUIDE_COLORS.seam.fillDark : GUIDE_COLORS.seam.fill}
											/>
										))}
										{sewGeom.seamBoundaryLines.map((line) => {
											const isVert = Math.abs(line.x1 - line.x2) < 1e-6;
											const isHoriz = Math.abs(line.y1 - line.y2) < 1e-6;
											const capInset = 0.6;
											const x1 = padLeft + line.x1 * schematicScale + (isHoriz ? capInset : 0);
											const x2 = padLeft + line.x2 * schematicScale - (isHoriz ? capInset : 0);
											const y1 = padTop + line.y1 * schematicScale + (isVert ? capInset : 0);
											const y2 = padTop + line.y2 * schematicScale - (isVert ? capInset : 0);
											return (
												<line
													key={`cfg-seam-line-${line.side}`}
													data-sew-guide-line={line.side}
													x1={x1}
													y1={y1}
													x2={x2}
													y2={y2}
													stroke={darkTheme ? GUIDE_COLORS.seam.strokeDark : GUIDE_COLORS.seam.stroke}
													strokeDasharray={GUIDE_COLORS.seam.dasharray}
													strokeWidth={0.95}
												/>
											);
										})}
										{showFrame && edW > 6 && edH > 6 ? (
											<rect
												data-schematic-frame
												x={edX + 2}
												y={edY + 2}
												width={Math.max(0, edW - 4)}
												height={Math.max(0, edH - 4)}
												fill="none"
												stroke={activeTheme.fg}
												strokeWidth={0.9}
												opacity={0.65}
											/>
										) : null}
										<g clipPath="url(#cfg-editable-clip)" color={activeTheme.fg}>
											{isCare ? (
												<>
													{logoMode === "image" && logoDataUrl ? (
														<image
															href={logoDataUrl}
															x={cx - innerW / 2}
															y={careBrandTopY}
															width={innerW}
															height={scaledCareBrandH}
															preserveAspectRatio="xMidYMid meet"
														/>
													) : (
														<text
															x={cx}
															y={careBrandTopY + scaledCareBrandH * 0.78}
															textAnchor="middle"
															fontSize={careBrandSize * careVScale}
															fontFamily={svgFontFamily}
															fontWeight={svgFontWeight}
															fontStyle={svgFontStyle}
															letterSpacing={`${svgTrackingEm}em`}
															fill={activeTheme.fg}
														>
															{cleanBrandText}
														</text>
													)}
													{cleanSubText ? (
														<text
															x={cx}
															y={careSubBaseY}
															textAnchor="middle"
															fontSize={careSubSize * careVScale}
															fontFamily={svgFontFamily}
															fill={activeTheme.fg}
															opacity={0.8}
														>
															{cleanSubText}
														</text>
													) : null}
													<line
														x1={edX + 5}
														y1={careDividerY}
														x2={edX + edW - 5}
														y2={careDividerY}
														stroke={activeTheme.fg}
														strokeDasharray="2 2"
														strokeWidth={0.7}
														opacity={0.45}
													/>
													<text
														x={cx}
														y={careCompBaseY}
														textAnchor="middle"
														fontSize={careCompSize * careVScale}
														fontFamily={svgFontFamily}
														fontWeight={600}
														fill={activeTheme.fg}
													>
														{activeComp.label}
													</text>
													{careLines.map((line, idx) => (
														<text
															key={`${idx}-${line}`}
															x={cx}
															y={careFirstLineBaseY + idx * scaledCareLineStep}
															textAnchor="middle"
															fontSize={careLineSize * careVScale}
															fontFamily={svgFontFamily}
															fill={activeTheme.fg}
															opacity={0.85}
														>
															{line}
														</text>
													))}
													{activeComp.careSymbols.map((symId, idx) => (
														<CareSymbolSvg
															key={symId}
															symbolId={symId}
															label={CARE_SYMBOL_LABELS[symId] ?? symId}
															data-schematic-care-symbol={symId}
															x={careIconsStartX + idx * (scaledCareIconSize + scaledCareIconGap)}
															y={careIconsTopY}
															width={scaledCareIconSize}
															height={scaledCareIconSize}
														/>
													))}
												</>
											) : isSize ? (
												<text
													data-schematic-size-label
													x={cx}
													y={edY + edH / 2 + Math.min(24, innerW * 0.42) * 0.35}
													textAnchor="middle"
													fontSize={Math.max(11, Math.min(24, innerW * 0.42, edH * 0.4))}
													fontFamily={svgFontFamily}
													fontWeight={700}
													letterSpacing="0.06em"
													fill={activeTheme.fg}
												>
													{sizeValue}
												</text>
											) : (
												<>
													{logoMode === "image" && logoDataUrl ? (
														<image
															href={logoDataUrl}
															x={cx - mainLogoImgW / 2}
															y={
																cleanSubText
																	? edY + edH * 0.4 - mainLogoImgH / 2
																	: edY + edH / 2 - mainLogoImgH / 2
															}
															width={mainLogoImgW}
															height={mainLogoImgH}
															preserveAspectRatio="xMidYMid meet"
														/>
													) : (
														<text
															x={cx}
															y={
																cleanSubText
																	? edY + edH * 0.45 + mainBrandSize * 0.25
																	: edY + edH / 2 + mainBrandSize * 0.35
															}
															textAnchor="middle"
															fontSize={mainBrandSize}
															fontFamily={svgFontFamily}
															fontWeight={svgFontWeight}
															fontStyle={svgFontStyle}
															letterSpacing={`${svgTrackingEm}em`}
															fill={activeTheme.fg}
														>
															{cleanBrandText}
														</text>
													)}
													{cleanSubText ? (
														<text
															x={cx}
															y={edY + edH * 0.78 + mainSubSize * 0.2}
															textAnchor="middle"
															fontSize={mainSubSize}
															fontFamily={svgFontFamily}
															letterSpacing="0.06em"
															fill={activeTheme.fg}
															opacity={0.8}
														>
															{cleanSubText}
														</text>
													) : null}
												</>
											)}
										</g>
										<text
											x={padLeft + sw / 2}
											y={padTop - 10}
											textAnchor="middle"
											fontSize={11}
											fill="#4b3830"
										>
											{widthMm} mm
										</text>
										<text
											x={padLeft + sw + 8}
											y={padTop + sh / 2 + 4}
											textAnchor="start"
											fontSize={11}
											fill="#4b3830"
										>
											{heightMm} mm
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
							<GuideLegend
								compact
								keys={previewMode === "physical" ? ["seam", "stitch"] : ["seam", "fold", "safeArea"]}
								className="mt-3 justify-center"
							/>
						</div>

						<div className="space-y-2 border-t border-line bg-white p-5">
							{liveQuote.quote.itemLines.length > 1 ? (
								<>
									<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-meta)]">
										<span className="text-brown">
											套组物料合计（{liveQuote.quote.itemLines.length} 件 · 各 {effectiveQty} pcs，含版/打样）
										</span>
										<span className="font-medium tabular-nums text-ink">
											{formatUsd(liveQuote.quote.itemsSubtotalCents)}
										</span>
									</div>
									<ul className="space-y-1 text-[length:var(--text-mark)] text-brown/90">
										{liveQuote.quote.itemLines.map((line) => (
											<li
												key={line.itemId}
												className="flex items-baseline justify-between gap-2"
											>
												<span className="truncate">{line.name}</span>
												<span className="shrink-0 tabular-nums text-ink">
													{formatUsd(line.unitCents)}/pc · {formatUsd(line.lineTotalCents)}
												</span>
											</li>
										))}
									</ul>
								</>
							) : (
								<>
									<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-meta)]">
										<span className="text-brown">参考单价</span>
										<span className="font-medium tabular-nums text-ink">
											{formatUsd(liveQuote.line.unitCents)} / pc（阶梯 {liveQuote.line.tierLabel}）
										</span>
									</div>
									<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-mark)] text-brown">
										<span>标签小计（{effectiveQty} pcs）</span>
										<span className="tabular-nums text-ink">
											{formatUsd(
												liveQuote.line.subtotalCents +
													liveQuote.line.materialSurchargeCents +
													liveQuote.line.processSurchargeCents +
													liveQuote.line.sewSurchargeCents,
											)}
										</span>
									</div>
								</>
							)}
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
								<span>
									{liveQuote.quote.itemLines.length > 1
										? "其中制版费 + 打样费"
										: "制版费 + 打样费"}
								</span>
								<span className="tabular-nums text-ink">
									{formatUsd(
										liveQuote.quote.itemLines.reduce(
											(sum, l) => sum + l.plateFeeCents,
											0,
										),
									)}{" "}
									+{" "}
									{formatUsd(
										liveQuote.quote.itemLines.reduce(
											(sum, l) => sum + l.sampleFeeCents,
											0,
										),
									)}
								</span>
							</div>
							{liveQuote.quote.fees.bundleDiscountCents > 0 ? (
								<div className="flex items-baseline justify-between gap-2 text-[length:var(--text-mark)] text-moss">
									<span>
										套装折扣（{liveQuote.quote.fees.bundleDiscountPercent}%）
									</span>
									<span className="tabular-nums">
										−{formatUsd(liveQuote.quote.fees.bundleDiscountCents)}
									</span>
								</div>
							) : null}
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
								{templatesLoading ? (
									<span className="text-[length:var(--text-meta)] text-brown">
										加载模板报价…
									</span>
								) : (
									<span
										data-configure-total
										className="font-display text-2xl tabular-nums text-brick"
									>
										{formatUsd(liveQuote.quote.projectTotalCents)}
									</span>
								)}
							</div>

							{error ? (
								<p role="alert" className="text-[length:var(--text-mark)] text-brick">
									{error}
								</p>
							) : null}

							<button
								type="button"
								disabled={submitting || templatesLoading || regionTooSmall}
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
