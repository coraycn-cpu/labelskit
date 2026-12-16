import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import type { MaterialType } from "../../../shared/catalog";
import type { ProductTypeSpec } from "../../../shared/product-types";
import {
	ALL_PRODUCT_TYPES,
	getProductTypeSpec,
} from "../../../shared/product-types";
import { fetchProductTypes } from "../../lib/product-types-api";
import type {
	DesignItemParams,
	DesignItemRecord,
	ProjectBundleResponse,
} from "../../../shared/design";
import {
	CANVAS_PX_PER_MM,
	CANVAS_RULER_PX,
	type CanvasItemPosition,
	type CanvasUiState,
	type CanvasViewMode,
} from "../../../shared/canvas-ui";
import {
	applyItemParamPatch,
	resolveSewOptionValue,
	sewPlacementFromGuide,
} from "../../../shared/item-params";
import { mergeProjectBundleAfterSave } from "../../../shared/merge-project-bundle";
import {
	buildProjectQuotePayload,
	quoteSummaryForHeader,
} from "../../../shared/quote";
import { defaultSchemaFor } from "../../../shared/parameter-schemas";
import {
	ensureItemPositions,
	loadCanvasUi,
	saveCanvasUi,
	suiteLayoutOffsetMm,
} from "../../lib/canvas-ui-storage";
import type {
	AiAssistAction,
	AiAssistResponse,
	AiUndoSnapshot,
} from "../../../shared/ai-assist";
import type { ItemContent } from "../../../shared/item-content";
import { definitionSummaryLabel, listItemDefinitionGaps } from "../../../shared/item-definition";
import { mergeItemContent } from "../../../shared/item-content";
import { requestAiAssist } from "../../lib/ai-api";
import {
	addProjectItem,
	fetchProjectBundle,
	patchDesignItemContent,
	patchDesignItemParams,
} from "../../lib/projects-api";
import {
	SUITE_ROLE_LABELS,
	SUITE_ROLE_ORDER,
	preferredMaterialTypeForRole,
	suiteRoleFor,
	type SuiteRole,
} from "../../../shared/suite-roles";
import { ProjectQuotePanel } from "./ProjectQuotePanel";
import { WorkOrderPreview } from "./WorkOrderPreview";
import { AiAssistPanel } from "./AiAssistPanel";
import { ItemContentDrawer } from "./ItemContentDrawer";
import { ItemParamDrawer } from "./ItemParamDrawer";
import { PhysicalCasePhoto } from "../PhysicalCasePhoto";
import { LiteEditorBar } from "./LiteEditorBar";
import { MmCanvasViewport } from "./MmCanvasViewport";

type RightPanelTab = "params" | "content";

const MATERIAL_LABELS: Record<MaterialType, string> = {
	double_end_main_label: "两端缝主唛",
	single_end_main_label: "单端缝主唛",
	single_end_size_label: "单端缝码标",
	single_end_care_label: "单端缝洗水标",
};

interface CanvasWorkbenchProps {
	projectId: string;
	initialBundle: ProjectBundleResponse;
	onBundleChange: (bundle: ProjectBundleResponse) => void;
}

