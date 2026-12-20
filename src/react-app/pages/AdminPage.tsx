import { useCallback, useEffect, useMemo, useState } from "react";
import type { MaterialType } from "../../shared/catalog";
import type { ProductTemplateRecord } from "../../shared/template-admin";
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
	addTemplatePreset,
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
	patchAdminTemplatePreset,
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
	const [authRequired, setAuthRequired] = useState<boolean | null>(null);
	const [authConfigured, setAuthConfigured] = useState<boolean | null>(null);
	const [authEnv, setAuthEnv] = useState<string>("development");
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
		void fetchAdminAuthStatus().then((status) => {
			if (cancelled) return;
			setAuthRequired(status.required);
			setAuthConfigured(status.configured);
			setAuthEnv(status.env);
		});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (authRequired === null) return;
		if (authRequired && !adminToken) return;
		void loadAdmin();
	}, [authRequired, adminToken, loadAdmin]);

	useEffect(() => {
		if (section !== "templates") return;
		if (authRequired && !adminToken) return;
		void listAdminMaterials().then((res) =>
			setMaterialOptions(res.materials.map((m) => ({ id: m.id, name: m.name }))),
		);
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
	}, [section, authRequired, adminToken]);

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
			const sizeLabel =
				sewing?.finishedWidthMm && sewing?.finishedHeightMm
					? `${sewing.finishedWidthMm}×${sewing.finishedHeightMm}mm`
					: selected.defaultSize;
			const sewPlacement =
				sewing?.sewPlacement?.trim() || selected.defaultSewPlacement;
			const { template } = await updateAdminTemplate(selected.id, {
				name: selected.name,
				slug: selected.slug,
				materialType: selected.materialType,
				materialId: selected.materialId,
				defaultMaterial: selected.defaultMaterial,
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

	async function handleAddPreset() {
		if (!selected) return;
		const name = window.prompt("参数方案名称");
		if (!name?.trim()) return;
		setMessage(null);
		try {
			await addTemplatePreset(selected.id, {
				name: name.trim(),
				kind: "recommended",
				itemParams: {
					foldMethod: selected.defaultFold,
					sewPlacement: selected.defaultSewPlacement,
					material: selected.defaultMaterial,
				},
				displaySize: selected.defaultSize,
				displayMaterial: selected.defaultMaterial,
			});
			await loadBundle(selected.id);
			setMessage("已添加参数方案");
		} catch (err: unknown) {
			setMessage(explainAdminError(err instanceof Error ? err.message : "preset_failed"));
		}
	}

	function patchSelected(partial: Partial<ProductTemplateRecord>) {
		if (!selected) return;
		setTemplates((prev) =>
			prev.map((t) => (t.id === selected.id ? { ...t, ...partial } : t)),
		);
	}

	if (authRequired === null) {
		return (
			<p className="border border-dashed border-line bg-paper p-6 text-brown">
				检查后台访问策略…
			</p>
		);
	}

	if (authRequired && authConfigured === false) {
		return (
			<section className="mx-auto max-w-lg space-y-4">
				<h1 className="font-display text-2xl text-ink">后台管理</h1>
				<p className="border border-brick/40 bg-paper px-4 py-3 text-[length:var(--text-body)] text-brick">
					当前为 <strong>{authEnv}</strong> 环境，但 Worker 未配置{" "}
					<code>ADMIN_TOKEN</code> 密钥。所有后台 API（含读写）已拒绝，无法通过浏览器改数据。
				</p>
				<p className="text-[length:var(--text-body)] text-brown">
					请在 Cloudflare 为该 Worker 设置密钥后重新打开本页（口令不要写入仓库或提交到聊天）：
				</p>
				<pre className="overflow-x-auto border border-line bg-linen/40 p-3 text-[length:var(--text-meta)] text-ink">
					{`# 示例（在本地终端，勿把口令贴到聊天）\nnpx wrangler secret put ADMIN_TOKEN --env production\n# 或 staging：--env staging`}
				</pre>
			</section>
		);
	}

	if (authRequired && !adminToken) {
		return (
			<section className="mx-auto max-w-md space-y-4">
				<h1 className="font-display text-2xl text-ink">后台管理</h1>
				<p className="text-[length:var(--text-body)] text-brown">
					请输入 Cloudflare 上为该环境配置的 <code>ADMIN_TOKEN</code>{" "}
					管理口令以继续（仅保存在本浏览器会话）。
				</p>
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
			{!authRequired ? (
				<p className="rounded-[var(--radius-sm)] border border-ochre/50 bg-ai px-3 py-2 text-[length:var(--text-meta)] text-brown">
					当前环境未配置 <code>ADMIN_TOKEN</code>，后台接口未启用口令校验（仅限本地开发）。
				</p>
			) : null}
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
							<button
								type="button"
								className="rounded-[var(--radius-sm)] border border-line px-3 py-1.5 text-brown"
								onClick={() => void handleAddPreset()}
							>
								添加参数方案
							</button>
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
							<label className="block text-[length:var(--text-mark)] text-brown">
								材料名称（展示）
								<input
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									value={selected.defaultMaterial}
									onChange={(e) =>
										patchSelected({
											defaultMaterial: e.target.value,
										})
									}
								/>
							</label>
							<label className="block text-[length:var(--text-mark)] text-brown">
								默认尺寸
								<input
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									value={selected.defaultSize}
									onChange={(e) =>
										patchSelected({ defaultSize: e.target.value })
									}
								/>
							</label>
							<label className="block text-[length:var(--text-mark)] text-brown sm:col-span-2">
								夹缝 / 工艺备注（可选，工厂补充）
								<input
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									value={selected.defaultSewPlacement}
									onChange={(e) =>
										patchSelected({
											defaultSewPlacement: e.target.value,
											sewingSpec: {
												...selected.sewingSpec,
												sewPlacement: e.target.value,
											},
										})
									}
								/>
							</label>
							<label className="block text-[length:var(--text-mark)] text-brown">
								Size Pip (mm)
								<input
									type="number"
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									value={selected.sewingSpec?.sizePipMm ?? ""}
									onChange={(e) =>
										patchSelected({
											sewingSpec: {
												...selected.sewingSpec,
												sizePipMm: Number(e.target.value) || 0,
											},
										})
									}
								/>
							</label>
							<label className="block text-[length:var(--text-mark)] text-brown">
								Seam Allowance (mm)
								<input
									type="number"
									className="mt-0.5 w-full border border-line bg-paper px-2 py-1 text-ink"
									value={selected.sewingSpec?.seamAllowanceMm ?? ""}
									onChange={(e) =>
										patchSelected({
											sewingSpec: {
												...selected.sewingSpec,
												seamAllowanceMm: Number(e.target.value) || 0,
											},
										})
									}
								/>
							</label>
						</fieldset>

						<div>
							<h2 className="font-display text-lg text-ink">
								参数方案（{bundle.presets.length}）
							</h2>
							<ul className="mt-2 space-y-2 text-[length:var(--text-body)] text-brown">
								{bundle.presets.map((p) => (
									<li
										key={p.id}
										className="flex flex-wrap items-center gap-2 border border-line px-2 py-1.5"
									>
										<input
											className="min-w-[8rem] flex-1 border border-line px-1 py-0.5 text-ink"
											defaultValue={p.name}
											onBlur={(e) => {
												const name = e.target.value.trim();
												if (!name || name === p.name || !selected) return;
												void patchAdminTemplatePreset(selected.id, p.id, {
													name,
												}).then(() => loadBundle(selected.id));
											}}
										/>
										<span className="text-[length:var(--text-mark)]">
											{p.isDefault ? "默认" : ""}
										</span>
										<input
											className="w-28 border border-line px-1 py-0.5"
											placeholder="展示尺寸"
											defaultValue={p.displaySize ?? ""}
											onBlur={(e) => {
												const displaySize = e.target.value.trim();
												if (displaySize === (p.displaySize ?? "") || !selected)
													return;
												void patchAdminTemplatePreset(selected.id, p.id, {
													displaySize: displaySize || undefined,
												}).then(() => loadBundle(selected.id));
											}}
										/>
									</li>
								))}
							</ul>
						</div>

						<div>
							<h2 className="font-display text-lg text-ink">
								关联物料（{bundle.relations.length}）
							</h2>
							<ul className="mt-2 space-y-1 text-[length:var(--text-body)] text-brown">
								{bundle.relations.map((r) => (
									<li key={r.id} className="border border-line px-2 py-1">
										{r.materialType} → {r.relatedTemplateId}
										{r.reason ? ` · ${r.reason}` : ""}
									</li>
								))}
							</ul>
							<p className="mt-1 text-[length:var(--text-mark)] text-brown">
								发布后详情页「推荐物料」从此配置渲染；洗水标 / 主唛 / 码标为
								MVP 正式物料，吊牌为占位。
							</p>
						</div>

						{bundle.schema ? (
							<div>
								<h2 className="font-display text-lg text-ink">
									结构化参数 · {bundle.schema.label}
								</h2>
								<p className="text-[length:var(--text-meta)] text-brown">
									字段由代码缝制类型定义（只读）；空白标通过默认参数与方案锁定工艺能力
								</p>
							</div>
						) : null}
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