import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PRODUCT_TYPE_LABELS } from "../../shared/catalog";
import {
	CARE_SYMBOL_LABELS,
	findCareSymbolDefinition,
} from "../../shared/care-symbols";
import type { DesignItemRecord, DesignProjectRecord } from "../../shared/design";
import { projectStatusLabel } from "../../shared/project-status";
import type { ProjectQuoteResponse } from "../../shared/quote";
import {
	explainProjectError,
	fetchProjectBundle,
	fetchProjectQuote,
	submitProject,
} from "../lib/projects-api";

function formatUsd(cents: number): string {
	return `$${(cents / 100).toFixed(2)}`;
}

function ItemProofCard({ item }: { item: DesignItemRecord }) {
	const typeLabel = PRODUCT_TYPE_LABELS[item.materialType] ?? item.materialType;
	const params = item.params;
	const content = item.content;
	const baseColor = content.canvasVisual?.baseColor ?? "#fbfaf6";
	const isDark =
		baseColor.toLowerCase() === "#252422" ||
		baseColor.toLowerCase() === "#222120" ||
		baseColor.toLowerCase() === "#536457" ||
		baseColor.toLowerCase() === "#3d4d42" ||
		baseColor.toLowerCase() === "#a24f3f";
	const textColor = isDark ? "#fbfaf6" : "#252422";

	return (
		<article className="grid gap-4 rounded-[var(--radius-sm)] border border-line bg-paper p-5 sm:grid-cols-12">
			<div className="flex flex-col items-center justify-center rounded-[var(--radius-sm)] border border-line bg-linen/70 p-4 sm:col-span-5">
				<div
					className="flex min-h-[5.5rem] w-full max-w-[14rem] flex-col items-center justify-center border px-4 py-3 text-center shadow-xs"
					style={{
						backgroundColor: baseColor,
						color: textColor,
						borderColor: isDark ? "rgba(251,250,246,0.35)" : "#cfc8bb",
					}}
				>
					<span className="font-display text-sm tracking-[0.1em] uppercase">
						{content.logoText || content.brandName || "YOUR BRAND"}
					</span>
					{content.logoNote ? (
						<span className="mt-0.5 text-[length:var(--text-mark)] opacity-75">
							{content.logoNote}
						</span>
					) : null}
					{item.materialType === "single_end_care_label" && content.composition ? (
						<div className="mt-2 space-y-1 border-t border-dashed border-current/30 pt-2 text-[length:var(--text-mark)]">
							<p className="font-medium">{content.composition}</p>
							{content.careTextZh ? (
								<p className="whitespace-pre-line opacity-80">
									{content.careTextZh}
								</p>
							) : null}
							{content.careSymbols.length > 0 ? (
								<p className="opacity-85">
									{content.careSymbols
										.map(
											(id) =>
												findCareSymbolDefinition(id)?.glyph ??
												CARE_SYMBOL_LABELS[id] ??
												id,
										)
										.join(" · ")}
								</p>
							) : null}
						</div>
					) : null}
				</div>
				<p className="mt-2 text-[length:var(--text-mark)] text-brown">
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
						<dt className="text-brown">成品尺寸</dt>
						<dd className="col-span-2 text-ink">
							{params.finishedWidthMm} × {params.finishedHeightMm} mm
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
					{content.composition ? (
						<div className="grid grid-cols-3 gap-2 px-3 py-2">
							<dt className="text-brown">成分说明</dt>
							<dd className="col-span-2 text-ink">{content.composition}</dd>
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
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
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

		Promise.all([fetchProjectBundle(projectId), fetchProjectQuote(projectId)])
			.then(([bundle, quote]) => {
				if (cancelled) return;
				setProject(bundle.project);
				setItems(bundle.items);
				setQuoteRes(quote);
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
		if (!projectId || !confirmed) return;
		setSubmitting(true);
		setSubmitMessage(null);
		try {
			const res = await submitProject(projectId, { confirmQuote: true });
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
	const alreadySubmitted =
		project.status === "submitted" ||
		project.status === "locked" ||
		project.status === "ordered";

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
				<h2 className="font-display text-[length:var(--text-module)] text-ink">
					01 · 设计稿与规格明细（共 {items.length} 件）
				</h2>
				<div className="space-y-3">
					{items.map((item) => (
						<ItemProofCard key={item.id} item={item} />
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
									<th className="px-3 py-2 font-medium text-right">小计</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-line">
								{quote.itemLines.map((line) => (
									<tr key={line.itemId}>
										<td className="px-3 py-2 text-ink">{line.name}</td>
										<td className="px-3 py-2 tabular-nums text-brown">
											{line.quantity} pcs（{line.tierLabel}）
										</td>
										<td className="px-3 py-2 tabular-nums text-brown">
											{formatUsd(line.unitCents)}
										</td>
										<td className="px-3 py-2 text-right tabular-nums text-ink">
											{formatUsd(line.lineTotalCents)}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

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
				{alreadySubmitted ? (
					<p className="text-[length:var(--text-body)] text-moss">
						本确认单当前状态为「{projectStatusLabel(project.status)}」，无需重复提交。如需修改内容，请返回画板或复制新版本。
					</p>
				) : (
					<div className="space-y-3">
						<label className="flex cursor-pointer items-center gap-2 text-[length:var(--text-meta)] text-ink">
							<input
								type="checkbox"
								checked={confirmed}
								onChange={(e) => setConfirmed(e.target.checked)}
								className="h-4 w-4 accent-brick"
							/>
							<span>我已核对品牌拼写、尺寸、材质、成分与报价无误。</span>
						</label>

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
							disabled={submitting || !confirmed || Boolean(quote && !quote.canLock)}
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
