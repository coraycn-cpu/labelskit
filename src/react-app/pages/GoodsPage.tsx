import { useEffect, useState } from "react";
import { RetailGoodCard } from "../components/RetailGoodCard";
import type { RetailGoodRecord } from "../../shared/retail-goods";
import { explainRetailError, fetchRetailGoods } from "../lib/retail-api";

export function GoodsPage() {
	const [goods, setGoods] = useState<RetailGoodRecord[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		fetchRetailGoods()
			.then((res) => {
				if (!cancelled) setGoods(res.goods);
			})
			.catch((e) => {
				if (!cancelled) {
					setError(
						explainRetailError(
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

	return (
		<section className="space-y-6">
			<div>
				<p className="text-[length:var(--text-meta)] text-ochre">常规商品</p>
				<h1 className="font-display text-[length:var(--text-hero)]">
					小辅料与包装
				</h1>
				<p className="mt-2 max-w-2xl text-[length:var(--text-body)] text-brown">
					以下商品按标价销售，无需进入画板设计。提交订单后由团队人工确认价格与交期，不接入在线支付。
				</p>
			</div>

			{loading ? (
				<p className="border border-dashed border-line bg-paper p-6 text-brown">
					加载商品…
				</p>
			) : null}
			{error ? (
				<p className="border border-brick/40 bg-paper p-6 text-brick">{error}</p>
			) : null}
			{!loading && !error && goods.length === 0 ? (
				<p className="border border-dashed border-line bg-paper p-6 text-brown">
					暂无上架常规商品。
				</p>
			) : null}
			<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{goods.map((g) => (
					<RetailGoodCard key={g.id} good={g} />
				))}
			</div>
		</section>
	);
}