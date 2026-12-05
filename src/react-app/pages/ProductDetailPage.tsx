import { Link, useParams } from "react-router-dom";

export function ProductDetailPage() {
	const { productId = "demo" } = useParams();

	return (
		<section className="space-y-4">
			<p className="text-[length:var(--text-meta)] text-ochre">商品详情 · 壳</p>
			<h1 className="font-display text-[length:var(--text-hero)]">
				模板 {productId}
			</h1>
			<div className="border border-dashed border-line bg-paper p-6">
				<p className="text-[length:var(--text-body)] text-brown">
					纸张式信息卡占位。默认参数与预览图将在 Phase 2 接入；此处仅保留进入画板入口。
				</p>
			</div>
			<div className="flex flex-wrap gap-3">
				<Link
					to="/canvas"
					className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper no-underline"
				>
					进入画板
				</Link>
				<Link to="/" className="px-2 py-2 text-brown">
					返回首页
				</Link>
			</div>
		</section>
	);
}
