import { useCallback, useEffect, useMemo, useState } from "react";
import {
	GARMENT_TYPE_OPTIONS,
	STYLE_TAG_OPTIONS,
	type MaterialType,
} from "../../shared/catalog";
import type { ProductTemplateRecord } from "../../shared/template-admin";
import {
	blankLabelAdminMillimeterFields,
	resolveWovenTaxonomyFromSpec,
} from "../../shared/sewing-spec";
import { INSTALL_PLACEMENT_LABELS } from "../../shared/woven-taxonomy";
import { BlankLabelDesignPreview } from "../components/admin/BlankLabelDesignPreview";
import { BlankLabelSpecPreview } from "../components/admin/BlankLabelSpecPreview";
import { MaterialsPanel } from "../components/admin/MaterialsPanel";
import { RetailGoodsPanel } from "../components/admin/RetailGoodsPanel";
import { SuitesPanel } from "../components/admin/SuitesPanel";
import { WorkOrdersPanel } from "../components/admin/WorkOrdersPanel";
import {
	BLANK_LABEL_ADMIN_SECTION,
	BLANK_LABEL_CREATE_LABEL,
	BLANK_LABEL_LIST_TITLE,
	BLANK_LABEL_PHYSICAL_CASE_SLOT,
	physicalCaseAssetKeyFromSpec,
} from "../../shared/blank-label";
import type { SampleDraftGuard } from "../../shared/sample-analysis";
import {
	bootstrapAdminSeed,
	clearAdminToken,
	createAdminTemplate,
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
	| "work-orders";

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
	const [stitchTypeSpecs, setStitchTypeSpecs] = useState<
		Partial<Record<MaterialType, ProductTypeSpec>>
	>({});
	const [materialOptions, setMaterialOptions] = useState<
		{ id: string; name: string }[]
	>([]);
	const [templateBusyId, setTemplateBusyId] = useState<string | null>(null);
	const [sampleGuards, setSampleGuards] = useState<Partial<Record<string, SampleDraftGuard>>>({});

	const refreshList = useCallback(async () => {
		const { templates: list } = await listAdminTemplates();
		setTemplates(list);
		return list;
	}, []);

	const loadBundle = useCallback(async (id: string) => {
		const data = await fetchAdminTemplate(id);
		setBundle(data);
		setSelectedId(id);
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
			setMaterialOptions(
				mats.map((m) => ({ id: m.id, name: m.name })),
			);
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
			.then((res) => setMaterialOptions(res.materials.map((m) => ({ id: m.id, name: m.name }))))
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
			setTemplates((prev) => prev.map((current) =>
				current.id !== template.id ? current : {
					...current,
					updatedAt: template.updatedAt,
					sewingSpec: {
						...current.sewingSpec,
						diagramAssetKeys: {
							...current.sewingSpec.diagramAssetKeys,
							[BLANK_LABEL_PHYSICAL_CASE_SLOT]: physicalCaseAssetKeyFromSpec(template.sewingSpec)!,
						},
					},
				},
			));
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
				preview: { ...selected.preview, brandMark },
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

	async function handleCreate() {
		const name = window.prompt("新空白标名称");
		if (!name?.trim()) return;
		setMessage(null);
		try {
			const { template } = await createAdminTemplate({
				name: name.trim(),
				materialType: "double_end_main_label",
				materialId: "mat-damask-woven",
				defaultMaterial: "Damask缎纹织唛",
			});
			await refreshList();
			await loadBundle(template.id);
			setMessage("已创建草稿空白标");
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "create_failed"));
		}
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

	return (
		<section className="space-y-4">
			<p className="text-[length:var(--text-meta)] text-ochre">
				后台 · 材料 · 空白标 · 套装 · 常规商品 · 工单/订单
			</p>
			<div className="flex flex-wrap gap-2">
				{(
					[
						["materials", "材料"],
						["templates", BLANK_LABEL_ADMIN_SECTION],
						["suites", "品牌套装"],
						["retail-goods", "常规商品"],
						["work-orders", "工单/订单"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						className={`rounded-[var(--radius-sm)] border px-3 py-1.5 text-[length:var(--text-body)] ${
							section === id
								? "border-brick bg-brick text-paper"
								: "border-line text-brown"
						}`}
						onClick={() => setSection(id)}
					>
						{label}
					</button>
				))}
			</div>
			{section === "materials" ? (
				<MaterialsPanel />
			) : section === "suites" ? (
				<SuitesPanel />
			) : section === "retail-goods" ? (
				<RetailGoodsPanel />
			) : section === "work-orders" ? (
				<WorkOrdersPanel />
			) : (
				<>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<h1 className="font-display text-[length:var(--text-hero)]">
					{BLANK_LABEL_ADMIN_SECTION}
				</h1>
				<button
					type="button"
					className="rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
					onClick={() => void handleCreate()}
				>
					{BLANK_LABEL_CREATE_LABEL}
				</button>
			</div>
			<p className="text-[length:var(--text-meta)] text-brown">
				新建一件空白标：选四类缝法之一、名称、材料、长×宽、折位/车缝位与实物案例图；发布后在样式库展示，前台不再单独选模板。
			</p>

			{loading ? (
				<p className="border border-dashed border-line bg-paper p-4 text-brown">
					加载后台数据…
				</p>
			) : null}

			{message ? (
				<p className="border border-line bg-ai px-3 py-2 text-[length:var(--text-body)] text-brown">
					{message}
				</p>
			) : null}

			{checkErrors.length ? (
				<ul className="border border-brick/40 bg-paper px-3 py-2 text-brick text-[length:var(--text-meta)]">
					{checkErrors.map((e) => (
						<li key={e}>{e}</li>
					))}
				</ul>
			) : null}
			{checkWarnings.length ? (
				<ul className="border border-ochre/40 bg-ai px-3 py-2 text-brown text-[length:var(--text-meta)]">
					{checkWarnings.map((w) => (
						<li key={w}>警告：{w}</li>
					))}
				</ul>
			) : null}

			<div className="grid gap-4 lg:grid-cols-[240px_1fr]">
				<aside className="border border-line bg-paper p-3">
					<p className="mb-2 text-[length:var(--text-mark)] text-brown">
						{BLANK_LABEL_LIST_TITLE}
					</p>
					<ul className="max-h-[28rem] space-y-1 overflow-auto">
						{templates.map((t) => (
							<li key={t.id}>
								<button
									type="button"
									className={
										selectedId === t.id
											? "w-full text-left rounded-[var(--radius-sm)] bg-moss/20 px-2 py-1.5 text-ink"
											: "w-full text-left rounded-[var(--radius-sm)] px-2 py-1.5 text-brown hover:bg-ai"
									}
									onClick={() => void loadBundle(t.id)}
								>
									<span className="block text-[length:var(--text-body)]">
										{t.name}
									</span>
									<span className="text-[length:var(--text-mark)]">
										{t.status === "published" ? "已发布" : "草稿"} · v
										{t.activeVersion}
									</span>
								</button>
							</li>
						))}
					</ul>
				</aside>

				{selected && bundle?.template.id === selected.id ? (
					<div className="space-y-4 border border-line bg-paper p-5">
						<div className="flex flex-wrap gap-2">
							<button
								type="button"
								className="rounded-[var(--radius-sm)] bg-brick px-3 py-1.5 text-paper disabled:opacity-50"
								disabled={templateBusy}
								onClick={() => void handleSaveBasic()}
							>
								保存
							</button>
							{selected.status !== "published" ? (
								<>
									<button
										type="button"
										className="rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown disabled:opacity-50"
										disabled={needsSave || Boolean(sampleGuard) || templateBusy}
										onClick={() => void handlePublishCheck()}
									>
										发布检查
									</button>
									<button
										type="button"
										className="rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-ink disabled:opacity-50"
										disabled={needsSave || Boolean(sampleGuard) || templateBusy}
										onClick={() => void handlePublish()}
									>
										发布到样式库
									</button>
									<button
										type="button"
										className="rounded-[var(--radius-sm)] border border-brick/40 px-3 py-1.5 text-brick"
										onClick={() => void handleDeleteTemplate()}
									>
										删除草稿
									</button>
								</>
							) : (
								<button
									type="button"
									className="rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
									onClick={() => void handleUnpublish()}
								>
									下架
								</button>
							)}
							{(needsSave || sampleGuard) && (
								<button type="button" disabled={templateBusy}
									className="rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
									onClick={() => void discardTemplateEdits()}>
									放弃未保存的编辑
								</button>
							)}
						</div>
						{selected.status === "draft" && (needsSave || sampleGuard) && (
							<p className="text-sm text-brown">表单有未保存的编辑；请先保存，再检查发布。</p>
						)}

						<BlankLabelSamplePanel
							key={`${selected.id}:${physicalCaseAssetKeyFromSpec(selected.sewingSpec) ?? ""}:${selected.status}`}
							template={selected}
							busy={templateBusy}
							onUpload={(file) => void handleUploadPhysicalCase(file)}
							onApply={(patch, guard) => {
								patchSelected(patch);
								setSampleGuards((prev) => ({ ...prev, [selected.id]: guard }));
								setCheckErrors([]);
								setCheckWarnings([]);
							}}
						/>

						<fieldset disabled={templateBusy} className="grid gap-3 sm:grid-cols-2">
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
							<BlankLabelTaxonomyFields
								selected={selected}
								materialOptions={materialOptions}
								patchSelected={patchSelected}
							/>
							{activeStitchSpec ? (
								<div className="sm:col-span-2 rounded-[var(--radius-sm)] border border-line bg-linen/40 px-3 py-2 text-[length:var(--text-meta)] text-brown">
									<p className="text-ink">{activeStitchSpec.summary}</p>
									<p className="mt-1 text-[length:var(--text-mark)]">
										成品宽{" "}
										{activeStitchSpec.dimensionBounds.finishedWidthMm.min}–
										{activeStitchSpec.dimensionBounds.finishedWidthMm.max}{" "}
										mm · 高{" "}
										{activeStitchSpec.dimensionBounds.finishedHeightMm.min}–
										{activeStitchSpec.dimensionBounds.finishedHeightMm.max}{" "}
										mm（画板路由仍按缝制类型上限，只读）
									</p>
								</div>
							) : null}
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
							</label>
							{blankLabelAdminMillimeterFields(
								resolveWovenTaxonomyFromSpec(
									selected.materialType,
									selected.sewingSpec,
								).labelKind,
								resolveWovenTaxonomyFromSpec(
									selected.materialType,
									selected.sewingSpec,
								).wovenFoldMethod,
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
							<BlankLabelSpecPreview template={selected} />
							<BlankLabelDesignPreview template={selected} />
							<fieldset className="sm:col-span-2">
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
														? "rounded-[var(--radius-sm)] border border-ink bg-ink px-2 py-1 text-[length:var(--text-mark)] text-paper"
														: "rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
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
							<fieldset className="sm:col-span-2">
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
														? "rounded-[var(--radius-sm)] border border-ink bg-ink px-2 py-1 text-[length:var(--text-mark)] text-paper"
														: "rounded-[var(--radius-sm)] border border-line px-2 py-1 text-[length:var(--text-mark)] text-brown"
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
						</fieldset>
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