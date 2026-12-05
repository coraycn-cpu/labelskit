import { Link } from "react-router-dom";

export function CustomStartPage() {
	return (
		<section className="space-y-4">
			<p className="text-[length:var(--text-meta)] text-ochre">自定义开始 · 壳</p>
			<h1 className="font-display text-[length:var(--text-hero)]">从参数开始</h1>
			<p className="max-w-xl text-[length:var(--text-body)] text-brown">
				选择物料类型并生成默认 DesignItem 的流程在后续阶段接入。Phase 0
				仅保留入口壳。
			</p>
			<Link
				to="/canvas"
				className="inline-block rounded-[var(--radius-sm)] border border-line bg-paper px-4 py-2 text-ink no-underline"
			>
				进入空画板壳
			</Link>
		</section>
	);
}
