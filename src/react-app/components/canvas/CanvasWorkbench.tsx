import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { isCareLabelType, type MaterialType, type StyleCard } from "../../../shared/catalog";
import {
	AUTO_CARE_OVERWRITE_CONFIRM_MESSAGE,
	buildCareFabricSelection,
	FABRIC_PRESET_OVERWRITE_CONFIRM_MESSAGE,
	hasManualCare,
	planCareCompositionCommit,
} from "../../../shared/garment-fabric-apply";
import type { GarmentFabricPreset } from "../../../shared/garment-fabric-presets";
import { newCareIssues, type CareIssue } from "../../../shared/care-validation";
import {
	buildContrastAutoFixPatch,
	detectCanvasConflicts,
	resolveItemBaseColor,
} from "../../../shared/canvas-conflicts";
import type { ProductTypeSpec } from "../../../shared/product-types";
import {
	ALL_PRODUCT_TYPES,
	getProductTypeSpec,
} from "../../../shared/product-types";
import type { MaterialRecord } from "../../../shared/materials";
import { fetchCatalogMaterials } from "../../lib/catalog-api";
import { fetchProductTypes } from "../../lib/product-types-api";
import type {
	DesignItemParams,
	DesignItemRecord,
	ProjectBundleResponse,
} from "../../../shared/design";
import {
	CANVAS_MAX_ZOOM,
	CANVAS_RULER_PX,
	CANVAS_TOOLBAR_PX,
	type CanvasItemPosition,
	type CanvasUiState,
} from "../../../shared/canvas-ui";
import {
	buildProjectQuotePayload,
	quoteSummaryForHeader,
} from "../../../shared/quote";
import { mergeAddedProjectItem } from "../../../shared/merge-project-bundle";
import { deriveEditableRegionMm, hasPrintableEditableRegion } from "../../../shared/canvas-editable-region";
import { loadCanvasUi, saveCanvasUi } from "../../lib/canvas-ui-storage";
import { fitWorkbenchItems, placeWorkbenchItems } from "../../lib/workbench-layout";
import { useWorkbenchProject } from "../../lib/use-workbench-project";
import type { ItemContent } from "../../../shared/item-content";
import { definitionSummaryLabel, listItemDefinitionGaps } from "../../../shared/item-definition";
import {
	mergeItemContent,
	seedCustomerCanvasDefaults,
	washLabelCompositionProvided,
} from "../../../shared/item-content";
import { foldFixPairHint, LABEL_KIND_LABELS } from "../../../shared/woven-taxonomy";
import {
	addProjectItem,
	deleteProjectItem,
	explainProjectError,
	fetchProjectBundle,
	patchDesignItemParams,
} from "../../lib/projects-api";
import {
	SUITE_ROLE_LABELS,
	SUITE_ROLE_ORDER,
	suiteRoleFor,
	type SuiteRole,
} from "../../../shared/suite-roles";
import { ProjectQuotePanel } from "./ProjectQuotePanel";
import { WorkOrderPreview } from "./WorkOrderPreview";
import type { CanvasElementKey } from "../../../shared/canvas-element-layout";
import { CanvasElementLayersPanel } from "./CanvasElementLayersPanel";
import { GuideLegend } from "../GuideLegend";
import { ItemContentDrawer } from "./ItemContentDrawer";
import { CustomerSpecsDrawer } from "./CustomerSpecsDrawer";
import { LiteEditorBar } from "./LiteEditorBar";
import { MmCanvasViewport } from "./MmCanvasViewport";
import { TemplatePicker } from "../TemplatePicker";

type RightPanelTab = "elements" | "specs";

interface CanvasWorkbenchProps {
	projectId: string;
	initialBundle: ProjectBundleResponse;
}

