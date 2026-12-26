import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { STYLE_TONE_OPTIONS } from "../../shared/canvas-color-swatches";
import {
	GARMENT_TYPE_OPTIONS,
	STYLE_TAG_OPTIONS,
	type MaterialType,
} from "../../shared/catalog";
import { resolveBlankLabelFacePreview } from "../../shared/blank-label-face-preview";
import {
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../shared/materials";
import type { ProductTemplateRecord } from "../../shared/template-admin";
import {
	blankLabelAdminMillimeterFields,
	defaultFoldLabelForTaxonomy,
	defaultTemplateSewingSpec,
	recommendedDimensionsForTaxonomy,
	resolveWovenTaxonomyFromSpec,
} from "../../shared/sewing-spec";
import { buildBlankLabelPreview } from "../../shared/blank-label-preview";
import { resolveSchematicFaceLayout } from "../../shared/schematic-face-layout";
import {
	INSTALL_PLACEMENT_LABELS,
	LABEL_KIND_IDS,
	LABEL_KIND_LABELS,
	type LabelKind,
} from "../../shared/woven-taxonomy";
import { BlankLabelSewnPreview } from "../components/admin/BlankLabelSewnPreview";
import { BlankLabelSpecPreview } from "../components/admin/BlankLabelSpecPreview";
import { MaterialsPanel } from "../components/admin/MaterialsPanel";
import { ProductTypesPanel } from "../components/admin/ProductTypesPanel";
import { RetailGoodsPanel } from "../components/admin/RetailGoodsPanel";
import { SuitesPanel } from "../components/admin/SuitesPanel";
import { WorkOrdersPanel } from "../components/admin/WorkOrdersPanel";
import { SwatchPreview } from "../components/SwatchPreview";
import {
	BLANK_LABEL_ADMIN_SECTION,
	BLANK_LABEL_CREATE_LABEL,
	BLANK_LABEL_LIST_TITLE,
	BLANK_LABEL_PHYSICAL_CASE_SLOT,
	physicalCaseAssetKeyFromSpec,
} from "../../shared/blank-label";
import {
	detectSampleReferenceMismatch,
	extractSampleAssetFileName,
	type SampleDraftGuard,
} from "../../shared/sample-analysis";
import {
	bootstrapAdminSeed,
	clearAdminToken,
	createAdminTemplate,
	deleteAdminBlankLabelPhysicalCaseImage,
	deleteAdminTemplate,
	explainAdminError,
	fetchAdminAuthStatus,
	fetchAdminTemplate,
	getAdminToken,
	listAdminMaterials,
	listAdminTemplates,
	publishCheckTemplate,
	publishTemplate,
	setAdminToken,
	unpublishTemplate,
	updateAdminTemplate,
	uploadAdminBlankLabelPhysicalCaseImage,
} from "../lib/admin-api";
import { formatReferencePrice } from "../lib/catalog-api";
import { fetchProductTypes } from "../lib/product-types-api";
import type { ProductTypeSpec } from "../../shared/product-types";
import { getCodeProductTypeSpec } from "../../shared/product-types";
import { BlankLabelTaxonomyFields } from "../components/admin/BlankLabelTaxonomyFields";
import { BlankLabelSamplePanel } from "../components/admin/BlankLabelSamplePanel";

const ADMIN_SEED_SESSION = "labelskit:admin-seed-session";

type AdminSection =
	| "materials"
	| "templates"
	| "suites"
	| "retail-goods"
	| "work-orders"
	| "product-types";

type TemplateFilter = "all" | LabelKind | "draft" | "missing_photo";
type PreviewTab = "sewn" | "spec" | "card";

function initialMaterialTypeForKind(kind: LabelKind): MaterialType {
	if (kind === "size") return "single_end_size_label";
	if (kind === "care") return "single_end_care_label";
	return "double_end_main_label";
}

export function AdminPage() {
	const [authConfigured, setAuthConfigured] = useState<boolean | null>(null);
	const [authStatusFailed, setAuthStatusFailed] = useState(false);
	const [tokenInput, setTokenInput] = useState(() => getAdminToken());
	const [adminToken, setAdminTokenState] = useState(() => getAdminToken());
	const [templates, setTemplates] = useState<ProductTemplateRecord[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [bundle, setBundle] = useState<Awaited<
		ReturnType<typeof fetchAdminTemplate>
	> | null>(null);
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState<string | null>(null);
	const [checkErrors, setCheckErrors] = useState<string[]>([]);
	const [checkWarnings, setCheckWarnings] = useState<string[]>([]);
	const [section, setSection] = useState<AdminSection>("templates");
	const [activePanelDirty, setActivePanelDirty] = useState(false);
	const [stitchTypeSpecs, setStitchTypeSpecs] = useState<
		Partial<Record<MaterialType, ProductTypeSpec>>
	>({});
	const [adminMaterials, setAdminMaterials] = useState<MaterialRecord[]>([]);
	const [templateBusyId, setTemplateBusyId] = useState<string | null>(null);
	const [sampleGuards, setSampleGuards] = useState<Partial<Record<string, SampleDraftGuard>>>({});
	const [templateFilter, setTemplateFilter] = useState<TemplateFilter>("all");
	const [previewTab, setPreviewTab] = useState<PreviewTab>("sewn");

	const [showCreateForm, setShowCreateForm] = useState(false);
	const [createName, setCreateName] = useState("");
	const [createKind, setCreateKind] = useState<LabelKind>("main");
	const [createMaterialId, setCreateMaterialId] = useState("mat-damask-woven");
	const [creatingTemplate, setCreatingTemplate] = useState(false);

	const materialOptions = useMemo(
		() => adminMaterials.map((m) => ({ id: m.id, name: m.name })),
		[adminMaterials],
	);

	const refreshList = useCallback(async () => {
		const { templates: list } = await listAdminTemplates();
		setTemplates(list);
		return list;
	}, []);

	const loadBundle = useCallback(async (id: string, opts?: { preserveMessage?: boolean }) => {
		setCheckErrors([]);
		setCheckWarnings([]);
		if (!opts?.preserveMessage) setMessage(null);
		try {
			const data = await fetchAdminTemplate(id);
			setBundle(data);
			setSelectedId(id);
			setTemplates((prev) =>
				prev.some((row) => row.id === data.template.id)
					? prev.map((row) => (row.id === data.template.id ? data.template : row))
					: prev,
			);
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "admin_request_failed",
				),
			);
		}
	}, []);

	const loadAdmin = useCallback(async () => {
		setLoading(true);
		setMessage(null);
		try {
			if (!sessionStorage.getItem(ADMIN_SEED_SESSION)) {
				await bootstrapAdminSeed();
				sessionStorage.setItem(ADMIN_SEED_SESSION, "1");
			}
			const [list, mats] = await Promise.all([
				refreshList(),
				listAdminMaterials().then((r) => r.materials),
			]);
			setAdminMaterials(mats);
			if (list[0]) {
				await loadBundle(list[0].id);
			}
		} catch (err: unknown) {
			const msg = err instanceof Error ? err.message : "admin_load_failed";
			if (msg === "admin_unauthorized") {
				setMessage("管理口令错误或已过期，请重新输入");
				clearAdminToken();
				setAdminTokenState("");
			} else if (msg === "admin_token_not_configured") {
				setAuthConfigured(false);
				setMessage(explainAdminError(msg));
			} else {
				setMessage(explainAdminError(msg));
			}
		} finally {
			setLoading(false);
		}
	}, [loadBundle, refreshList]);

	useEffect(() => {
		let cancelled = false;
		void fetchAdminAuthStatus()
			.then((status) => {
				if (!cancelled) setAuthConfigured(status.configured === true);
			})
			.catch(() => {
				if (!cancelled) setAuthStatusFailed(true);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!authConfigured || !adminToken) return;
		void loadAdmin();
	}, [authConfigured, adminToken, loadAdmin]);

	useEffect(() => {
		if (section !== "templates" || !authConfigured || !adminToken) return;
		void listAdminMaterials()
			.then((res) => setAdminMaterials(res.materials))
			.catch(() => {}); // loadAdmin handles authentication errors.
		void fetchProductTypes()
			.then((payload) => {
				const map: Partial<Record<MaterialType, ProductTypeSpec>> = {};
				for (const t of payload.productTypes) {
					map[t.id] = t;
				}
				setStitchTypeSpecs(map);
			})
			.catch(() => {
				setStitchTypeSpecs({});
			});
	}, [section, authConfigured, adminToken]);

	const resolvedStitchSpec = useCallback(
		(materialType: MaterialType): ProductTypeSpec =>
			stitchTypeSpecs[materialType] ?? getCodeProductTypeSpec(materialType),
		[stitchTypeSpecs],
	);

	function submitAdminToken() {
		const next = tokenInput.trim();
		setAdminToken(next);
		setAdminTokenState(next);
		setMessage(null);
	}

	function handleLogout() {
		clearAdminToken();
		setAdminTokenState("");
		setTokenInput("");
		setTemplates([]);
		setBundle(null);
		setSelectedId(null);
		setMessage(null);
	}

	const filteredTemplates = useMemo(() => {
		if (templateFilter === "all") return templates;
		if (templateFilter === "draft") {
			return templates.filter((t) => t.status !== "published");
		}
		if (templateFilter === "missing_photo") {
			return templates.filter((t) => !physicalCaseAssetKeyFromSpec(t.sewingSpec));
		}
		return templates.filter(
			(t) => resolveWovenTaxonomyFromSpec(t.materialType, t.sewingSpec).labelKind === templateFilter,
		);
	}, [templates, templateFilter]);

	const duplicateFileMap = useMemo(() => {
		const byFile = new Map<string, Array<{ id: string; name: string }>>();
		for (const t of templates) {
			const fileName = extractSampleAssetFileName(physicalCaseAssetKeyFromSpec(t.sewingSpec));
			if (!fileName) continue;
			const list = byFile.get(fileName) ?? [];
			list.push({ id: t.id, name: t.name });
			byFile.set(fileName, list);
		}
		return byFile;
	}, [templates]);

	const selected = useMemo(
		() => templates.find((t) => t.id === selectedId) ?? bundle?.template,
		[templates, selectedId, bundle],
	);

	const activeStitchSpec = useMemo(() => {
		if (!selected?.materialType) return null;
		return resolvedStitchSpec(selected.materialType);
	}, [selected?.materialType, resolvedStitchSpec]);
	const sampleGuard = selected && sampleGuards[selected.id];
	const templateBusy = Boolean(selected && selected.id === templateBusyId);
	const needsSave = Boolean(selected && bundle?.template.id === selected.id &&
		JSON.stringify(selected) !== JSON.stringify(bundle.template));
	const anyDirty = section === "templates" ? Boolean(needsSave || sampleGuard) : activePanelDirty;

	useEffect(() => {
		if (!anyDirty) return;
		const onBeforeUnload = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", onBeforeUnload);
		return () => window.removeEventListener("beforeunload", onBeforeUnload);
	}, [anyDirty]);

	function handleSwitchSection(next: AdminSection) {
		if (next === section) return;
		if (
			anyDirty &&
			!window.confirm("当前页面有未保存的修改，确定放弃修改并切换标签吗？")
		) {
			return;
		}
		setActivePanelDirty(false);
		setSection(next);
	}

	async function handleSelectTemplate(nextId: string) {
		if (nextId === selectedId) return;
		if (needsSave || sampleGuard) {
			if (!window.confirm("当前空白标有未保存的修改，确定放弃修改并切换吗？")) {
				return;
			}
			if (bundle?.template) {
				const prevTemplate = bundle.template;
				setTemplates((prev) =>
					prev.map((row) => (row.id === prevTemplate.id ? prevTemplate : row)),
				);
				setSampleGuards((prev) => ({ ...prev, [prevTemplate.id]: undefined }));
			}
		}
		await loadBundle(nextId);
	}

	async function handleUploadPhysicalCase(file: File) {
		if (!selected || templateBusy) return;
		if (sampleGuard) {
			setMessage("请先保存或放弃尚未保存的实样编辑，再更换图片。");
			return;
		}
		setTemplateBusyId(selected.id);
		setMessage(null);
		try {
			const { template } = await uploadAdminBlankLabelPhysicalCaseImage(
				selected.id,
				file,
			);
			setBundle((prev) =>
				prev?.template.id === template.id ? { ...prev, template } : prev,
			);
			// Merge only the upload-owned field, keeping other unsaved form edits.
			setTemplates((prev) => prev.map((current) => {
				if (current.id !== template.id) return current;
				const nextSpec = {
					...current.sewingSpec,
					diagramAssetKeys: {
						...current.sewingSpec.diagramAssetKeys,
						[BLANK_LABEL_PHYSICAL_CASE_SLOT]: physicalCaseAssetKeyFromSpec(template.sewingSpec)!,
					},
				};
				if (template.status === "published") {
					delete nextSpec.sampleReference;
				}
				return {
					...current,
					updatedAt: template.updatedAt,
					sewingSpec: nextSpec,
				};
			}));
			setMessage("已上传实物案例图");
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "upload_failed",
				),
			);
		} finally {
			setTemplateBusyId(null);
		}
	}

	async function handleRemovePhysicalCase() {
		if (!selected || templateBusy) return;
		setTemplateBusyId(selected.id);
		setMessage(null);
		try {
			const { template } = await deleteAdminBlankLabelPhysicalCaseImage(selected.id);
			setBundle((prev) =>
				prev?.template.id === template.id ? { ...prev, template } : prev,
			);
			setTemplates((prev) =>
				prev.map((current) => {
					if (current.id !== template.id) return current;
					const diagramAssetKeys = { ...current.sewingSpec.diagramAssetKeys };
					delete diagramAssetKeys[BLANK_LABEL_PHYSICAL_CASE_SLOT];
					const nextSpec = { ...current.sewingSpec, diagramAssetKeys };
					delete nextSpec.sampleReference;
					return {
						...current,
						updatedAt: template.updatedAt,
						sewingSpec: nextSpec,
					};
				}),
			);
			setSampleGuards((prev) => ({ ...prev, [selected.id]: undefined }));
			setMessage("已移除实物案例图");
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "delete_failed",
				),
			);
		} finally {
			setTemplateBusyId(null);
		}
	}

	async function handleSaveBasic() {
		if (!selected || templateBusy) return;
		setTemplateBusyId(selected.id);
		setMessage(null);
		setCheckErrors([]);
		setCheckWarnings([]);
		try {
			const sewing = selected.sewingSpec;
			const taxonomy = resolveWovenTaxonomyFromSpec(
				selected.materialType,
				sewing,
			);
			const sizeLabel =
				sewing?.finishedWidthMm && sewing?.finishedHeightMm
					? `${sewing.finishedWidthMm}×${sewing.finishedHeightMm}mm`
					: selected.defaultSize;
			const materialName =
				materialOptions.find((m) => m.id === selected.materialId)?.name ??
				selected.defaultMaterial;
			const sewPlacement =
				INSTALL_PLACEMENT_LABELS[taxonomy.installPlacement];
			const previousName = bundle?.template.name;
			const brandMark =
				!selected.preview?.brandMark?.trim() ||
				selected.preview.brandMark === previousName
					? selected.name
					: selected.preview.brandMark;
			const { template } = await updateAdminTemplate(selected.id, {
				name: selected.name,
				slug: selected.slug,
				materialType: selected.materialType,
				materialId: selected.materialId,
				styleTags: selected.styleTags.length ? selected.styleTags : ["minimal"],
				garmentTypes: selected.garmentTypes.length
					? selected.garmentTypes
					: ["tee"],
				preview: {
					...selected.preview,
					brandMark,
					subtitle: selected.preview.subtitle?.trim() || undefined,
				},
				defaultMaterial: materialName,
				defaultSize: sizeLabel,
				defaultFold: selected.defaultFold,
				defaultSewPlacement: sewPlacement,
				sewingSpec: {
					...sewing,
					sewPlacement,
				},
				moq: selected.moq,
				referencePriceCents: selected.referencePriceCents,
				supportsSuite: selected.supportsSuite,
				suiteMaterials: selected.suiteMaterials,
				sampleDraftGuard: sampleGuard || undefined,
			});
			setTemplates((prev) => prev.map((row) => row.id === template.id ? template : row));
			setSampleGuards((prev) => ({ ...prev, [template.id]: undefined }));
			const updatedBundle = await fetchAdminTemplate(template.id);
			setBundle((prev) => prev?.template.id === template.id ? updatedBundle : prev);
			setMessage("已保存空白标");
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "save_failed"));
		} finally {
			setTemplateBusyId(null);
		}
	}

	async function discardTemplateEdits() {
		if (!selected || !window.confirm("放弃当前空白标所有尚未保存的编辑？")) return;
		const id = selected.id;
		setTemplateBusyId(id);
		try {
			const data = await fetchAdminTemplate(id);
			setTemplates((prev) => prev.map((row) => row.id === id ? data.template : row));
			setBundle((prev) => prev?.template.id === id ? data : prev);
			setSampleGuards((prev) => ({ ...prev, [id]: undefined }));
			setMessage("已恢复到上次保存的草稿");
		} catch (err) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "admin_request_failed"));
		} finally {
			setTemplateBusyId(null);
		}
	}

	async function handlePublishCheck() {
		if (!selected || needsSave || sampleGuard || templateBusy) return;
		setMessage(null);
		try {
			const check = await publishCheckTemplate(selected.id);
			setCheckErrors(check.errors);
			setCheckWarnings(check.warnings);
			setMessage(
				check.ok
					? check.warnings.length
						? `发布检查通过（警告：${check.warnings.join("；")}）`
						: "发布检查通过"
					: "发布检查未通过",
			);
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "check_failed"));
		}
	}

	async function handlePublish() {
		if (!selected || needsSave || sampleGuard || templateBusy) return;
		setMessage(null);
		try {
			const check = await publishCheckTemplate(selected.id);
			setCheckErrors(check.errors);
			setCheckWarnings(check.warnings);
			if (!check.ok) {
				setMessage(
					check.warnings.length
						? `发布检查未通过（警告：${check.warnings.join("；")}）`
						: "发布检查未通过",
				);
				return;
			}
			const res = await publishTemplate(selected.id);
			await refreshList();
			await loadBundle(selected.id);
			setMessage(
				res.warnings.length
					? `已发布（警告：${res.warnings.join("；")}）`
					: "已发布，前端样式库可见",
			);
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "publish_failed"));
		}
	}

	async function handleUnpublish() {
		if (!selected) return;
		setMessage(null);
		try {
			await unpublishTemplate(selected.id);
			await refreshList();
			await loadBundle(selected.id);
			setMessage("已下架为草稿");
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "unpublish_failed"));
		}
	}

	async function handleDeleteTemplate() {
		if (!selected || selected.status === "published") return;
		if (
			!window.confirm(
				`删除草稿空白标「${selected.name}」？此操作不可恢复。`,
			)
		) {
			return;
		}
		setMessage(null);
		try {
			const id = selected.id;
			await deleteAdminTemplate(id);
			const list = await refreshList();
			setBundle(null);
			setSelectedId(null);
			if (list[0]) await loadBundle(list[0].id);
			setMessage("已删除空白标");
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "delete_failed"));
		}
	}

	async function handleConfirmCreate() {
		const trimmed = createName.trim();
		if (!trimmed) {
			setMessage("请填写新空白标名称");
			return;
		}
		setCreatingTemplate(true);
		setMessage(null);
		try {
			const mt = initialMaterialTypeForKind(createKind);
			const mat = adminMaterials.find((m) => m.id === createMaterialId);
			const sewingSpec = defaultTemplateSewingSpec(mt);
			const { template } = await createAdminTemplate({
				name: trimmed,
				materialType: mt,
				materialId: mat?.id ?? null,
				defaultMaterial: mat?.name ?? "Damask缎纹织唛",
				sewingSpec,
			});
			await refreshList();
			await loadBundle(template.id);
			setShowCreateForm(false);
			setCreateName("");
			setMessage("已创建草稿空白标");
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "create_failed"));
		} finally {
			setCreatingTemplate(false);
		}
	}

	function applyRecommendedDimensions() {
		if (!selected) return;
		const taxonomy = resolveWovenTaxonomyFromSpec(
			selected.materialType,
			selected.sewingSpec,
		);
		const rec = recommendedDimensionsForTaxonomy(taxonomy);
		patchSelected({
			sewingSpec: {
				...selected.sewingSpec,
				finishedWidthMm: rec.finishedWidthMm,
				finishedHeightMm: rec.finishedHeightMm,
				foldBackMm: rec.foldBackMm,
				sizePipMm: taxonomy.labelKind === "size" ? rec.sizePipMm : undefined,
				seamAllowanceMm: rec.seamAllowanceMm,
			},
			defaultSize: `${rec.finishedWidthMm}×${rec.finishedHeightMm}mm`,
			defaultFold: defaultFoldLabelForTaxonomy(taxonomy),
		});
		setMessage(
			`已套用「${LABEL_KIND_LABELS[taxonomy.labelKind]}」推荐尺寸（${rec.finishedWidthMm}×${rec.finishedHeightMm} mm），已保留当前折法、固定与安装位置`,
		);
	}

	function patchSelected(partial: Partial<ProductTemplateRecord>) {
		if (!selected) return;
		setTemplates((prev) =>
			prev.map((t) => (t.id === selected.id ? { ...t, ...partial } : t)),
		);
	}

	if (authConfigured === null) {
		return (
			<p className="border border-dashed border-line bg-paper p-6 text-brown">
				{authStatusFailed ? "无法确认后台访问状态，请刷新后重试。" : "检查后台访问策略…"}
			</p>
		);
	}

	if (!authConfigured) {
		return (
			<section className="mx-auto max-w-lg space-y-4">
				<h1 className="font-display text-2xl text-ink">后台管理</h1>
				<p className="border border-brick/40 bg-paper px-4 py-3 text-[length:var(--text-body)] text-brick">
					当前 Worker 未配置 <code>ADMIN_TOKEN</code> 密钥，后台读写已锁定。
				</p>
				<p className="text-[length:var(--text-body)] text-brown">
					请联系部署管理员设置 Cloudflare Worker 运行时密钥。本地开发可使用独立的 <code>.dev.vars</code> 口令。
				</p>
			</section>
		);
	}

	if (!adminToken) {
		return (
			<section className="mx-auto max-w-md space-y-4">
				<h1 className="font-display text-2xl text-ink">后台管理</h1>
				<p className="text-[length:var(--text-body)] text-brown">
					请输入当前环境配置的 <code>ADMIN_TOKEN</code>{" "}
					管理口令以继续（仅保存在本浏览器会话）。
				</p>
				{message && <p role="alert" className="text-brick">{message}</p>}
				<label className="block">
					<span className="text-[length:var(--text-mark)] text-brown">
						管理口令
					</span>
					<input
						type="password"
						className="mt-1 w-full border border-line bg-paper px-2 py-2 text-ink"
						value={tokenInput}
						onChange={(e) => setTokenInput(e.target.value)}
					/>
				</label>
				<button
					type="button"
					className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper"
					onClick={submitAdminToken}
				>
					进入后台
				</button>
			</section>
		);
	}

	const selectedTaxonomy = selected
		? resolveWovenTaxonomyFromSpec(selected.materialType, selected.sewingSpec)
		: null;
	const selectedTextureUrl = selected
		? resolveMaterialTextureUrl(adminMaterials, {
				materialId: selected.materialId,
				materialName: selected.defaultMaterial,
			})
		: undefined;
	const selectedFace = selected
		? resolveBlankLabelFacePreview(
				selected.materialType,
				selected.preview?.brandMark || selected.name,
				selected.sewingSpec,
				selected.preview,
			)
		: null;
	const selectedPreviewModel = selected ? buildBlankLabelPreview(selected) : null;
	const selectedFaceLayout =
		selected && selectedPreviewModel
			? resolveSchematicFaceLayout(
					selected.materialType,
					selected.sewingSpec,
					selectedPreviewModel,
				)
			: null;
	const selectedFileName = selected
		? extractSampleAssetFileName(physicalCaseAssetKeyFromSpec(selected.sewingSpec))
		: "";
	const duplicateNamesForSelected =
		selected && selectedFileName
			? (duplicateFileMap.get(selectedFileName) ?? [])
					.filter((entry) => entry.id !== selected.id)
					.map((entry) => entry.name)
			: [];

	return (
		<section className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p className="text-[length:var(--text-meta)] text-ochre">
					后台 · 材质库 · 空白标 · 品牌套装 · 常规商品 · 工单与订单 · 产品类型规格
				</p>
				<button
					type="button"
					onClick={handleLogout}
					className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-2.5 py-1 text-[length:var(--text-mark)] text-brown hover:border-ink hover:text-ink"
				>
					退出后台
				</button>
			</div>
			<div className="flex flex-wrap gap-2">
				{(
					[
						["materials", "材质库"],
						["templates", BLANK_LABEL_ADMIN_SECTION],
						["suites", "品牌套装"],
						["retail-goods", "常规商品"],
						["work-orders", "工单与订单"],
						["product-types", "产品类型规格"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-body)] ${
							section === id
								? "border-brick bg-brick text-paper"
								: "border-line text-brown hover:border-brown"
						}`}
						onClick={() => handleSwitchSection(id)}
					>
						{label}
					</button>
				))}
			</div>
			{section === "materials" ? (
				<MaterialsPanel onDirtyChange={setActivePanelDirty} />
			) : section === "suites" ? (
				<SuitesPanel onDirtyChange={setActivePanelDirty} />
			) : section === "retail-goods" ? (
				<RetailGoodsPanel onDirtyChange={setActivePanelDirty} />
			) : section === "work-orders" ? (
				<WorkOrdersPanel />
			) : section === "product-types" ? (
				<ProductTypesPanel onDirtyChange={setActivePanelDirty} />
			) : (
				<>
					<div className="flex flex-wrap items-end justify-between gap-3">
						<h1 className="font-display text-[length:var(--text-hero)]">
							{BLANK_LABEL_ADMIN_SECTION}
						</h1>
						<button
							type="button"
							className="cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-paper px-3 py-1.5 text-ink hover:border-brick hover:text-brick"
							onClick={() => {
								setShowCreateForm((v) => !v);
								if (!createMaterialId && adminMaterials[0]) {
									setCreateMaterialId(adminMaterials[0].id);
								}
							}}
						>
							{BLANK_LABEL_CREATE_LABEL}
						</button>
					</div>
					<p className="text-[length:var(--text-meta)] text-brown">
						新建一件空白标：选择标种、材质、折叠/固定/安装位置、成品尺寸与实物案例图；发布后直接出现在前台样式库。
					</p>

					{showCreateForm ? (
						<div className="space-y-3 rounded-[var(--radius-sm)] border border-brick/40 bg-paper p-4">
							<p className="font-medium text-ink">新建草稿空白标</p>
							<div className="grid gap-3 sm:grid-cols-3">
								<label className="block text-[length:var(--text-mark)] text-brown">
									新空白标名称
									<input
										className="mt-1 w-full border border-line bg-linen/20 px-2 py-1.5 text-ink"
										value={createName}
										onChange={(e) => setCreateName(e.target.value)}
										placeholder="如 有机棉森林主唛"
									/>
								</label>
								<label className="block text-[length:var(--text-mark)] text-brown">
									初始标种
									<select
										className="mt-1 w-full border border-line bg-linen/20 px-2 py-1.5 text-ink"
										value={createKind}
										onChange={(e) => {
											const nextKind = e.target.value as LabelKind;
											setCreateKind(nextKind);
											if (nextKind === "care") {
												const satin = adminMaterials.find(
													(m) => m.id === "mat-satin-label",
												);
												if (satin) setCreateMaterialId(satin.id);
											} else {
												const damask = adminMaterials.find(
													(m) => m.id === "mat-damask-woven",
												);
												if (damask) setCreateMaterialId(damask.id);
											}
										}}
									>
										{LABEL_KIND_IDS.map((id) => (
											<option key={id} value={id}>
												{LABEL_KIND_LABELS[id]}
											</option>
										))}
									</select>
								</label>
								<label className="block text-[length:var(--text-mark)] text-brown">
									初始材质
									<select
										className="mt-1 w-full border border-line bg-linen/20 px-2 py-1.5 text-ink"
										value={createMaterialId}
										onChange={(e) => setCreateMaterialId(e.target.value)}
									>
										{materialOptions.map((m) => (
											<option key={m.id} value={m.id}>
												{m.name}
											</option>
										))}
									</select>
								</label>
							</div>
							<div className="flex flex-wrap gap-2">
								<button
									type="button"
									disabled={creatingTemplate}
									onClick={() => void handleConfirmCreate()}
									className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-4 py-1.5 text-paper disabled:opacity-50"
								>
									{creatingTemplate ? "创建中…" : "确认创建"}
								</button>
								<button
									type="button"
									disabled={creatingTemplate}
									onClick={() => setShowCreateForm(false)}
									className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
								>
									取消
								</button>
							</div>
						</div>
					) : null}

					{loading ? (
						<p className="border border-dashed border-line bg-paper p-4 text-brown">
							加载后台数据…
						</p>
					) : null}

					{message ? (
						<p
							role="status"
							className="border border-line bg-ai px-3 py-2 text-[length:var(--text-body)] text-brown"
						>
							{message}
						</p>
					) : null}

					{checkErrors.length ? (
						<ul className="border border-brick/40 bg-paper px-3 py-2 text-[length:var(--text-meta)] text-brick">
							{checkErrors.map((e) => (
								<li key={e}>{e}</li>
							))}
						</ul>
					) : null}
					{checkWarnings.length ? (
						<ul className="border border-ochre/40 bg-ai px-3 py-2 text-[length:var(--text-meta)] text-brown">
							{checkWarnings.map((w) => (
								<li key={w}>警告：{w}</li>
							))}
						</ul>
					) : null}

					<div className="grid gap-4 lg:grid-cols-[260px_1fr]">
						<aside className="space-y-2 border border-line bg-paper p-3">
							<p className="text-[length:var(--text-mark)] text-brown">
								{BLANK_LABEL_LIST_TITLE}（{filteredTemplates.length}）
							</p>
							<div className="flex flex-wrap gap-1">
								{(
									[
										["all", "全部"],
										["main", "主唛"],
										["size", "码标"],
										["care", "洗水标"],
										["draft", "草稿"],
										["missing_photo", "缺实图"],
									] as const
								).map(([id, label]) => (
									<button
										key={id}
										type="button"
										onClick={() => setTemplateFilter(id)}
										className={`cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] ${
											templateFilter === id
												? "border-ink bg-ink text-paper"
												: "border-line text-brown hover:border-brown"
										}`}
									>
										{label}
									</button>
								))}
							</div>
							<ul className="max-h-[38rem] space-y-1 overflow-auto">
								{filteredTemplates.map((t) => {
									const tax = resolveWovenTaxonomyFromSpec(
										t.materialType,
										t.sewingSpec,
									);
									const hasPhoto = Boolean(physicalCaseAssetKeyFromSpec(t.sewingSpec));
									const mismatch = Boolean(
										detectSampleReferenceMismatch(
											tax.labelKind,
											t.sewingSpec.sampleReference,
										),
									);
									return (
										<li key={t.id}>
											<button
												type="button"
												className={
													selectedId === t.id
														? "w-full rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-left text-ink"
														: "w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-brown hover:bg-ai"
												}
												onClick={() => void handleSelectTemplate(t.id)}
											>
												<span className="flex items-start justify-between gap-1.5">
													<span className="text-[length:var(--text-body)] leading-snug">
														{t.name}
													</span>
													<span
														className={`shrink-0 rounded-[var(--radius-sm)] border px-1.5 py-0.5 text-[10px] leading-none ${
															mismatch
																? "border-brick/50 bg-brick/10 text-brick"
																: hasPhoto
																	? "border-moss/40 bg-moss/10 text-moss"
																	: "border-ochre/40 bg-ai text-ochre"
														}`}
													>
														{mismatch ? "实图不符" : hasPhoto ? "有实图" : "缺实图"}
													</span>
												</span>
												<span className="mt-0.5 block text-[length:var(--text-mark)]">
													{t.status === "published" ? "已发布" : "草稿"} ·{" "}
													{LABEL_KIND_LABELS[tax.labelKind]} · {t.defaultSize}
												</span>
											</button>
										</li>
									);
								})}
							</ul>
						</aside>

						{selected &&
						bundle?.template.id === selected.id &&
						selectedTaxonomy &&
						selectedFace &&
						selectedFaceLayout ? (
							<div className="space-y-4 border border-line bg-paper p-5">
								<div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
									<div className="flex flex-wrap items-center gap-2">
										<button
											type="button"
											className="cursor-pointer rounded-[var(--radius-sm)] bg-brick px-3 py-1.5 text-paper disabled:opacity-50"
											disabled={templateBusy}
											onClick={() => void handleSaveBasic()}
										>
											保存
										</button>
										{selected.status !== "published" ? (
											<>
												<button
													type="button"
													className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown disabled:opacity-50"
													disabled={needsSave || Boolean(sampleGuard) || templateBusy}
													onClick={() => void handlePublishCheck()}
												>
													发布检查
												</button>
												<button
													type="button"
													className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-ink disabled:opacity-50"
													disabled={needsSave || Boolean(sampleGuard) || templateBusy}
													onClick={() => void handlePublish()}
												>
													发布到样式库
												</button>
												<button
													type="button"
													className="cursor-pointer rounded-[var(--radius-sm)] border border-brick/40 px-3 py-1.5 text-brick"
													onClick={() => void handleDeleteTemplate()}
												>
													删除草稿
												</button>
											</>
										) : (
											<button
												type="button"
												className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
												onClick={() => void handleUnpublish()}
											>
												下架
											</button>
										)}
										{(needsSave || sampleGuard) && (
											<button
												type="button"
												disabled={templateBusy}
												className="cursor-pointer rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
												onClick={() => void discardTemplateEdits()}
											>
												放弃未保存的编辑
											</button>
										)}
									</div>
									<div className="flex items-center gap-2">
										<span
											className={`rounded-[var(--radius-sm)] border px-2 py-0.5 text-[length:var(--text-mark)] ${
												selected.status === "published"
													? "border-moss/50 bg-moss/10 text-moss"
													: "border-line bg-linen/60 text-brown"
											}`}
										>
											{selected.status === "published" ? "已发布" : "草稿"} · v
											{selected.activeVersion}
										</span>
										{selected.status === "published" ? (
											<Link
												to={`/products/${encodeURIComponent(selected.slug)}`}
												target="_blank"
												rel="noreferrer"
												className="rounded-[var(--radius-sm)] border border-line px-2.5 py-0.5 text-[length:var(--text-mark)] text-ink no-underline hover:border-brick hover:text-brick"
											>
												在前端查看 ↗
											</Link>
										) : null}
									</div>
								</div>

								{(needsSave || sampleGuard) && (
									<p className="text-sm text-ochre">
										{selected.status === "published"
											? "当前已发布空白标有未保存的编辑；点击「保存」后将同步至前台样式库。"
											: "表单有未保存的编辑；请先保存，再检查发布。"}
									</p>
								)}

								<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_430px]">
									{/* 左列：按运营实际录入顺序 01 → 04 */}
									<div className="min-w-0 space-y-4">
										{/* 01 · 实物案例图与 AI 识别 */}
										<BlankLabelSamplePanel
											key={`${selected.id}:${physicalCaseAssetKeyFromSpec(selected.sewingSpec) ?? ""}:${selected.status}`}
											template={selected}
											busy={templateBusy}
											stepLabel="01 · 实物案例图与 AI 识别"
											duplicateFileTemplates={duplicateNamesForSelected}
											onUpload={(file) => void handleUploadPhysicalCase(file)}
											onRemove={() => void handleRemovePhysicalCase()}
											onApply={(patch, guard) => {
												patchSelected(patch);
												setSampleGuards((prev) => ({ ...prev, [selected.id]: guard }));
												setCheckErrors([]);
												setCheckWarnings([]);
											}}
										/>

										{/* 02 · 标种、材质与工艺配置 */}
										<fieldset disabled={templateBusy} className="space-y-3">
											<BlankLabelTaxonomyFields
												selected={selected}
												materialOptions={materialOptions}
												patchSelected={patchSelected}
												stepLabel="02 · 标种、材质与工艺配置"
											/>
											{activeStitchSpec ? (
												<div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line bg-linen/40 px-3 py-2 text-[length:var(--text-meta)] text-brown">
													<div>
														<p className="text-ink">{activeStitchSpec.summary}</p>
														<p className="mt-1 text-[length:var(--text-mark)]">
															建议成品宽{" "}
															{activeStitchSpec.dimensionBounds.finishedWidthMm.min}–
															{activeStitchSpec.dimensionBounds.finishedWidthMm.max}{" "}
															mm · 高{" "}
															{activeStitchSpec.dimensionBounds.finishedHeightMm.min}–
															{activeStitchSpec.dimensionBounds.finishedHeightMm.max}{" "}
															mm
														</p>
													</div>
													<button
														type="button"
														onClick={applyRecommendedDimensions}
														className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-2.5 py-1 text-[length:var(--text-mark)] text-ink hover:border-brick hover:text-brick"
													>
														套用当前标种推荐尺寸
													</button>
												</div>
											) : null}
										</fieldset>

										{/* 03 · 成品尺寸、折缝参数与价格 */}
										<fieldset
											disabled={templateBusy}
											className="grid gap-3 rounded-[var(--radius-sm)] border border-line bg-linen/20 p-4 sm:grid-cols-2"
										>
											<legend className="px-1 text-[length:var(--text-mark)] font-medium text-ochre">
												03 · 成品尺寸、折缝参数与价格
											</legend>
											<label className="block text-[length:var(--text-mark)] text-brown">
												成品宽 (mm)
												<input
													type="number"
													className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
													value={selected.sewingSpec?.finishedWidthMm ?? ""}
													onChange={(e) => {
														const finishedWidthMm = Number(e.target.value) || 0;
														patchSelected({
															sewingSpec: {
																...selected.sewingSpec,
																finishedWidthMm,
															},
															defaultSize: `${finishedWidthMm}×${selected.sewingSpec?.finishedHeightMm ?? 0}mm`,
														});
													}}
												/>
											</label>
											<label className="block text-[length:var(--text-mark)] text-brown">
												成品高 (mm)
												<input
													type="number"
													className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
													value={selected.sewingSpec?.finishedHeightMm ?? ""}
													onChange={(e) => {
														const finishedHeightMm = Number(e.target.value) || 0;
														patchSelected({
															sewingSpec: {
																...selected.sewingSpec,
																finishedHeightMm,
															},
															defaultSize: `${selected.sewingSpec?.finishedWidthMm ?? 0}×${finishedHeightMm}mm`,
														});
													}}
												/>
											</label>
											{blankLabelAdminMillimeterFields(
												selectedTaxonomy.labelKind,
												selectedTaxonomy.wovenFoldMethod,
											).map((field) => (
												<label
													key={field.key}
													className="block text-[length:var(--text-mark)] text-brown"
												>
													{field.label}
													<input
														type="number"
														className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
														value={selected.sewingSpec?.[field.key] ?? ""}
														onChange={(e) =>
															patchSelected({
																sewingSpec: {
																	...selected.sewingSpec,
																	[field.key]: Number(e.target.value) || 0,
																},
															})
														}
													/>
												</label>
											))}
											<p
												role="status"
												data-admin-printable-status=""
												className={`rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[length:var(--text-mark)] sm:col-span-2 ${
													selectedFaceLayout.printable
														? "border-moss/40 bg-moss/10 text-moss"
														: "border-brick/40 bg-paper text-brick"
												}`}
											>
												{selectedFaceLayout.printable
													? `✓ 当前正面可印区：${Number(selectedFaceLayout.region.w.toFixed(1))} × ${Number(selectedFaceLayout.region.h.toFixed(1))} mm`
													: `⚠ ${selectedFaceLayout.reason ?? "正面可印区不足，请调整尺寸或折缝"}`}
											</p>
											<label className="block text-[length:var(--text-mark)] text-brown">
												MOQ
												<input
													type="number"
													min={1}
													className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
													value={selected.moq}
													onChange={(e) =>
														patchSelected({
															moq: Number(e.target.value) || 0,
														})
													}
												/>
											</label>
											<label className="block text-[length:var(--text-mark)] text-brown">
												参考单价（美分）
												<input
													type="number"
													className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
													value={selected.referencePriceCents}
													onChange={(e) =>
														patchSelected({
															referencePriceCents: Number(e.target.value) || 0,
														})
													}
												/>
												<span className="mt-0.5 block text-[length:var(--text-mark)] text-brown/85">
													≈ {formatReferencePrice(selected.referencePriceCents)}
												</span>
											</label>
										</fieldset>

										{/* 04 · 基础信息与样卡展示 */}
										<fieldset
											disabled={templateBusy}
											className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-linen/20 p-4"
										>
											<legend className="px-1 text-[length:var(--text-mark)] font-medium text-ochre">
												04 · 基础信息与样卡展示
											</legend>
											<div className="grid gap-3 sm:grid-cols-2">
												<label className="block text-[length:var(--text-mark)] text-brown">
													名称
													<input
														className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
														value={selected.name}
														onChange={(e) =>
															patchSelected({ name: e.target.value })
														}
													/>
												</label>
												<label className="block text-[length:var(--text-mark)] text-brown">
													Slug
													<input
														className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
														value={selected.slug}
														onChange={(e) =>
															patchSelected({ slug: e.target.value })
														}
													/>
												</label>
												<label className="block text-[length:var(--text-mark)] text-brown">
													样卡品牌字
													<input
														className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
														value={selected.preview?.brandMark ?? ""}
														onChange={(e) =>
															patchSelected({
																preview: {
																	...selected.preview,
																	brandMark: e.target.value,
																},
															})
														}
														placeholder="样卡与画板默认显示的品牌文字"
													/>
												</label>
												<label className="block text-[length:var(--text-mark)] text-brown">
													样卡副标
													<input
														className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
														value={selected.preview?.subtitle ?? ""}
														onChange={(e) =>
															patchSelected({
																preview: {
																	...selected.preview,
																	subtitle: e.target.value,
																},
															})
														}
														placeholder="如 DOUBLE-END MAIN / EST. 2026"
													/>
												</label>
											</div>

											<div>
												<p className="mb-1 text-[length:var(--text-mark)] text-brown">
													底色风格（同步至样式库样卡、详情页与进入画板的初始底色）
												</p>
												<div className="flex flex-wrap gap-2">
													{STYLE_TONE_OPTIONS.map((opt) => {
														const active = selected.preview?.tone === opt.id;
														return (
															<button
																key={opt.id}
																type="button"
																aria-pressed={active}
																onClick={() =>
																	patchSelected({
																		preview: {
																			...selected.preview,
																			tone: opt.id,
																		},
																	})
																}
																className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[length:var(--text-mark)] ${
																	active
																		? "border-brick bg-brick/10 text-ink ring-1 ring-brick"
																		: "border-line bg-paper text-brown hover:border-brown"
																}`}
															>
																<span
																	className="h-3.5 w-3.5 rounded-sm border border-line"
																	style={{ backgroundColor: opt.baseColor }}
																/>
																{opt.label}
															</button>
														);
													})}
												</div>
											</div>

											<div className="grid gap-3 sm:grid-cols-2">
												<fieldset>
													<legend className="text-[length:var(--text-mark)] text-brown">
														风格
													</legend>
													<div className="mt-1 flex flex-wrap gap-1.5">
														{STYLE_TAG_OPTIONS.map((tag) => {
															const active = selected.styleTags.includes(tag.id);
															return (
																<button
																	key={tag.id}
																	type="button"
																	aria-pressed={active}
																	className={
																		active
																			? "cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-ink px-2 py-1 text-[length:var(--text-mark)] text-paper"
																			: "cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-1 text-[length:var(--text-mark)] text-brown"
																	}
																	onClick={() => {
																		const next = active
																			? selected.styleTags.filter((id) => id !== tag.id)
																			: [...selected.styleTags, tag.id];
																		patchSelected({
																			styleTags: next.length ? next : [tag.id],
																		});
																	}}
																>
																	{tag.label}
																</button>
															);
														})}
													</div>
												</fieldset>
												<fieldset>
													<legend className="text-[length:var(--text-mark)] text-brown">
														适用服装
													</legend>
													<div className="mt-1 flex flex-wrap gap-1.5">
														{GARMENT_TYPE_OPTIONS.map((garment) => {
															const active = selected.garmentTypes.includes(garment.id);
															return (
																<button
																	key={garment.id}
																	type="button"
																	aria-pressed={active}
																	className={
																		active
																			? "cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-ink px-2 py-1 text-[length:var(--text-mark)] text-paper"
																			: "cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-1 text-[length:var(--text-mark)] text-brown"
																	}
																	onClick={() => {
																		const next = active
																			? selected.garmentTypes.filter(
																					(id) => id !== garment.id,
																				)
																			: [...selected.garmentTypes, garment.id];
																		patchSelected({
																			garmentTypes: next.length ? next : [garment.id],
																		});
																	}}
																>
																	{garment.label}
																</button>
															);
														})}
													</div>
												</fieldset>
											</div>

											<label className="inline-flex cursor-pointer items-center gap-2 text-[length:var(--text-mark)] text-brown">
												<input
													type="checkbox"
													checked={Boolean(selected.supportsSuite)}
													onChange={(e) =>
														patchSelected({ supportsSuite: e.target.checked })
													}
													className="accent-brick"
												/>
												<span>支持加入品牌套装</span>
											</label>
										</fieldset>
									</div>

									{/* 右列：桌面端吸顶实时同步预览 */}
									<aside className="space-y-3 rounded-[var(--radius-sm)] border border-line bg-linen/20 p-4 xl:sticky xl:top-4 xl:self-start">
										<div className="flex flex-wrap items-center justify-between gap-2">
											<p className="text-[length:var(--text-mark)] font-medium text-ochre">
												实时同步预览
											</p>
											<div className="flex rounded-[var(--radius-sm)] border border-line bg-paper p-0.5 text-[length:var(--text-mark)]">
												{(
													[
														["sewn", "实缝效果"],
														["spec", "规格线稿"],
														["card", "列表样卡"],
													] as const
												).map(([id, label]) => (
													<button
														key={id}
														type="button"
														aria-pressed={previewTab === id}
														onClick={() => setPreviewTab(id)}
														className={`cursor-pointer rounded-[var(--radius-sm)] px-2.5 py-1 transition-colors ${
															previewTab === id
																? "bg-brick text-paper"
																: "text-brown hover:text-ink"
														}`}
													>
														{label}
													</button>
												))}
											</div>
										</div>
										{previewTab === "sewn" ? (
											<BlankLabelSewnPreview
												template={selected}
												materialTextureUrl={selectedTextureUrl}
											/>
										) : previewTab === "spec" ? (
											<BlankLabelSpecPreview template={selected} />
										) : (
											<div className="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-paper">
												<SwatchPreview
													preview={{
														...selected.preview,
														brandMark: selected.preview?.brandMark || selected.name,
													}}
													face={selectedFace}
													kind={selected.materialType}
													badge={LABEL_KIND_LABELS[selectedTaxonomy.labelKind]}
													materialTextureUrl={selectedTextureUrl}
													fixMethod={selectedTaxonomy.fixMethod}
													sizeLabel={selected.defaultSize}
													dimensionsMm={{
														widthMm: selected.sewingSpec?.finishedWidthMm ?? 0,
														heightMm: selected.sewingSpec?.finishedHeightMm ?? 0,
													}}
												/>
												<div className="space-y-1 p-3 text-[length:var(--text-meta)] text-brown">
													<p className="font-display text-base text-ink">
														{selected.name}
													</p>
													<p>
														{selected.defaultMaterial || "未选材质"} ·{" "}
														{selected.defaultSize}
													</p>
													<p className="flex items-baseline justify-between border-t border-line pt-2 text-[length:var(--text-mark)]">
														<span>起订 {selected.moq} pcs</span>
														<span className="font-display text-sm text-ink">
															{formatReferencePrice(selected.referencePriceCents)}
														</span>
													</p>
												</div>
											</div>
										)}
										<p className="rounded-[var(--radius-sm)] border border-line bg-paper px-3 py-2 text-[length:var(--text-mark)] text-brown">
											前台客户将严格按此尺寸、折法与固定方式生产，仅编辑标面图文与底色。
										</p>
									</aside>
								</div>
							</div>
						) : (
							<div className="border border-line bg-paper p-6 text-brown">
								选择左侧空白标进行编辑。
							</div>
						)}
					</div>
				</>
			)}
		</section>
	);
}