import { Link } from "react-router-dom";

export function HomePage() {
	return (
		<section className="space-y-6">
			<div className="space-y-3 border border-line bg-paper p-6">
				<p className="text-[length:var(--text-meta)] uppercase tracking-[0.14em] text-ochre">
					样式先行
				</p>
				<h1 className="font-display text-[length:var(--text-hero)] leading-tight">
					LabelsKit
				</h1>
				<p className="max-w-xl text-[length:var(--text-body)] text-brown">
					Phase 0 路由壳：真实样式库将在 Phase 1 接入。此处仅验证首页入口与视觉
					C 基线。
				</p>
				<div className="flex flex-wrap gap-3 pt-2">
					<Link
						to="/products/demo"
						className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper no-underline"
					>
						查看商品详情壳
					</Link>
					<Link
						to="/custom"
						className="rounded-[var(--radius-sm)] border border-line bg-paper px-4 py-2 text-ink no-underline"
					>
						从自定义开始
					</Link>
				</div>
			</div>
			<p className="text-[length:var(--text-meta)] text-brown">
				状态色：
				<span className="ml-2 text-moss">墨绿=已检查</span>
				<span className="ml-2 text-ochre">赭石=待确认</span>
				<span className="ml-2 text-brick">砖红=风险/行动</span>
			</p>
		</section>
	);
}