export function CanvasWorkbench({
	projectId,
	initialBundle,
}: CanvasWorkbenchProps) {
	const {
		bundle,
		bundleRef,
		update,
		edit,
		upload,
		queue,
		editKey,
		retry,
		discardItem,
		hasConflict,
	} = useWorkbenchProject(projectId, initialBundle);
	const [ui, setUi] = useState<CanvasUiState>(() => {
		const stored = loadCanvasUi(projectId);
		const validSelection = initialBundle.items.some((i) => i.id === stored.selectedItemId);
		const initialItem = initialBundle.items.find((i) => suiteRoleFor(i.materialType) === "main")
			?? initialBundle.items[0];
		return {
			...stored,
			selectedItemId: validSelection ? stored.selectedItemId : initialItem?.id ?? null,
			itemPositions: placeWorkbenchItems(initialBundle.items, stored.itemPositions),
		};
	});
	const [adding, setAdding] = useState(false);
	const [addError, setAddError] = useState<string | null>(null);
	const [removingId, setRemovingId] = useState<string | null>(null);
	const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
	const [removeError, setRemoveError] = useState<string | null>(null);
	const [pickerRole, setPickerRole] = useState<SuiteRole | null>(null);
	const [pickedStyle, setPickedStyle] = useState<StyleCard | null>(null);
	const [panMode, setPanMode] = useState(false);
	const [rightTab, setRightTab] = useState<RightPanelTab>("elements");
	const [careNotice, setCareNotice] = useState<{ itemId: string; issues: CareIssue[] } | null>(null);
	const [selectedCanvasElement, setSelectedCanvasElement] =
		useState<CanvasElementKey | null>(null);
	const [catalogMaterials, setCatalogMaterials] = useState<MaterialRecord[]>([]);
	const [productTypeSpecs, setProductTypeSpecs] = useState<
		Record<MaterialType, ProductTypeSpec>
	>(() =>
		Object.fromEntries(
			ALL_PRODUCT_TYPES.map((mt) => [mt, getProductTypeSpec(mt)]),
		) as Record<MaterialType, ProductTypeSpec>,
	);
	useEffect(() => {
		let cancelled = false;
		void fetchProductTypes()
			.then((payload) => {
				if (cancelled) return;
				setProductTypeSpecs((prev) => ({
					...prev,
					...Object.fromEntries(payload.productTypes.map((t) => [t.id, t])),
				}));
			})
			.catch(() => {
				/* 回退代码默认 */
			});
		void fetchCatalogMaterials()
			.then((payload) => {
				if (cancelled) return;
				setCatalogMaterials(payload.materials);
			})
			.catch(() => {
				/* 无后台材料图时回退织纹填充 */
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		saveCanvasUi(projectId, ui);
	}, [projectId, ui]);

	const patchUi = useCallback((partial: Partial<CanvasUiState>) => {
		setUi((prev) => ({ ...prev, ...partial }));
	}, []);

	const setItemPosition = useCallback(
		(itemId: string, pos: CanvasItemPosition) => {
			setUi((prev) => ({
				...prev,
				itemPositions: {
					...prev.itemPositions,
					[itemId]: pos,
				},
			}));
		},
		[],
	);

	const selectedItem = useMemo(
		() => bundle.items.find((i) => i.id === ui.selectedItemId) ?? bundle.items[0],
		[bundle.items, ui.selectedItemId],
	);

	useEffect(() => {
		setSelectedCanvasElement(null);
	}, [ui.selectedItemId]);

	const handleSelectCanvasElement = useCallback(
		(key: CanvasElementKey | null) => {
			setSelectedCanvasElement(key);
		},
		[],
	);

	const projectQuoteLabel = useMemo(() => {
		const payload = buildProjectQuotePayload(bundle.items, {
			projectConfirmed: bundle.project.status === "pending_confirm",
			productSpecs: productTypeSpecs,
		});
		return quoteSummaryForHeader(payload.quote);
	}, [bundle, productTypeSpecs]);

	const historyRef = useRef<
		Record<string, { past: ItemContent[]; future: ItemContent[] }>
	>({});
	const [historyTick, setHistoryTick] = useState(0);

	function itemHistory(itemId: string) {
		return (historyRef.current[itemId] ??= { past: [], future: [] });
	}

	function pushContentHistory(itemId: string, prevContent: ItemContent) {
		const h = itemHistory(itemId);
		const last = h.past[h.past.length - 1];
		if (last && JSON.stringify(last) === JSON.stringify(prevContent)) return;
		h.past.push(prevContent);
		if (h.past.length > 30) h.past.shift();
		h.future = [];
		setHistoryTick((t) => t + 1);
	}

	const canUndo = useMemo(() => {
		if (!selectedItem) return false;
		return (historyRef.current[selectedItem.id]?.past.length ?? 0) > 0;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [selectedItem?.id, historyTick]);

	const canRedo = useMemo(() => {
		if (!selectedItem) return false;
		return (historyRef.current[selectedItem.id]?.future.length ?? 0) > 0;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [selectedItem?.id, historyTick]);

	function undoItemContent() {
		if (!selectedItem) return;
		const h = historyRef.current[selectedItem.id];
		if (!h || h.past.length === 0) return;
		const prev = h.past.pop()!;
		h.future.push(selectedItem.content);
		setHistoryTick((t) => t + 1);
		edit({ itemId: selectedItem.id, field: "content", value: prev });
	}

	function redoItemContent() {
		if (!selectedItem) return;
		const h = historyRef.current[selectedItem.id];
		if (!h || h.future.length === 0) return;
		const next = h.future.pop()!;
		h.past.push(selectedItem.content);
		setHistoryTick((t) => t + 1);
		edit({ itemId: selectedItem.id, field: "content", value: next });
	}

	function updateItemContent(itemId: string, patch: Partial<ItemContent>, checkCare = false) {
		const item = bundleRef.current.items.find((i) => i.id === itemId);
		if (!item) return false;
		if (isCareLabelType(item.materialType)) {
			if (typeof patch.composition === "string" && Object.keys(patch).length === 1) {
				const { compositionOnly, recommendation } = planCareCompositionCommit(item.content, patch.composition);
				const issues = recommendation
					? newCareIssues(item.content, mergeItemContent(item.content, recommendation.patch))
					: [];
				setCareNotice(issues.length ? { itemId, issues } : null);
				patch = recommendation && !issues.length && (!recommendation.confirm || window.confirm(AUTO_CARE_OVERWRITE_CONFIRM_MESSAGE))
					? recommendation.patch
					: compositionOnly;
			} else if ("careTextZh" in patch || "careSymbols" in patch) {
				const careEditedFields = new Set(item.content.careEditedFields ?? []);
				if ("careTextZh" in patch) careEditedFields.add("careTextZh");
				if ("careSymbols" in patch) careEditedFields.add("careSymbols");
				patch = { ...patch, careRecommendationMode: "manual", careEditedFields: [...careEditedFields] };
				if (!checkCare) setCareNotice(null);
			}
		}
		const value = mergeItemContent(item.content, patch);
		if (checkCare) {
			const issues = newCareIssues(item.content, value);
			setCareNotice(issues.length ? { itemId, issues } : null);
			if (issues.length) return false;
		} else if (patch.presetIconSlotIds) setCareNotice(null);
		pushContentHistory(itemId, item.content);
		edit({ itemId, field: "content", value });
		return true;
	}

	function selectCarePreset(itemId: string, preset: GarmentFabricPreset) {
		const item = bundleRef.current.items.find((i) => i.id === itemId);
		if (!item || !isCareLabelType(item.materialType)) return;
		const { content } = item;
		const value = mergeItemContent(content, buildCareFabricSelection(content, preset));
		const issues = newCareIssues(content, value);
		setCareNotice(issues.length ? { itemId, issues } : null);
		if (issues.length) return;
		const replacesComposition = washLabelCompositionProvided(content) && content.composition.trim() !== preset.composition;
		if ((replacesComposition || hasManualCare(content)) && !window.confirm(FABRIC_PRESET_OVERWRITE_CONFIRM_MESSAGE)) return;
		edit({ itemId, field: "content", value });
	}

	function updateItemParams(itemId: string, patch: Partial<DesignItemParams>) {
		const item = bundleRef.current.items.find((i) => i.id === itemId);
		if (!item) return;
		const { quantity, leadTimeDaysMin, leadTimeDaysMax, paramConfirmations } = patch;
		edit({
			itemId, field: "params", value: {
				...item.params,
				...(quantity !== undefined ? { quantity } : {}),
				...(leadTimeDaysMin !== undefined ? { leadTimeDaysMin } : {}),
				...(leadTimeDaysMax !== undefined ? { leadTimeDaysMax } : {}),
				...(paramConfirmations !== undefined ? { paramConfirmations } : {}),
			},
		});
	}

	const seededIds = useRef(new Set<string>());
	useEffect(() => {
		if (!selectedItem || seededIds.current.has(selectedItem.id)) return;
		seededIds.current.add(selectedItem.id);
		if (queue.status(editKey(selectedItem.id, "content")) !== "saved") return;
		const { brandName, targetLanguages } = bundle.project.context;
		const content = seedCustomerCanvasDefaults(selectedItem.content, selectedItem.materialType, brandName, targetLanguages);
		if (JSON.stringify(content) !== JSON.stringify(selectedItem.content)) {
			edit({ itemId: selectedItem.id, field: "content", value: content });
		}
	}, [bundle.project.context, edit, editKey, queue, selectedItem]);

	const foldFixHint = useMemo(() => {
		const tax = selectedItem?.params.wovenTaxonomy;
		if (!tax) return null;
		const hint = foldFixPairHint(tax.wovenFoldMethod, tax.fixMethod);
		if (!hint) return null;
		return hint.replace(/仍可保存发布。?$/, "画布无法修改四轴。");
	}, [selectedItem?.params.wovenTaxonomy]);

	const zoomPercent = Math.round(ui.viewport.zoom * 100);
	const canvasFrame = useRef<HTMLDivElement>(null);
	const needsFit = useRef(true);
	const readFit = useCallback((
		items: DesignItemRecord[],
		positions: CanvasUiState["itemPositions"],
		opts?: { lockOrigin?: boolean },
	) => {
		const frame = canvasFrame.current;
		if (!frame) return null;
		return fitWorkbenchItems(items, positions, {
			width: frame.clientWidth - CANVAS_RULER_PX,
			height: frame.clientHeight - CANVAS_RULER_PX - CANVAS_TOOLBAR_PX,
		}, ui.showDimensions, opts);
	}, [ui.showDimensions]);

	useLayoutEffect(() => {
		if (!needsFit.current) return;
		const frame = canvasFrame.current;
		if (!frame) return;
		function measure() {
			const viewport = readFit(bundle.items, ui.itemPositions);
			if (!viewport || !needsFit.current) return;
			needsFit.current = false;
			patchUi({ viewport });
		}
		measure();
		if (!needsFit.current) return;
		const observer = new ResizeObserver(measure);
		observer.observe(frame);
		return () => observer.disconnect();
	}, [bundle.items, patchUi, readFit, ui.itemPositions]);

	function fitCanvas(
		items = bundle.items,
		positions = ui.itemPositions,
		opts?: { lockOrigin?: boolean },
	) {
		const viewport = readFit(items, positions, opts);
		if (viewport) patchUi({ viewport });
	}

	function selectItem(id: string) {
		patchUi({ selectedItemId: id });
	}

	const addPending = useRef(false);
	async function addCompanion() {
		if (!pickedStyle || addPending.current) return;
		const style = pickedStyle;
		addPending.current = true;
		setAdding(true);
		setAddError(null);
		try {
			let newItem: DesignItemRecord | undefined;
			try {
				const result = await addProjectItem(projectId, {
					materialType: style.materialType,
					styleId: style.id,
				});
				newItem = result.items.find((item) => item.id === result.addedItemId);
			} catch (error) {
				// A persisted add can succeed before its response is lost. Reconcile only the selected template.
				const latest = await fetchProjectBundle(projectId).catch(() => null);
				newItem = latest?.items.find((item) =>
					item.materialType === style.materialType && item.params.templateId === style.id);
				if (!newItem) throw error;
			}
			if (!newItem) throw new Error("add_failed");
			let added = newItem;
			if (added.source === "template") {
				const allConfirmed = {
					material: true,
					dimensions: true,
					process: true,
					sewPlacement: true,
				};
				const nextVersion = await patchDesignItemParams(
					projectId,
					added.id,
					{ paramConfirmations: allConfirmed },
					added.saveVersions?.params,
				).catch(() => undefined);
				if (nextVersion !== undefined && added.saveVersions) {
					added = {
						...added,
						params: { ...added.params, paramConfirmations: allConfirmed },
						saveVersions: {
							...added.saveVersions,
							params: nextVersion,
						},
					};
				}
			}
			needsFit.current = true;
			update((current) => mergeAddedProjectItem(current, added));
			setUi((current) => ({
				...current,
				selectedItemId: added.id,
				itemPositions: placeWorkbenchItems(bundleRef.current.items, current.itemPositions),
			}));
			setRightTab("elements");
			setPickerRole(null);
			setPickedStyle(null);
		} catch (err: unknown) {
			setAddError(explainProjectError(err instanceof Error ? err.message : "add_failed"));
		} finally {
			addPending.current = false;
			setAdding(false);
		}
	}

	const missingSuiteRoles = SUITE_ROLE_ORDER.filter(
		(role) =>
			!bundle.items.some(
				(i) => suiteRoleFor(i.materialType) === role,
			),
	);

	async function removeItem(itemId: string) {
		if (bundleRef.current.items.length <= 1 || removingId) return;
		setRemovingId(itemId);
		setRemoveError(null);
		try {
			const nextBundle = await deleteProjectItem(projectId, itemId);
			discardItem(itemId);
			needsFit.current = true;
			update(() => nextBundle);
			setUi((current) => {
				const nextPositions = { ...(current.itemPositions ?? {}) };
				delete nextPositions[itemId];
				const nextSelected =
					current.selectedItemId === itemId
						? (nextBundle.items[0]?.id ?? null)
						: current.selectedItemId;
				return {
					...current,
					selectedItemId: nextSelected,
					itemPositions: nextPositions,
				};
			});
			setConfirmRemoveId(null);
		} catch (err: unknown) {
			setRemoveError(
				explainProjectError(err instanceof Error ? err.message : "remove_failed"),
			);
		} finally {
			setRemovingId(null);
		}
	}

	const saveState = queue.status();
	const projectIsSaved = () => queue.status() === "saved" && !addPending.current;

	return (
		<div className="flex min-h-[calc(100vh-2rem)] flex-col">
			<header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-paper px-3 py-2">
				<Link
					to="/"
					className="rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[length:var(--text-meta)] text-brown no-underline transition-colors hover:bg-linen hover:text-ink"
				>
					← 返回首页
				</Link>
				<span className="h-4 w-px bg-line" aria-hidden />
				<h1 className="font-display text-lg text-ink">{bundle.project.name}</h1>
				<p className="text-[length:var(--text-mark)] text-ochre tabular-nums">
					{projectQuoteLabel}
				</p>
				<div className="ml-auto flex flex-wrap items-center gap-1.5">
					<button
						type="button"
						aria-pressed={panMode}
						title="启用后拖动画布平移（也可按住空格拖动）"
						onClick={() => setPanMode(!panMode)}
						className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-1 text-[length:var(--text-mark)] transition-colors ${
							panMode
								? "border-ink bg-ink text-paper"
								: "border-line text-brown hover:border-brown hover:text-ink"
						}`}
					>
						手形平移
					</button>
					<span className="mx-0.5 h-4 w-px bg-line" aria-hidden />
					<button
						type="button"
						title="缩小画布"
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brown hover:text-ink"
						onClick={() =>
							patchUi({
								viewport: {
									zoom: Math.max(
										Math.min(0.1, ui.viewport.zoom),
										ui.viewport.zoom / 1.16,
									),
									panX: 0,
									panY: 0,
								},
							})
						}
					>
						−
					</button>
					<span className="min-w-[3.25rem] text-center text-[length:var(--text-mark)] tabular-nums text-ink">
						{zoomPercent}%
					</span>
					<button
						type="button"
						title="放大画布"
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brown hover:text-ink"
						onClick={() =>
							patchUi({
								viewport: {
									zoom: Math.min(
										CANVAS_MAX_ZOOM,
										ui.viewport.zoom * 1.16,
									),
									panX: 0,
									panY: 0,
								},
							})
						}
					>
						＋
					</button>
					<span className="mx-0.5 h-4 w-px bg-line" aria-hidden />
					<button
						type="button"
						title="缩放并显示全部物料"
						onClick={() => fitCanvas()}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brown hover:text-ink"
					>
						适应全部
					</button>
					<button
						type="button"
						title="居中定位当前选中的物料"
						disabled={!selectedItem}
						onClick={() => selectedItem && fitCanvas([selectedItem], ui.itemPositions, { lockOrigin: false })}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brown hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
					>
						定位当前
					</button>
					<button
						type="button"
						title="按顺序自动排列多件物料"
						disabled={bundle.items.length < 2}
						onClick={() => {
							const positions = placeWorkbenchItems(bundle.items);
							patchUi({ itemPositions: positions });
							fitCanvas(bundle.items, positions);
						}}
						className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown hover:border-brown hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
					>
						重排
					</button>
					<span className="mx-0.5 h-4 w-px bg-line" aria-hidden />
					<button
						type="button"
						aria-pressed={ui.showGrid}
						title="切换毫米背景网格"
						onClick={() => patchUi({ showGrid: !ui.showGrid })}
						className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-1 text-[length:var(--text-mark)] transition-colors ${
							ui.showGrid
								? "border-brick/60 bg-brick/10 text-brick"
								: "border-line text-brown hover:border-brown hover:text-ink"
						}`}
					>
						网格 {ui.showGrid ? "开" : "关"}
					</button>
					<button
						type="button"
						aria-pressed={ui.showDimensions}
						onClick={() =>
							patchUi({ showDimensions: !ui.showDimensions })
						}
						className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-1 text-[length:var(--text-mark)] transition-colors ${
							ui.showDimensions
								? "border-brick/60 bg-brick/10 text-brick"
								: "border-line text-brown hover:border-brown hover:text-ink"
						}`}
						title="在物料旁显示宽×高(mm)"
					>
						尺寸 {ui.showDimensions ? "开" : "关"}
					</button>
					{saveState === "failed" ? (
						<button type="button" onClick={retry} className="cursor-pointer rounded border border-brick px-2 py-1 text-[length:var(--text-mark)] text-brick hover:bg-brick/5">
							{hasConflict ? "已保存稿有更新 · 用当前草稿重试" : "保存失败 · 重试"}
						</button>
					) : saveState !== "saved" ? (
						<span
							className="rounded-[var(--radius-sm)] border border-line bg-linen px-2 py-1 text-[length:var(--text-mark)] text-brown"
							aria-live="polite"
						>
							{saveState === "pending" ? "待保存" : "保存中…"}
						</span>
					) : (
						<span
							data-canvas-save-status="saved"
							className="rounded-[var(--radius-sm)] border border-line/70 bg-linen/50 px-2 py-1 text-[length:var(--text-mark)] text-moss"
							aria-live="polite"
						>
							已自动保存
						</span>
					)}
				</div>
			</header>

			<div className="relative flex min-h-0 flex-1">
				<SideRail
					side="left"
					open={ui.leftPanelOpen}
					onToggle={() =>
						patchUi({ leftPanelOpen: !ui.leftPanelOpen })
					}
					label="物料"
				>
					<div className="flex max-h-[calc(100vh-18rem)] flex-col overflow-y-auto pr-1">
					<ItemList
						items={bundle.items}
						selectedId={ui.selectedItemId}
						productTypeSpecs={productTypeSpecs}
						onSelect={selectItem}
						canRemove={bundle.items.length > 1}
						confirmRemoveId={confirmRemoveId}
						removingId={removingId}
						onRequestRemove={(id) => {
							setRemoveError(null);
							setConfirmRemoveId(id);
						}}
						onConfirmRemove={(id) => void removeItem(id)}
						onCancelRemove={() => setConfirmRemoveId(null)}
					/>
					{removeError ? (
						<p role="alert" className="mt-2 text-[length:var(--text-mark)] text-brick">
							{removeError}
						</p>
					) : null}
					<div className="mt-4 border-t border-line pt-3">
						<p className="text-[length:var(--text-mark)] text-brown">
							添加配套
						</p>
						<div className="mt-2 flex flex-col gap-1">
							{missingSuiteRoles.map((role) => (
								<button
									key={role}
									type="button"
									disabled={adding}
									onClick={() => {
										setPickerRole(role);
										setPickedStyle(null);
										setAddError(null);
									}}
									className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-left text-[length:var(--text-mark)] hover:border-brown disabled:opacity-50"
								>
									＋ {SUITE_ROLE_LABELS[role]}
								</button>
							))}
							{missingSuiteRoles.length === 0 ? (
								<p className="text-[length:var(--text-mark)] text-brown/70">
									三件套已齐
								</p>
							) : null}
						</div>
						{pickerRole && (
							<section aria-label="选择配套模板" className="mt-3 space-y-2 border-t border-line pt-3">
								<TemplatePicker role={pickerRole} sourceStyleId={bundle.project.context.sourceStyleId || undefined}
									onSelect={setPickedStyle} selectedStyleId={pickedStyle?.id} />
								{addError && <p role="alert" className="text-[length:var(--text-mark)] text-brick">{addError}</p>}
								<div className="flex gap-2">
									<button type="button" disabled={!pickedStyle || adding} onClick={() => void addCompanion()}
										className="rounded bg-brick px-2 py-1 text-[length:var(--text-mark)] text-paper disabled:opacity-40">
										{adding ? "添加中…" : "添加此标"}
									</button>
									<button type="button" disabled={adding} onClick={() => setPickerRole(null)}
										className="rounded border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown">
										取消
									</button>
								</div>
							</section>
						)}
					</div>
					</div>
				</SideRail>

				<div className="flex min-w-0 flex-1 flex-col">
					{selectedItem ? (
						<LiteEditorBar
							item={selectedItem}
							previewMode={ui.previewMode}
							onPreviewModeChange={(mode) =>
								patchUi({ previewMode: mode })
							}
							showSewGuides={ui.showSewGuides}
							onShowSewGuidesChange={(showSewGuides) =>
								patchUi({ showSewGuides })
							}
							materialColors={
								catalogMaterials.find(
									(m) =>
										(selectedItem.params.materialId &&
											m.id === selectedItem.params.materialId) ||
										(selectedItem.params.material &&
											m.name.trim() === selectedItem.params.material.trim()),
								)?.colors
							}
							onBaseColorChange={(baseColor) => {
								const contrastFix = buildContrastAutoFixPatch(selectedItem, baseColor);
								updateItemContent(selectedItem.id, {
									...contrastFix,
									canvasVisual: {
										...(selectedItem.content.canvasVisual ?? {}),
										...(contrastFix.canvasVisual ?? {}),
										baseColor,
									},
								});
							}}
							onBorderFrameChange={(borderFrame) =>
								updateItemContent(selectedItem.id, {
									canvasVisual: {
										...(selectedItem.content.canvasVisual ?? {}),
										borderFrame,
									},
								})
							}
							onBorderFrameColorChange={(borderFrameColor) =>
								updateItemContent(selectedItem.id, {
									canvasVisual: {
										...(selectedItem.content.canvasVisual ?? {}),
										borderFrameColor,
									},
								})
							}
						/>
					) : null}
					{selectedItem?.params.wovenSpecSummary ? (
						<div className="border-b border-line bg-linen/60 px-3 py-1.5 text-[length:var(--text-meta)] text-ink">
							<p>{selectedItem.params.wovenSpecSummary}</p>
							{foldFixHint ? (
								<p className="mt-0.5 text-brown/90">{foldFixHint}</p>
							) : null}
						</div>
					) : null}
					{selectedItem
						? (() => {
								const conflicts = detectCanvasConflicts(selectedItem);
								if (conflicts.length === 0) return null;
								const hasContrastConflict = conflicts.some(
									(c) => c.code === "low_contrast",
								);
								return (
									<div
										data-canvas-conflicts-banner
										role="status"
										className="flex flex-wrap items-center justify-between gap-2 border-b border-brick/30 bg-brick/5 px-3 py-1.5 text-[length:var(--text-mark)] text-brick"
									>
										<ul className="space-y-0.5">
											{conflicts.map((c) => (
												<li key={c.code}>⚠ {c.message}</li>
											))}
										</ul>
										{hasContrastConflict ? (
											<button
												type="button"
												onClick={() => {
													const fix = buildContrastAutoFixPatch(
														selectedItem,
														resolveItemBaseColor(selectedItem),
													);
													if (Object.keys(fix).length > 0) {
														updateItemContent(selectedItem.id, fix);
													}
												}}
												className="shrink-0 cursor-pointer rounded-[var(--radius-sm)] border border-brick bg-paper px-2.5 py-1 text-[length:var(--text-mark)] font-medium text-brick hover:bg-brick hover:text-paper"
											>
												一键调整对比色
											</button>
										) : null}
									</div>
								);
							})()
						: null}
					<div ref={canvasFrame} className="relative flex min-h-[420px] flex-1">
					<MmCanvasViewport
						items={bundle.items}
						viewMode={bundle.items.length > 1 ? "suite" : "item"}
						selectedItemId={ui.selectedItemId}
						showGrid={ui.showGrid}
						showDimensions={ui.showDimensions}
						showSewGuides={ui.showSewGuides}
						zoom={ui.viewport.zoom}
						panX={ui.viewport.panX}
						panY={ui.viewport.panY}
						editableGuides={false}
						liteMode
						panMode={panMode}
						previewMode={ui.previewMode}
						itemPositions={ui.itemPositions ?? {}}
						resolveProductTypeSpec={(mt) => productTypeSpecs[mt]}
						materials={catalogMaterials}
						canUndo={canUndo}
						canRedo={canRedo}
						onUndo={undoItemContent}
						onRedo={redoItemContent}
						onViewportChange={(next) => setUi((current) => ({
							...current, viewport: { ...current.viewport, ...next },
						}))}
						onSelectItem={selectItem}
						onItemPositionChange={setItemPosition}
						onItemParamsChange={updateItemParams}
						onItemContentChange={updateItemContent}
						selectedCanvasElement={selectedCanvasElement}
						onSelectCanvasElement={handleSelectCanvasElement}
					/>
					</div>
					{selectedItem ? (
						<DefinitionStatusBar
							item={selectedItem}
							productSpec={
								productTypeSpecs[selectedItem.materialType]
							}
						/>
					) : null}
					<div className="border-t border-line bg-paper px-3 py-1.5">
						<GuideLegend compact />
					</div>
					<p className="border-t border-line bg-linen/50 px-3 py-1.5 text-[length:var(--text-mark)] text-brown">
						拖标名把手只调整工作区摆放；虚线框内可编辑内容。空格加拖动、中键或手形模式平移；成品尺寸、折位与缝位由模板锁定。
					</p>
				</div>

				<SideRail
					side="right"
					open={ui.rightPanelOpen}
					onToggle={() =>
						patchUi({ rightPanelOpen: !ui.rightPanelOpen })
					}
					label="属性"
				>
					{selectedItem ? (
						<>
							<div className="mb-2 flex rounded-[var(--radius-sm)] border border-line p-0.5">
								{(["elements", "specs"] as const).map((tab) => (
									<button
										key={tab}
										type="button"
										onClick={() => setRightTab(tab)}
										className={`flex-1 rounded-[var(--radius-sm)] px-2 py-0.5 text-[length:var(--text-mark)] ${
											rightTab === tab
												? "bg-ink text-paper"
												: "text-brown"
										}`}
									>
										{tab === "elements" ? "元素" : "规格"}
									</button>
								))}
							</div>
							{rightTab === "elements" ? (
								<div className="flex max-h-[calc(100vh-18rem)] flex-col gap-3 overflow-y-auto pr-1">
									<CanvasElementLayersPanel
										item={selectedItem}
										productSpec={
											productTypeSpecs[selectedItem.materialType]
										}
										selectedKey={selectedCanvasElement}
										onSelectKey={handleSelectCanvasElement}
										onContentChange={(patch) =>
											updateItemContent(selectedItem.id, patch)
										}
										onCareChange={(patch) => updateItemContent(selectedItem.id, patch, true)}
										onUploadImage={(paramKey, file) => upload(selectedItem.id, paramKey, file)}
										careControls={isCareLabelType(selectedItem.materialType) ? (
											<ItemContentDrawer
												key={selectedItem.id}
												content={selectedItem.content}
												rejectedCareIssues={careNotice?.itemId === selectedItem.id ? careNotice.issues : undefined}
												onCommit={(composition) => updateItemContent(selectedItem.id, { composition })}
												onSelectPreset={(preset) => selectCarePreset(selectedItem.id, preset)}
											/>
										) : null}
									/>
									{!isCareLabelType(selectedItem.materialType) && (
										<div className="space-y-2 text-[length:var(--text-mark)]">
											<p className="font-medium text-ink">文案补充</p>
											<p className="text-brown/80">品牌与短文案请在画布标签内直接改。</p>
										</div>
									)}
								</div>
							) : (
								<CustomerSpecsDrawer
									item={selectedItem}
									saving={queue.status(editKey(selectedItem.id, "params")) === "saving"}
									onChange={(patch) =>
										updateItemParams(selectedItem.id, patch)
									}
								/>
							)}
						</>
					) : (
						<p className="text-[length:var(--text-mark)] text-brown">
							选择物料以编辑元素与规格
						</p>
					)}
				</SideRail>
			</div>

			<ProjectQuotePanel
				projectId={projectId}
				bundle={bundle}
				productSpecs={productTypeSpecs}
				waitingForDesignSave={saveState !== "saved" || adding}
				canSubmitNow={projectIsSaved}
				onConfirmAllParams={() => {
					const allConfirmed = {
						material: true,
						dimensions: true,
						process: true,
						sewPlacement: true,
					};
					for (const item of bundleRef.current.items) {
						updateItemParams(item.id, { paramConfirmations: allConfirmed });
					}
				}}
				onSubmitted={(partial) =>
					update((prev) => ({ ...prev, project: partial.project }))
				}
			/>

			<div className="px-3 pb-2">
				<WorkOrderPreview
					bundle={bundle}
					productSpecs={productTypeSpecs}
					canDownloadArtwork={(itemId) =>
						queue.status(editKey(itemId, "params")) === "saved" &&
						queue.status(editKey(itemId, "content")) === "saved"
					}
				/>
			</div>
		</div>
	);
}

function SideRail({
	side,
	open,
	onToggle,
	label,
	children,
}: {
	side: "left" | "right";
	open: boolean;
	onToggle: () => void;
	label: string;
	children: ReactNode;
}) {
	if (!open) {
		return (
			<div
				className={`flex w-12 shrink-0 flex-col items-center border-line bg-paper py-3 ${side === "left" ? "border-r" : "border-l"}`}
			>
				<button
					type="button"
					onClick={onToggle}
					className="text-[length:var(--text-meta)] text-brown"
					aria-expanded={false}
				>
					☰
				</button>
				<span
					className="mt-4 text-[10px] text-brown/70"
					style={{
						writingMode: "vertical-rl",
					}}
				>
					{label}
				</span>
			</div>
		);
	}

	return (
		<aside
			className={`flex w-64 shrink-0 flex-col border-line bg-paper p-3 max-md:absolute max-md:top-0 max-md:z-30 max-md:max-h-full max-md:overflow-y-auto max-md:shadow-md ${side === "left" ? "border-r max-md:left-0" : "border-l max-md:right-0"}`}
		>
			<button
				type="button"
				onClick={onToggle}
				className="mb-2 self-start text-[length:var(--text-mark)] text-brown"
				aria-expanded
			>
				收起{label}
			</button>
			{children}
		</aside>
	);
}

function DefinitionStatusBar({
	item,
	productSpec,
}: {
	item: DesignItemRecord;
	productSpec: ProductTypeSpec;
}) {
	const region = deriveEditableRegionMm(item.materialType, item.params);
	if (!hasPrintableEditableRegion(region, item.params.finishedWidthMm, item.params.finishedHeightMm)) {
		return (
			<p role="status" className="border-t border-line bg-brick/5 px-3 py-1.5 text-[length:var(--text-mark)] text-brick">
				当前模板不能确认这件物料的正面可印区。请核对成品规格与折位；暂不能下载这件工厂稿，其他物料不受影响。
			</p>
		);
	}
	const gaps = listItemDefinitionGaps(item.params, item.content, productSpec);
	const customerGaps = gaps.filter((g) => g.side === "customer");
	if (customerGaps.length === 0) {
		return (
			<p className="border-t border-line bg-moss/10 px-3 py-1.5 text-[length:var(--text-mark)] text-moss">
				本物料客户必填已齐，可提交人工确认（仍受数量与生产参数门禁）
			</p>
		);
	}
	return (
		<p className="border-t border-line bg-brick/5 px-3 py-1.5 text-[length:var(--text-mark)] text-brick">
			{definitionSummaryLabel(gaps)}
		</p>
	);
}

function ItemList({
	items,
	selectedId,
	onSelect,
	productTypeSpecs,
	canRemove,
	confirmRemoveId,
	removingId,
	onRequestRemove,
	onConfirmRemove,
	onCancelRemove,
}: {
	items: DesignItemRecord[];
	selectedId: string | null;
	onSelect: (id: string) => void;
	productTypeSpecs: Record<MaterialType, ProductTypeSpec>;
	canRemove: boolean;
	confirmRemoveId: string | null;
	removingId: string | null;
	onRequestRemove: (id: string) => void;
	onConfirmRemove: (id: string) => void;
	onCancelRemove: () => void;
}) {
	return (
		<ul className="space-y-1">
			{items.map((item) => {
				const customerPending = listItemDefinitionGaps(
					item.params,
					item.content,
					productTypeSpecs[item.materialType],
				).some((g) => g.side === "customer");
				const confirming = confirmRemoveId === item.id;
				const busy = removingId === item.id;
				return (
					<li key={item.id} className="space-y-1">
						<div className="flex items-stretch gap-1">
							<button
								type="button"
								aria-pressed={item.id === selectedId}
								onClick={() => onSelect(item.id)}
								className={`min-w-0 flex-1 rounded-[var(--radius-sm)] border px-2 py-1.5 text-left text-[length:var(--text-mark)] ${
									item.id === selectedId
										? "border-brick bg-linen"
										: "border-line hover:border-brown"
								}`}
							>
								<span className="text-brown">
									{LABEL_KIND_LABELS[suiteRoleFor(item.materialType)]}
								</span>{" "}
								· {item.params.templateName || item.name}
								{customerPending ? (
									<span className="ml-1 text-brick">· 待补</span>
								) : null}
							</button>
							{canRemove && !confirming ? (
								<button
									type="button"
									data-remove-item={item.id}
									disabled={removingId !== null}
									onClick={() => onRequestRemove(item.id)}
									className="shrink-0 cursor-pointer rounded-[var(--radius-sm)] border border-line px-1.5 text-[11px] text-brown hover:border-brick hover:text-brick disabled:opacity-40"
									title="从本项目移除此物料"
								>
									移除
								</button>
							) : null}
						</div>
						{canRemove && confirming ? (
							<div className="flex items-center justify-end gap-1.5 rounded-[var(--radius-sm)] border border-brick/30 bg-brick/5 px-2 py-1 text-[11px]">
								<span className="mr-auto text-brick">确认移除？</span>
								<button
									type="button"
									data-confirm-remove-item={item.id}
									disabled={busy}
									onClick={() => onConfirmRemove(item.id)}
									className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-2 py-0.5 text-paper disabled:opacity-50"
								>
									{busy ? "移除中…" : "确认移除"}
								</button>
								<button
									type="button"
									disabled={busy}
									onClick={onCancelRemove}
									className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-0.5 text-brown hover:border-brown disabled:opacity-50"
								>
									取消
								</button>
							</div>
						) : null}
					</li>
				);
			})}
		</ul>
	);
}
