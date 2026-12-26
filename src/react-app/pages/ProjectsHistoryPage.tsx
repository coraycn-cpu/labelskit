import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ProjectListEntry } from "../../shared/design";
import { projectStatusLabel } from "../../shared/project-status";
import { getMyProjectIds } from "../lib/my-projects";
import {
	copyProject,
	explainProjectError,
	listProjects,
	patchDesignItemParams,
} from "../lib/projects-api";

const ORIGIN_LABEL: Record<string, string> = {
	template: "空白标",
	suite: "套装",
	custom: "自定义",
	upload: "上传",
	duplicated: "复购副本",
};

export function ProjectsHistoryPage() {
	const navigate = useNavigate();
	const [projects, setProjects] = useState<ProjectListEntry[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [copyingId, setCopyingId] = useState<string | null>(null);
	const [lookupId, setLookupId] = useState("");
	const [styleCode, setStyleCode] = useState("");
	const [composition, setComposition] = useState("");
	const [sizeLabel, setSizeLabel] = useState("");
	const [quantity, setQuantity] = useState("");

	useEffect(() => {
		let cancelled = false;
		const ids = getMyProjectIds();
		listProjects(ids)
			.then((data) => {
				if (!cancelled) setProjects(data.projects);
			})
			.catch((e) => {
				if (!cancelled) {
					setError(
						explainProjectError(
							e instanceof Error ? e.message : "load_failed",
						),
					);
				}
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	async function duplicate(project: ProjectListEntry) {
		setCopyingId(project.id);
		setError(null);
		try {
			const trimmedComp = composition.trim();
			const trimmedSize = sizeLabel.trim();
			const trimmedStyle = styleCode.trim();
			const parsedQty = Math.floor(Number(quantity.trim()));
			const hasQty =
				quantity.trim() !== "" &&
				Number.isFinite(parsedQty) &&
				parsedQty > 0;
			const contentPatch =
				trimmedComp || trimmedSize
					? {
							...(trimmedComp
								? {
										composition: trimmedComp,
										careCompositionEntered: true as const,
									}
								: {}),
							...(trimmedSize ? { sizeLabel: trimmedSize } : {}),
						}
					: undefined;
			const bundle = await copyProject(project.id, {
				projectContext: trimmedStyle
					? { styleCode: trimmedStyle }
					: undefined,
				...(hasQty ? { paramsPatch: { quantity: parsedQty } } : {}),
				...(contentPatch ? { contentPatch } : {}),
			});
			await Promise.all(
				bundle.items.map((item) =>
					patchDesignItemParams(bundle.project.id, item.id, {
						paramConfirmations: {
							material: true,
							dimensions: true,
							process: true,
							sewPlacement: true,
						},
					}),
				),
			);
			void navigate(
				`/canvas?projectId=${encodeURIComponent(bundle.project.id)}`,
			);
		} catch (e) {
			setError(
				explainProjectError(
					e instanceof Error ? e.message : "copy_failed",
				),
			);
		} finally {
			setCopyingId(null);
		}
	}

	const trimmedLookup = lookupId.trim();

	return (
		<section className="mx-auto max-w-3xl space-y-6">
			<div>
				<p className="text-[length:var(--text-meta)] text-ochre">历史项目</p>
				<h1 className="font-display text-[length:var(--text-hero)]">复购与复制</h1>
				<p className="mt-2 text-[length:var(--text-body)] text-brown">
					仅展示本机创建或打开过的设计项目。复制后将生成新项目，原项目保持不变，报价与工单会重新计算。
				</p>
			</div>

			<div className="flex flex-wrap items-end gap-2 rounded-[var(--radius-sm)] border border-line bg-paper p-4">
				<label className="min-w-[14rem] flex-1 block">
					<span className="text-[length:var(--text-mark)] text-brown">
						按项目单号查找（换设备时使用）
					</span>
					<input
						data-project-lookup-input=""
						className="mt-1 w-full border border-line bg-paper px-2.5 py-1.5 text-[length:var(--text-meta)] text-ink outline-none focus:border-brick"
						value={lookupId}
						onChange={(e) => setLookupId(e.target.value)}
						placeholder="粘贴完整的项目单号"
					/>
				</label>
				<button
					type="button"
					disabled={!trimmedLookup}
					onClick={() =>
						void navigate(`/proof/${encodeURIComponent(trimmedLookup)}`)
					}
					className="cursor-pointer rounded-[var(--radius-sm)] border border-brown px-3 py-1.5 text-[length:var(--text-meta)] text-brown hover:border-brick hover:text-brick disabled:cursor-not-allowed disabled:opacity-40"
				>
					打开确认单
				</button>
				<button
					type="button"
					disabled={!trimmedLookup}
					onClick={() =>
						void navigate(`/canvas?projectId=${encodeURIComponent(trimmedLookup)}`)
					}
					className="cursor-pointer rounded-[var(--radius-sm)] border border-ink bg-paper px-3 py-1.5 text-[length:var(--text-meta)] text-ink hover:border-brick hover:text-brick disabled:cursor-not-allowed disabled:opacity-40"
				>
					进画板
				</button>
			</div>

			<div className="rounded-[var(--radius-sm)] border border-line bg-linen/20 p-4 space-y-3">
				<p className="text-[length:var(--text-mark)] text-ink">复制时批量修改（可选）</p>
				<div className="grid gap-3 sm:grid-cols-2">
					<label className="block">
						<span className="text-brown">新款号</span>
						<input
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1"
							value={styleCode}
							onChange={(e) => setStyleCode(e.target.value)}
							placeholder="SS26-TEE-01"
						/>
					</label>
					<label className="block">
						<span className="text-brown">数量（全部物料）</span>
						<input
							type="number"
							min={1}
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1"
							value={quantity}
							onChange={(e) => setQuantity(e.target.value)}
							placeholder="留空则沿用原项目数量"
						/>
					</label>
					<label className="block sm:col-span-2">
						<span className="text-brown">成分</span>
						<input
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1"
							value={composition}
							onChange={(e) => setComposition(e.target.value)}
							placeholder="留空则沿用原项目成分"
						/>
					</label>
					<label className="block sm:col-span-2">
						<span className="text-brown">尺码</span>
						<input
							className="mt-0.5 w-full border border-line bg-paper px-2 py-1"
							value={sizeLabel}
							onChange={(e) => setSizeLabel(e.target.value)}
							placeholder="留空则沿用原项目尺码"
						/>
					</label>
				</div>
			</div>

			{loading ? <p className="text-brown">加载中…</p> : null}
			{error ? <p className="text-brick">{error}</p> : null}

			<ul className="divide-y divide-line border border-line">
				{projects.length === 0 && !loading ? (
					<li className="p-4 text-brown">
						本机暂无项目记录。可从
						<Link to="/styles" className="mx-1 underline">
							样式库
						</Link>
						或
						<Link to="/custom" className="mx-1 underline">
							自定义开始
						</Link>
						创建第一个设计项目，或用上方单号查找已有项目。
					</li>
				) : null}
				{projects.map((p) => (
					<li
						key={p.id}
						className="flex flex-wrap items-center gap-3 p-4 text-[length:var(--text-body)]"
					>
						<div className="min-w-0 flex-1">
							<p className="flex flex-wrap items-center gap-2 font-medium text-ink">
								{p.brandName ? (
									<span className="rounded-[var(--radius-sm)] border border-line bg-linen/50 px-1.5 py-0.5 text-[length:var(--text-meta)] font-medium text-ink">
										{p.brandName}
									</span>
								) : null}
								<span>{p.name}</span>
							</p>
							<p className="text-[length:var(--text-meta)] text-brown">
								{p.itemCount} 物料 · {projectStatusLabel(p.status)} ·{" "}
								{ORIGIN_LABEL[p.entryOrigin ?? "template"] ?? "模板"}
								{p.styleCode ? ` · 款号 ${p.styleCode}` : ""} ·{" "}
								{new Date(p.updatedAt).toLocaleString("zh-CN", {
									timeZone: "Asia/Shanghai",
								})}
							</p>
							{p.orderMode || p.customerNote ? (
								<div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[length:var(--text-mark)]">
									{p.orderMode ? (
										<span className="rounded-[var(--radius-sm)] border border-line bg-linen/60 px-2 py-0.5 text-ink">
											{p.orderMode === "bulk_direct" ? "直接大货" : "先打样"}
										</span>
									) : null}
									{p.customerNote ? (
										<span className="rounded-[var(--radius-sm)] border border-line bg-paper px-2 py-0.5 text-brown">
											备注：{p.customerNote}
										</span>
									) : null}
								</div>
							) : null}
						</div>
						<Link
							to={`/proof/${encodeURIComponent(p.id)}`}
							className="rounded-[var(--radius-sm)] border border-brown px-3 py-1 text-brown no-underline hover:border-brick hover:text-brick"
						>
							确认单
						</Link>
						<Link
							to={`/canvas?projectId=${encodeURIComponent(p.id)}`}
							className="rounded-[var(--radius-sm)] border border-line px-3 py-1 text-ink no-underline"
						>
							打开
						</Link>
						<button
							type="button"
							disabled={copyingId === p.id}
							className="rounded-[var(--radius-sm)] border border-ink bg-paper px-3 py-1 text-ink disabled:opacity-50"
							onClick={() => void duplicate(p)}
						>
							{copyingId === p.id ? "复制中…" : "复制复购"}
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}