import { useEffect, useState } from "react";
import type { ProjectListEntry } from "../../../shared/design";
import { projectStatusLabel } from "../../../shared/project-status";
import {
	RETAIL_ORDER_STATUS_LABELS,
	type RetailOrderRecord,
	type RetailOrderStatus,
} from "../../../shared/retail-goods";
import {
	listAdminRetailOrders,
	patchAdminRetailOrder,
} from "../../lib/admin-api";
import { formatReferencePrice } from "../../lib/catalog-api";
import { explainProjectError, listProjects } from "../../lib/projects-api";

export function WorkOrdersPanel() {
	const [tab, setTab] = useState<"design" | "retail">("design");
	const [projects, setProjects] = useState<ProjectListEntry[]>([]);
	const [retailOrders, setRetailOrders] = useState<RetailOrderRecord[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		Promise.all([listProjects(40), listAdminRetailOrders(40)])
			.then(([p, r]) => {
				if (!cancelled) {
					setProjects(p.projects);
					setRetailOrders(r.orders);
				}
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

	async function setRetailStatus(id: string, status: RetailOrderStatus) {
		setMessage(null);
		try {
			const { order } = await patchAdminRetailOrder(id, { status });
			setRetailOrders((prev) =>
				prev.map((o) => (o.id === order.id ? order : o)),
			);
			setMessage("已更新常规商品订单状态");
		} catch (err: unknown) {
			setMessage(err instanceof Error ? err.message : "update_failed");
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
				设计项目：导出设计文件与工单 JSON（工厂对接暂不在范围）。常规商品：人工确认订单列表。
			</p>
			{message ? (
				<p className="border border-line bg-ai px-3 py-2 text-brown">{message}</p>
			) : null}
			<div className="flex gap-2">
				{(
					[
						["design", "设计项目工单"],
						["retail", "常规商品订单"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						className={`rounded-[var(--radius-sm)] border px-3 py-1.5 ${
							tab === id
								? "border-brick bg-brick text-paper"
								: "border-line text-brown"
						}`}
						onClick={() => setTab(id)}
					>
						{label}
					</button>
				))}
			</div>
			{tab === "design" ? (
				<div className="overflow-x-auto border border-line bg-paper">
					<table className="w-full text-left text-[length:var(--text-mark)]">
						<thead className="bg-linen text-brown">
							<tr>
								<th className="px-3 py-2 font-normal">项目</th>
								<th className="px-3 py-2 font-normal">状态</th>
								<th className="px-3 py-2 font-normal">物料数</th>
								<th className="px-3 py-2 font-normal">更新</th>
								<th className="px-3 py-2 font-normal">导出</th>
							</tr>
						</thead>
						<tbody>
							{projects.length === 0 ? (
								<tr>
									<td colSpan={5} className="px-3 py-4 text-brown">
										暂无设计项目。客户在画板提交后会出现于此。
									</td>
								</tr>
							) : (
								projects.map((p) => (
									<tr key={p.id} className="border-t border-line">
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
										</td>
										<td className="px-3 py-2">
											{projectStatusLabel(p.status)}
										</td>
										<td className="px-3 py-2">{p.itemCount}</td>
										<td className="px-3 py-2 text-brown">
											{new Date(p.updatedAt).toLocaleString("zh-CN")}
										</td>
										<td className="px-3 py-2">
											<a
												className="mr-2 text-ink underline"
												href={`/api/projects/${encodeURIComponent(p.id)}/export`}
												target="_blank"
												rel="noreferrer"
											>
												设计文件
											</a>
											<a
												className="text-ink underline"
												href={`/api/projects/${encodeURIComponent(p.id)}/work-orders`}
												target="_blank"
												rel="noreferrer"
											>
												工单 JSON
											</a>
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
											{formatReferencePrice(o.totalCents)}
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