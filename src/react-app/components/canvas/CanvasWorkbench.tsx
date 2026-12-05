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
import type {
	DesignItemParams,
	DesignItemRecord,
	ProjectBundleResponse,
} from "../../../shared/design";
import type { CanvasUiState, CanvasViewMode } from "../../../shared/canvas-ui";
import {
	applyItemParamPatch,
	computeQuotePlaceholder,
	sewPlacementFromGuide,
} from "../../../shared/item-params";
import {
	loadCanvasUi,
	saveCanvasUi,
} from "../../lib/canvas-ui-storage";
import { addProjectItem, patchDesignItemParams } from "../../lib/projects-api";
import { ItemParamDrawer } from "./ItemParamDrawer";
import { MmCanvasViewport } from "./MmCanvasViewport";

const MATERIAL_LABELS: Record<MaterialType, string> = {
	care_label: "洗水标",
	main_label: "主唛",
	size_label: "码标",
	hangtag: "吊牌",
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
	const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pendingSaveItemIdRef = useRef<string | null>(null);
	const bundleRef = useRef(bundle);
	bundleRef.current = bundle;

	useEffect(() => {
		setBundle(initialBundle);
	}, [initialBundle]);

	useEffect(() => {
		const stored = loadCanvasUi(projectId);
		const firstId = bundle.items[0]?.id ?? null;
		setUi({
			...stored,
			selectedItemId:
				stored.selectedItemId &&
				bundle.items.some((i) => i.id === stored.selectedItemId)
					? stored.selectedItemId
					: firstId,
		});
	}, [projectId, bundle.items]);

	useEffect(() => {
		saveCanvasUi(projectId, ui);
	}, [projectId, ui]);

	const patchUi = useCallback((partial: Partial<CanvasUiState>) => {
		setUi((prev) => ({ ...prev, ...partial }));
	}, []);

	const selectedItem = useMemo(
		() => bundle.items.find((i) => i.id === ui.selectedItemId) ?? bundle.items[0],
		[bundle.items, ui.selectedItemId],
	);

	const projectQuoteLabel = useMemo(() => {
		let totalCents = 0;
		for (const item of bundle.items) {
			const q = computeQuotePlaceholder(item.params);
			const match = q.lineLabel.match(/\$([0-9.]+)/);
			if (match) totalCents += Math.round(parseFloat(match[1]) * 100);
		}
		return `整套预估 $${(totalCents / 100).toFixed(2)}（占位）`;
	}, [bundle.items]);

	const flushItemSave = useCallback(async () => {
		const itemId = pendingSaveItemIdRef.current;
		pendingSaveItemIdRef.current = null;
		if (!itemId) return;
		const item = bundleRef.current.items.find((i) => i.id === itemId);
		if (!item) return;
		setSavingItemId(itemId);
		try {
			const updated = await patchDesignItemParams(
				projectId,
				itemId,
				item.params,
			);
			setBundle(updated);
			onBundleChange(updated);
		} catch {
			/* keep optimistic local state */
		} finally {
			setSavingItemId(null);
		}
	}, [projectId, onBundleChange]);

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

	useEffect(
		() => () => {
			if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
		},
		[],
	);

	const updateItemParams = useCallback(
		(itemId: string, patch: Partial<DesignItemParams>) => {
			let mergedPatch = { ...patch };
			if (patch.sewGuideOffsetMm !== undefined) {
				const item = bundle.items.find((i) => i.id === itemId);
				if (item) {
					mergedPatch = {
						...patch,
						sewPlacement: sewPlacementFromGuide(
							item.params.sewPlacement,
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

	const setViewMode = (viewMode: CanvasViewMode) => {
		patchUi({ viewMode });
	};

	const zoomPercent = Math.round(ui.viewport.zoom * 100);

	const fitCanvas = () => {
		patchUi({
			viewport: {
				...ui.viewport,
				zoom: 1,
				panX: 48,
				panY: 48,
			},
		});
	};

	async function addCompanion(materialType: MaterialType) {
		setAdding(true);
		setAddError(null);
		try {
			const updated = await addProjectItem(projectId, { materialType });
			setBundle(updated);
			onBundleChange(updated);
			patchUi({
				viewMode: "suite",
				selectedItemId:
					updated.items[updated.items.length - 1]?.id ??
					ui.selectedItemId,
			});
		} catch (err: unknown) {
			setAddError(err instanceof Error ? err.message : "add_failed");
		} finally {
			setAdding(false);
		}
	}

	const missingTypes = (["main_label", "size_label", "care_label", "hangtag"] as const).filter(
		(mt) => !bundle.items.some((i) => i.materialType === mt),
	);

	return (
		<div className="flex min-h-[calc(100vh-2rem)] flex-col">
			<header className="flex flex-wrap items-center gap-3 border-b border-line bg-paper px-3 py-2">
				<Link to="/" className="text-[length:var(--text-meta)] text-brown no-underline">
					← 样式库
				</Link>
				<h1 className="font-display text-lg text-ink">{bundle.project.name}</h1>
				<p className="text-[length:var(--text-mark)] text-brown">
					{bundle.items
						.map((i) => MATERIAL_LABELS[i.materialType])
						.join(" · ")}
				</p>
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
				</div>
			</header>

			<div className="flex min-h-0 flex-1">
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
					<MmCanvasViewport
						items={bundle.items}
						viewMode={ui.viewMode}
						selectedItemId={ui.selectedItemId}
						showGrid={ui.showGrid}
						zoom={ui.viewport.zoom}
						panX={ui.viewport.panX}
						panY={ui.viewport.panY}
						editableGuides={ui.viewMode === "item"}
						onViewportChange={(next) =>
							patchUi({
								viewport: { ...ui.viewport, ...next },
							})
						}
						onSelectItem={(id) =>
							patchUi({ selectedItemId: id, viewMode: "item" })
						}
						onItemParamsChange={updateItemParams}
					/>
					<p className="border-t border-line bg-linen/50 px-3 py-1.5 text-[length:var(--text-mark)] text-brown">
						黄虚线：安全区 · 可拖动灰折线 / 砖红车缝边（单物料编辑）·
						与右侧参数双向同步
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
						<ItemParamDrawer
							item={selectedItem}
							saving={savingItemId === selectedItem.id}
							onChange={(patch) =>
								updateItemParams(selectedItem.id, patch)
							}
						/>
					) : (
						<p className="text-[length:var(--text-mark)] text-brown">
							选择物料以编辑商品参数
						</p>
					)}
				</SideRail>
			</div>

			<div className="border-t border-ai bg-ai/40 px-3 py-2 text-[length:var(--text-mark)] text-brown">
				✦ AI 助手（占位）· 本阶段不接入生成与参数自动修改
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
			className={`flex w-64 shrink-0 flex-col border-line bg-paper p-3 ${side === "left" ? "border-r" : "border-l"}`}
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

function ItemList({
	items,
	selectedId,
	onSelect,
}: {
	items: DesignItemRecord[];
	selectedId: string | null;
	onSelect: (id: string) => void;
}) {
	return (
		<ul className="space-y-1">
			{items.map((item) => (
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
					</button>
				</li>
			))}
		</ul>
	);
}