export function CanvasWorkbench({
	projectId,
	initialBundle,
	onBundleChange,
}: CanvasWorkbenchProps) {
	const [bundle, setBundle] = useState(initialBundle);
	const [ui, setUi] = useState<CanvasUiState>(() =>
		loadCanvasUi(projectId),
	);
	const [adding, setAdding] = useState(false);
	const [addError, setAddError] = useState<string | null>(null);
	const [savingItemId, setSavingItemId] = useState<string | null>(null);
	const [savingContentItemId, setSavingContentItemId] = useState<
		string | null
	>(null);
	const [rightTab, setRightTab] = useState<RightPanelTab>("content");
	const [saveNotice, setSaveNotice] = useState<string | null>(null);
	const [aiLoading, setAiLoading] = useState(false);
	const [aiPending, setAiPending] = useState<AiAssistResponse | null>(null);
	const [undoStack, setUndoStack] = useState<AiUndoSnapshot[]>([]);
	const [productTypeSpecs, setProductTypeSpecs] = useState<
		Record<MaterialType, ProductTypeSpec>
	>(() =>
		Object.fromEntries(
			ALL_PRODUCT_TYPES.map((mt) => [mt, getProductTypeSpec(mt)]),
		) as Record<MaterialType, ProductTypeSpec>,
	);
	const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const contentSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);
	const pendingSaveItemIdRef = useRef<string | null>(null);
	const pendingContentItemIdRef = useRef<string | null>(null);
	const bundleRef = useRef(bundle);
	bundleRef.current = bundle;

	useEffect(() => {
		setBundle(initialBundle);
	}, [initialBundle]);

	useEffect(() => {
		let cancelled = false;
		void fetchProductTypes()
			.then((payload) => {
				if (cancelled) return;
				const next = { ...productTypeSpecs };
				for (const t of payload.productTypes) {
					next[t.id] = t;
				}
				setProductTypeSpecs(next);
			})
			.catch(() => {
				/* 回退代码默认 */
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const uiProjectRef = useRef(projectId);
	useEffect(() => {
		const stored = loadCanvasUi(projectId);
		const firstId = bundle.items[0]?.id ?? null;
		const itemIds = bundle.items.map((i) => i.id);
		const projectChanged = uiProjectRef.current !== projectId;
		uiProjectRef.current = projectId;
		setUi((prev) => {
			if (projectChanged) {
				return {
					...stored,
					selectedItemId:
						stored.selectedItemId &&
						bundle.items.some((i) => i.id === stored.selectedItemId)
							? stored.selectedItemId
							: firstId,
					itemPositions: ensureItemPositions(
						itemIds,
						stored.itemPositions ?? {},
					),
				};
			}
			return {
				...prev,
				selectedItemId:
					prev.selectedItemId &&
					bundle.items.some((i) => i.id === prev.selectedItemId)
						? prev.selectedItemId
						: firstId,
				itemPositions: ensureItemPositions(
					itemIds,
					prev.itemPositions ?? {},
				),
			};
		});
	}, [projectId, bundle.items]);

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

	const projectQuoteLabel = useMemo(() => {
		const payload = buildProjectQuotePayload(bundle.items, {
			projectConfirmed: bundle.project.status === "pending_confirm",
			productSpecs: productTypeSpecs,
		});
		return quoteSummaryForHeader(payload.quote);
	}, [bundle, productTypeSpecs]);

	const flashSaved = useCallback(() => {
		setSaveNotice("已保存");
		window.setTimeout(() => setSaveNotice(null), 1600);
	}, []);

	const flushItemSave = useCallback(async () => {
		const itemId = pendingSaveItemIdRef.current;
		pendingSaveItemIdRef.current = null;
		if (!itemId) return;
		const item = bundleRef.current.items.find((i) => i.id === itemId);
		if (!item) return;
		setSavingItemId(itemId);
		setSaveNotice("保存中…");
		const paramsSnapshot = item.params;
		try {
			const updated = await patchDesignItemParams(
				projectId,
				itemId,
				paramsSnapshot,
			);
			const merged = mergeProjectBundleAfterSave(
				bundleRef.current,
				updated,
				itemId,
				{ params: paramsSnapshot },
			);
			setBundle(merged);
			onBundleChange(merged);
			flashSaved();
		} catch {
			setSaveNotice("保存失败，请重试");
			/* keep optimistic local state */
		} finally {
			setSavingItemId(null);
		}
	}, [projectId, onBundleChange, flashSaved]);

	const scheduleItemSave = useCallback(
		(itemId: string) => {
			pendingSaveItemIdRef.current = itemId;
			if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
			saveTimerRef.current = setTimeout(() => {
				void flushItemSave();
			}, 450);
		},
		[flushItemSave],
	);

	const flushContentSave = useCallback(async () => {
		const itemId = pendingContentItemIdRef.current;
		pendingContentItemIdRef.current = null;
		if (!itemId) return;
		const item = bundleRef.current.items.find((i) => i.id === itemId);
		if (!item) return;
		setSavingContentItemId(itemId);
		setSaveNotice("保存中…");
		const contentSnapshot = item.content;
		try {
			const updated = await patchDesignItemContent(
				projectId,
				itemId,
				contentSnapshot,
			);
			const merged = mergeProjectBundleAfterSave(
				bundleRef.current,
				updated,
				itemId,
				{ content: contentSnapshot },
			);
			setBundle(merged);
			onBundleChange(merged);
			flashSaved();
		} catch {
			setSaveNotice("保存失败，请重试");
		} finally {
			setSavingContentItemId(null);
		}
	}, [projectId, onBundleChange, flashSaved]);

	const scheduleContentSave = useCallback(
		(itemId: string) => {
			pendingContentItemIdRef.current = itemId;
			if (contentSaveTimerRef.current) {
				clearTimeout(contentSaveTimerRef.current);
			}
			contentSaveTimerRef.current = setTimeout(() => {
				void flushContentSave();
			}, 450);
		},
		[flushContentSave],
	);

	useEffect(
		() => () => {
			if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
			if (contentSaveTimerRef.current) {
				clearTimeout(contentSaveTimerRef.current);
			}
		},
		[],
	);

	const reloadBundle = useCallback(() => {
		void fetchProjectBundle(projectId).then((next) => {
			setBundle(next);
			onBundleChange(next);
		});
	}, [projectId, onBundleChange]);

	const updateItemContent = useCallback(
		(itemId: string, patch: Partial<ItemContent>) => {
			setBundle((prev) => ({
				...prev,
				items: prev.items.map((item) => {
					if (item.id !== itemId) return item;
					return {
						...item,
						content: mergeItemContent(item.content, patch),
					};
				}),
			}));
			scheduleContentSave(itemId);
		},
		[scheduleContentSave],
	);

	const updateItemParams = useCallback(
		(itemId: string, patch: Partial<DesignItemParams>) => {
			let mergedPatch = { ...patch };
			if (
				patch.sewGuideOffsetMm !== undefined &&
				patch.sewPlacement === undefined
			) {
				const item = bundle.items.find((i) => i.id === itemId);
				if (item) {
					const sewOptions =
						defaultSchemaFor(item.materialType).fields.find(
							(f) => f.key === "sewPlacement",
						)?.options ?? [];
					const baseSew = resolveSewOptionValue(
						item.params.sewPlacement,
						sewOptions,
					);
					mergedPatch = {
						...patch,
						sewPlacement: sewPlacementFromGuide(
							baseSew,
							patch.sewGuideOffsetMm,
						),
					};
				}
			}

			setBundle((prev) => ({
				...prev,
				items: prev.items.map((item) => {
					if (item.id !== itemId) return item;
					return {
						...item,
						params: applyItemParamPatch(item.params, mergedPatch),
					};
				}),
			}));
			scheduleItemSave(itemId);
		},
		[bundle.items, scheduleItemSave],
	);

	const runAiAssist = useCallback(
		async (action: AiAssistAction) => {
			if (!selectedItem) return;
			setAiLoading(true);
			setAiPending(null);
			try {
				const response = await requestAiAssist({
					action,
					projectId,
					itemId: selectedItem.id,
					content: selectedItem.content,
					params: selectedItem.params,
					projectBrandName: bundle.project.context.brandName,
				});
				setAiPending(response);
			} catch {
				setAiPending(null);
			} finally {
				setAiLoading(false);
			}
		},
		[selectedItem, projectId, bundle.project.context.brandName],
	);

	const confirmAiPending = useCallback(() => {
		if (!selectedItem || !aiPending) return;
		const snapshot: AiUndoSnapshot = {
			itemId: selectedItem.id,
			content: { ...selectedItem.content },
			params: aiPending.sewingProposal
				? {
						sewPlacement: selectedItem.params.sewPlacement,
						sewGuideOffsetMm: selectedItem.params.sewGuideOffsetMm,
					}
				: undefined,
		};
		setUndoStack((prev) => [...prev, snapshot]);

		if (aiPending.contentProposal) {
			updateItemContent(
				selectedItem.id,
				aiPending.contentProposal.contentPatch,
			);
		}
		if (aiPending.sewingProposal) {
			updateItemParams(selectedItem.id, {
				sewPlacement: aiPending.sewingProposal.sewPlacement,
				sewGuideOffsetMm: aiPending.sewingProposal.sewGuideOffsetMm,
			});
		}
		setAiPending(null);
	}, [selectedItem, aiPending, updateItemContent, updateItemParams]);

	const undoAiConfirm = useCallback(() => {
		setUndoStack((prev) => {
			const last = prev[prev.length - 1];
			if (!last) return prev;
			setBundle((b) => ({
				...b,
				items: b.items.map((item) => {
					if (item.id !== last.itemId) return item;
					let next = {
						...item,
						content: last.content,
					};
					if (last.params) {
						next = {
							...next,
							params: applyItemParamPatch(item.params, last.params),
						};
					}
					return next;
				}),
			}));
			void patchDesignItemContent(projectId, last.itemId, last.content);
			if (last.params) {
				void patchDesignItemParams(projectId, last.itemId, last.params);
			}
			return prev.slice(0, -1);
		});
	}, [projectId]);

	const setViewMode = (viewMode: CanvasViewMode) => {
		patchUi({ viewMode });
	};

	const zoomPercent = Math.round(ui.viewport.zoom * 100);

	const fitCanvas = useCallback(() => {
		if (!bundle.items.length) return;
		const narrow =
			typeof window !== "undefined" && window.innerWidth < 768;
		const leftRail =
			narrow || !ui.leftPanelOpen ? 44 : 220;
		const rightRail =
			narrow || !ui.rightPanelOpen ? 44 : 280;
		const headerH = 56;
		const footerH = 200;
		const toolbarH = 118;
		const pad = 0.82;
		const winW =
			typeof window !== "undefined" ? window.innerWidth : 1024;
		const winH =
			typeof window !== "undefined" ? window.innerHeight : 768;
		const availW = Math.max(
			160,
			winW - leftRail - rightRail - CANVAS_RULER_PX - 12,
		);
		const availH = Math.max(
			180,
			winH - headerH - footerH - CANVAS_RULER_PX - 12,
		);

		const suiteOverview =
			ui.viewMode === "suite" && bundle.items.length > 1;
		let originXMm: number;
		let originYMm: number;
		let bboxWMm: number;
		let bboxHMm: number;
		let extraToolbar = toolbarH;

		if (suiteOverview) {
			let minX = Infinity;
			let minY = Infinity;
			let maxX = -Infinity;
			let maxY = -Infinity;
			bundle.items.forEach((item, index) => {
				const fallback = suiteLayoutOffsetMm(index);
				const stored = ui.itemPositions[item.id];
				const pos = stored ?? { xMm: fallback.x, yMm: fallback.y };
				const w = item.params.finishedWidthMm;
				const h = item.params.finishedHeightMm;
				minX = Math.min(minX, pos.xMm);
				minY = Math.min(minY, pos.yMm);
				maxX = Math.max(maxX, pos.xMm + w);
				maxY = Math.max(maxY, pos.yMm + h);
			});
			originXMm = minX;
			originYMm = minY;
			bboxWMm = maxX - minX;
			bboxHMm = maxY - minY;
			extraToolbar = 24;
		} else {
			const item =
				bundle.items.find((i) => i.id === ui.selectedItemId) ??
				bundle.items[0];
			const p = item.params;
			originXMm = 70;
			originYMm = 50;
			bboxWMm = p.finishedWidthMm;
			bboxHMm = p.finishedHeightMm;
		}

		const labelW = bboxWMm * CANVAS_PX_PER_MM;
		const labelH = bboxHMm * CANVAS_PX_PER_MM;
		const contentW = Math.max(labelW, 80);
		const contentH = Math.max(labelH + extraToolbar, 120);
		const zoom = Math.min(
			1.55,
			Math.max(
				0.35,
				Math.min(
					(availW * pad) / contentW,
					(availH * pad) / contentH,
				),
			),
		);
		const labelOriginX = originXMm * CANVAS_PX_PER_MM;
		const labelOriginY = originYMm * CANVAS_PX_PER_MM;
		const contentTop = labelOriginY - extraToolbar;
		const contentCenterX = labelOriginX + labelW / 2;
		const contentCenterY = contentTop + contentH / 2;
		const panX = Math.round(availW / 2 - contentCenterX * zoom);
		const panY = Math.round(availH / 2 - contentCenterY * zoom);
		patchUi({
			...(narrow
				? { leftPanelOpen: false, rightPanelOpen: false }
				: {}),
			viewport: {
				...ui.viewport,
				zoom,
				panX,
				panY,
			},
		});
	}, [
		bundle.items,
		patchUi,
		ui.itemPositions,
		ui.leftPanelOpen,
		ui.rightPanelOpen,
		ui.selectedItemId,
		ui.viewMode,
		ui.viewport,
	]);

	const initialFitRef = useRef<string | null>(null);
	useEffect(() => {
		if (initialFitRef.current === projectId) return;
		if (!bundle.items.length) return;
		initialFitRef.current = projectId;
		const id = requestAnimationFrame(() => fitCanvas());
		return () => cancelAnimationFrame(id);
	}, [projectId, bundle.items.length, fitCanvas]);

	async function addCompanion(materialType: MaterialType) {
		setAdding(true);
		setAddError(null);
		try {
			const updated = await addProjectItem(projectId, { materialType });
			setBundle(updated);
			onBundleChange(updated);
			const newId =
				updated.items[updated.items.length - 1]?.id ??
				ui.selectedItemId;
			const itemIds = updated.items.map((i) => i.id);
			const itemPositions = ensureItemPositions(
				itemIds,
				ui.itemPositions ?? {},
			);
			patchUi({
				viewMode: updated.items.length > 1 ? "suite" : "item",
				selectedItemId: newId,
				leftPanelOpen: true,
				itemPositions,
			});
			setRightTab("content");
		} catch (err: unknown) {
			setAddError(err instanceof Error ? err.message : "add_failed");
		} finally {
			setAdding(false);
		}
	}

	const missingTypes = (
		["double_end_main_label", "single_end_size_label", "single_end_care_label"] as const
	).filter((mt) => !bundle.items.some((i) => i.materialType === mt));

	const activeSuiteRole: SuiteRole = selectedItem
		? suiteRoleFor(selectedItem.materialType)
		: "main";

	function selectSuiteRole(role: SuiteRole) {
		const existing = bundle.items.find((i) => suiteRoleFor(i.materialType) === role);
		if (existing) {
			patchUi({
				selectedItemId: existing.id,
				viewMode: "item",
			});
			return;
		}
		void addCompanion(preferredMaterialTypeForRole(role));
	}

	return (
		<div className="flex min-h-[calc(100vh-2rem)] flex-col">
			<header className="flex flex-wrap items-center gap-3 border-b border-line bg-paper px-3 py-2">
				<Link to="/" className="text-[length:var(--text-meta)] text-brown no-underline">
					← 样式库
				</Link>
				<h1 className="font-display text-lg text-ink">{bundle.project.name}</h1>
				<div
					className="flex rounded-[var(--radius-sm)] border border-line p-0.5"
					role="tablist"
					aria-label="成衣三件套"
				>
					{SUITE_ROLE_ORDER.map((role) => {
						const has = bundle.items.some(
							(i) => suiteRoleFor(i.materialType) === role,
						);
						const active = activeSuiteRole === role;
						return (
							<button
								key={role}
								type="button"
								role="tab"
								aria-selected={active}
								className={`rounded-[var(--radius-sm)] px-3 py-1 text-[length:var(--text-mark)] ${
									active
										? "bg-brick text-paper"
										: has
											? "text-ink"
											: "text-brown/60"
								}`}
								onClick={() => selectSuiteRole(role)}
							>
								{SUITE_ROLE_LABELS[role]}
								{!has ? " +" : ""}
							</button>
						);
					})}
				</div>
				<p className="text-[length:var(--text-mark)] text-ochre">
					{projectQuoteLabel}
				</p>
				<div className="ml-auto flex flex-wrap items-center gap-2">
					<ViewModeToggle mode={ui.viewMode} onChange={setViewMode} />
					<button
						type="button"
						className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
						onClick={() =>
							patchUi({
								viewport: {
									...ui.viewport,
									zoom: Math.max(
										0.35,
										ui.viewport.zoom - 0.15,
									),
								},
							})
						}
					>
						−
					</button>
					<span className="min-w-[3.5rem] text-center text-[length:var(--text-mark)]">
						{zoomPercent}%
					</span>
					<button
						type="button"
						className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
						onClick={() =>
							patchUi({
								viewport: {
									...ui.viewport,
									zoom: Math.min(3, ui.viewport.zoom + 0.15),
								},
							})
						}
					>
						＋
					</button>
					<button
						type="button"
						onClick={fitCanvas}
						className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
					>
						适应画布
					</button>
					<button
						type="button"
						onClick={() => patchUi({ showGrid: !ui.showGrid })}
						className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
					>
						网格 {ui.showGrid ? "开" : "关"}
					</button>
					<button
						type="button"
						onClick={() =>
							patchUi({ showDimensions: !ui.showDimensions })
						}
						className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
						title="在物料旁显示宽×高(mm)"
					>
						尺寸 {ui.showDimensions ? "开" : "关"}
					</button>
					{saveNotice ||
					savingItemId ||
					savingContentItemId ? (
						<span
							className="rounded-[var(--radius-sm)] border border-line bg-linen px-2 py-1 text-[length:var(--text-mark)] text-brown"
							aria-live="polite"
						>
							{saveNotice ?? "保存中…"}
						</span>
					) : null}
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
					<ItemList
						items={bundle.items}
						selectedId={ui.selectedItemId}
						productTypeSpecs={productTypeSpecs}
						onSelect={(id) => {
							patchUi({
								selectedItemId: id,
								viewMode: "item",
							});
						}}
					/>
					<div className="mt-4 border-t border-line pt-3">
						<p className="text-[length:var(--text-mark)] text-brown">
							添加物料
						</p>
						<div className="mt-2 flex flex-col gap-1">
							{missingTypes.map((mt) => (
								<button
									key={mt}
									type="button"
									disabled={adding}
									onClick={() => void addCompanion(mt)}
									className="rounded-[var(--radius-sm)] border border-line px-2 py-1 text-left text-[length:var(--text-mark)] hover:border-brown disabled:opacity-50"
								>
									＋ {MATERIAL_LABELS[mt]}
								</button>
							))}
							{missingTypes.length === 0 ? (
								<p className="text-[length:var(--text-mark)] text-brown/70">
									套装物料已齐全
								</p>
							) : null}
						</div>
						{addError ? (
							<p className="mt-2 text-[length:var(--text-mark)] text-brick">
								{addError}
							</p>
						) : null}
					</div>
				</SideRail>

				<div className="flex min-w-0 flex-1 flex-col">
					{selectedItem ? (
						<LiteEditorBar
							item={selectedItem}
							productSpec={
								productTypeSpecs[selectedItem.materialType]
							}
							previewMode={ui.previewMode}
							onPreviewModeChange={(mode) =>
								patchUi({ previewMode: mode })
							}
							onParamsChange={(patch) =>
								updateItemParams(selectedItem.id, patch)
							}
							onContentChange={(patch) =>
								updateItemContent(selectedItem.id, patch)
							}
						/>
					) : null}
					{selectedItem?.params.wovenSpecSummary ? (
						<p className="border-b border-line bg-linen/60 px-3 py-1.5 text-[length:var(--text-meta)] text-ink">
							{selectedItem.params.wovenSpecSummary}
						</p>
					) : null}
					{selectedItem?.params.physicalCaseAssetKey ? (
						<div className="border-b border-line bg-paper px-3 py-2">
							<PhysicalCasePhoto
								assetKey={selectedItem.params.physicalCaseAssetKey}
								title="实物案例（空白标）"
								compact
								className="!space-y-1"
							/>
						</div>
					) : null}
					<MmCanvasViewport
						items={
							ui.viewMode === "item" && selectedItem
								? [selectedItem]
								: bundle.items
						}
						viewMode={ui.viewMode}
						selectedItemId={ui.selectedItemId}
						showGrid={ui.showGrid}
						showDimensions={ui.showDimensions}
						zoom={ui.viewport.zoom}
						panX={ui.viewport.panX}
						panY={ui.viewport.panY}
						editableGuides={false}
						liteMode
						previewMode={ui.previewMode}
						itemPositions={ui.itemPositions ?? {}}
						resolveProductTypeSpec={(mt) => productTypeSpecs[mt]}
						onViewportChange={(next) =>
							patchUi({
								viewport: { ...ui.viewport, ...next },
							})
						}
						onSelectItem={(id) =>
							patchUi({ selectedItemId: id, viewMode: "item" })
						}
						onItemPositionChange={setItemPosition}
						onItemParamsChange={updateItemParams}
						onItemContentChange={updateItemContent}
					/>
					{selectedItem ? (
						<DefinitionStatusBar
							item={selectedItem}
							productSpec={
								productTypeSpecs[selectedItem.materialType]
							}
						/>
					) : null}
					<p className="border-t border-line bg-linen/50 px-3 py-1.5 text-[length:var(--text-mark)] text-brown">
						空白标已锁定材料、折位与车缝示意；可在尺寸档内选成品规格，画布改内容（主唛
						Logo、码标尺码、洗标成分/洗涤），折线/车缝引导线不可拖。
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
								{(["content", "params"] as const).map((tab) => (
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
										{tab === "content"
											? "内容"
											: "生产参数"}
									</button>
								))}
							</div>
							{rightTab === "content" ? (
								<ItemContentDrawer
									materialType={selectedItem.materialType}
									content={selectedItem.content}
									productSpec={
										productTypeSpecs[selectedItem.materialType]
									}
									saving={
										savingContentItemId === selectedItem.id
									}
									projectId={projectId}
									itemId={selectedItem.id}
									onUploadFlowComplete={reloadBundle}
									onChange={(patch) =>
										updateItemContent(selectedItem.id, patch)
									}
								/>
							) : (
								<ItemParamDrawer
									item={selectedItem}
									saving={savingItemId === selectedItem.id}
									onChange={(patch) =>
										updateItemParams(selectedItem.id, patch)
									}
								/>
							)}
						</>
					) : (
						<p className="text-[length:var(--text-mark)] text-brown">
							选择物料以编辑内容与参数
						</p>
					)}
				</SideRail>
			</div>

			<ProjectQuotePanel
				projectId={projectId}
				bundle={bundle}
				productSpecs={productTypeSpecs}
				onSubmitted={(partial) =>
					setBundle((prev) => ({ ...prev, project: partial.project }))
				}
			/>

			<AiAssistPanel
				loading={aiLoading}
				pending={aiPending}
				canUndo={undoStack.length > 0}
				onRun={(action) => void runAiAssist(action)}
				onConfirm={confirmAiPending}
				onDismiss={() => setAiPending(null)}
				onUndo={undoAiConfirm}
			/>
			<div className="px-3 pb-2">
				<WorkOrderPreview bundle={bundle} />
			</div>
		</div>
	);
}

function ViewModeToggle({
	mode,
	onChange,
}: {
	mode: CanvasViewMode;
	onChange: (m: CanvasViewMode) => void;
}) {
	return (
		<div className="flex rounded-[var(--radius-sm)] border border-line p-0.5">
			{(["suite", "item"] as const).map((m) => (
				<button
					key={m}
					type="button"
					onClick={() => onChange(m)}
					className={`rounded-[var(--radius-sm)] px-2 py-0.5 text-[length:var(--text-mark)] ${
						mode === m ? "bg-ink text-paper" : "text-brown"
					}`}
				>
					{m === "suite" ? "套装总览" : "单物料编辑"}
				</button>
			))}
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
}: {
	items: DesignItemRecord[];
	selectedId: string | null;
	onSelect: (id: string) => void;
	productTypeSpecs: Record<MaterialType, ProductTypeSpec>;
}) {
	return (
		<ul className="space-y-1">
			{items.map((item) => {
				const customerPending = listItemDefinitionGaps(
					item.params,
					item.content,
					productTypeSpecs[item.materialType],
				).some((g) => g.side === "customer");
				return (
					<li key={item.id}>
						<button
							type="button"
							onClick={() => onSelect(item.id)}
							className={`w-full rounded-[var(--radius-sm)] border px-2 py-1.5 text-left text-[length:var(--text-mark)] ${
								item.id === selectedId
									? "border-brick bg-linen"
									: "border-line hover:border-brown"
							}`}
						>
							{MATERIAL_LABELS[item.materialType]} · {item.name}
							{customerPending ? (
								<span className="ml-1 text-brick">· 待补</span>
							) : null}
						</button>
					</li>
				);
			})}
		</ul>
	);
}
