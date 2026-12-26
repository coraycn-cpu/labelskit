import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ProjectListEntry } from "../../../shared/design";
import { projectStatusLabel } from "../../../shared/project-status";
import {
	RETAIL_ORDER_STATUS_LABELS,
	type RetailOrderRecord,
	type RetailOrderStatus,
} from "../../../shared/retail-goods";
import {
	explainAdminError,
	listAdminProjects,
	listAdminRetailOrders,
	patchAdminRetailOrder,
} from "../../lib/admin-api";
import { formatUsdCents } from "../../lib/catalog-api";

export function WorkOrdersPanel() {
	const [tab, setTab] = useState<"design" | "retail">("design");
	const [projects, setProjects] = useState<ProjectListEntry[]>([]);
	const [retailOrders, setRetailOrders] = useState<RetailOrderRecord[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);

	const loadData = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const [p, r] = await Promise.all([
				listAdminProjects(50),
				listAdminRetailOrders(40),
			]);
			setProjects(p.projects);
			setRetailOrders(r.orders);
		} catch (e) {
			setError(
				explainAdminError(e instanceof Error ? e.message : "admin_request_failed"),
			);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadData();
	}, [loadData]);

	async function setRetailStatus(id: string, status: RetailOrderStatus) {
		setMessage(null);
		try {
			const { order } = await patchAdminRetailOrder(id, { status });
			setRetailOrders((prev) =>
				prev.map((o) => (o.id === order.id ? order : o)),
			);
			setMessage("已更新常规商品订单状态");
		} catch (err: unknown) {
			setMessage(
				explainAdminError(
					err instanceof Error ? err.message : "admin_request_failed",
				),
			);
		}
	}

	if (loading) {
		return (
			<p className="border border-dashed border-line bg-paper p-4 text-brown">
				加载工单与订单…
			</p>
		);
	}

	if (error) {
		return (
			<p className="border border-brick/40 bg-paper p-4 text-brick">{error}</p>
		);
	}

	return (
		<div className="space-y-4">
			<p className="text-[length:var(--text-body)] text-brown">
				设计项目：查看客户下单意向与备注、直达画板/确认单，并导出设计文件与工单 JSON。常规商品：人工确认订单列表。
			</p>
			{message ? (
				<p
					role="status"
					className="border border-line bg-ai px-3 py-2 text-[length:var(--text-body)] text-brown"
				>
					{message}
				</p>
			) : null}
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex gap-2">
					{(
						[
							["design", `设计项目工单（${projects.length}）`],
							["retail", `常规商品订单（${retailOrders.length}）`],
						] as const
					).map(([id, label]) => (
						<button
							key={id}
							type="button"
							aria-pressed={tab === id}
							className={`cursor-pointer rounded-[var(--radius-sm)] border px-3 py-1.5 ${
								tab === id
									? "border-brick bg-brick text-paper"
									: "border-line text-brown hover:border-brown"
							}`}
							onClick={() => setTab(id)}
						>
							{label}
						</button>
					))}
				</div>
				<button
					type="button"
					onClick={() => void loadData()}
					className="cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-3 py-1.5 text-[length:var(--text-mark)] text-brown hover:border-ink hover:text-ink"
				>
					刷新
				</button>
			</div>
			{tab === "design" ? (
				<div className="overflow-x-auto border border-line bg-paper">
					<table className="w-full text-left text-[length:var(--text-mark)]">
						<thead className="bg-linen text-brown">
							<tr>
								<th className="px-3 py-2 font-normal">项目</th>
								<th className="px-3 py-2 font-normal">状态 / 意向</th>
								<th className="px-3 py-2 font-normal">客户联系</th>
								<th className="px-3 py-2 font-normal">物料数</th>
								<th className="px-3 py-2 font-normal">更新</th>
								<th className="px-3 py-2 font-normal">查看 / 导出</th>
							</tr>
						</thead>
						<tbody>
							{projects.length === 0 ? (
								<tr>
									<td colSpan={6} className="px-3 py-4 text-brown">
										暂无设计项目。客户在画板提交后会出现于此。
									</td>
								</tr>
							) : (
								projects.map((p) => (
									<tr key={p.id} className="border-t border-line align-top">
										<td className="px-3 py-2 text-ink">
											<span className="flex flex-wrap items-center gap-1.5">
												{p.brandName ? (
													<span className="rounded-[var(--radius-sm)] border border-line bg-linen/50 px-1.5 py-0.5 text-[11px] font-medium text-ink">
														{p.brandName}
													</span>
												) : null}
												<span>{p.name}</span>
											</span>
											<span className="mt-0.5 block font-mono text-brown">
												{p.id.slice(0, 12)}…
												{p.styleCode ? ` · ${p.styleCode}` : ""}
											</span>
											{p.customerNote ? (
												<p className="mt-1 text-ochre">
													备注：{p.customerNote}
												</p>
											) : null}
										</td>
										<td className="px-3 py-2">
											<span className="block text-ink">
												{projectStatusLabel(p.status)}
											</span>
											{p.orderMode ? (
												<span className="mt-0.5 inline-block rounded-[var(--radius-sm)] border border-line bg-linen/60 px-1.5 py-0.5 text-[11px] text-brown">
													{p.orderMode === "bulk_direct"
														? "直接大货"
														: "先打样"}
												</span>
											) : null}
										</td>
										<td className="px-3 py-2 text-brown">
											{p.contactName || p.contactInfo ? (
												<>
													<span className="block text-ink">
														{p.contactName || "—"}
													</span>
													{p.contactInfo ? (
														<span className="block">{p.contactInfo}</span>
													) : null}
												</>
											) : (
												"—"
											)}
										</td>
										<td className="px-3 py-2">{p.itemCount}</td>
										<td className="px-3 py-2 text-brown">
											{new Date(p.updatedAt).toLocaleString("zh-CN")}
										</td>
										<td className="px-3 py-2">
											<div className="flex flex-wrap gap-2">
												<Link
													className="text-ink underline"
													to={`/proof/${encodeURIComponent(p.id)}`}
													target="_blank"
													rel="noreferrer"
												>
													确认单
												</Link>
												<Link
													className="text-ink underline"
													to={`/canvas?projectId=${encodeURIComponent(p.id)}`}
													target="_blank"
													rel="noreferrer"
												>
													画板
												</Link>
												<a
													className="text-brown underline"
													href={`/api/projects/${encodeURIComponent(p.id)}/export`}
													target="_blank"
													rel="noreferrer"
												>
													设计文件
												</a>
												<a
													className="text-brown underline"
													href={`/api/projects/${encodeURIComponent(p.id)}/work-orders`}
													target="_blank"
													rel="noreferrer"
												>
													工单 JSON
												</a>
											</div>
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			) : (
				<div className="overflow-x-auto border border-line bg-paper">
					<table className="w-full text-left text-[length:var(--text-mark)]">
						<thead className="bg-linen text-brown">
							<tr>
								<th className="px-3 py-2 font-normal">订单</th>
								<th className="px-3 py-2 font-normal">商品</th>
								<th className="px-3 py-2 font-normal">金额</th>
								<th className="px-3 py-2 font-normal">状态</th>
								<th className="px-3 py-2 font-normal">联系</th>
							</tr>
						</thead>
						<tbody>
							{retailOrders.length === 0 ? (
								<tr>
									<td colSpan={5} className="px-3 py-4 text-brown">
										暂无常规商品订单。
									</td>
								</tr>
							) : (
								retailOrders.map((o) => (
									<tr key={o.id} className="border-t border-line align-top">
										<td className="px-3 py-2 font-mono text-ink">{o.id}</td>
										<td className="px-3 py-2 text-brown">
											{o.lines.map((l) => (
												<div key={l.goodsId}>
													{l.goodsName} × {l.quantity}
												</div>
											))}
											{o.note ? (
												<p className="mt-1 text-ochre">备注：{o.note}</p>
											) : null}
										</td>
										<td className="px-3 py-2">
											{formatUsdCents(o.totalCents)}
										</td>
										<td className="px-3 py-2">
											<select
												className="border border-line px-1 py-0.5"
												value={o.status}
												onChange={(e) =>
													void setRetailStatus(
														o.id,
														e.target.value as RetailOrderStatus,
													)
												}
											>
												{(
													Object.keys(
														RETAIL_ORDER_STATUS_LABELS,
													) as RetailOrderStatus[]
												).map((s) => (
													<option key={s} value={s}>
														{RETAIL_ORDER_STATUS_LABELS[s]}
													</option>
												))}
											</select>
										</td>
										<td className="px-3 py-2 text-brown">
											{o.contactName || "—"}
											{o.contactEmail ? (
												<span className="block">{o.contactEmail}</span>
											) : null}
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}