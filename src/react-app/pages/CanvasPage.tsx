export function CanvasPage() {
	return (
		<section className="space-y-4">
			<p className="text-[length:var(--text-meta)] text-ochre">多物料画板 · 壳</p>
			<h1 className="font-display text-[length:var(--text-hero)]">画板工作台</h1>
			<div className="relative min-h-[360px] border border-dashed border-line bg-paper">
				<div
					aria-hidden
					className="pointer-events-none absolute inset-0 opacity-40"
					style={{
						backgroundImage:
							"linear-gradient(to right, var(--color-line) 1px, transparent 1px), linear-gradient(to bottom, var(--color-line) 1px, transparent 1px)",
						backgroundSize: "25px 25px",
					}}
				/>
				<div className="relative flex h-full min-h-[360px] items-center justify-center p-8 text-center">
					<p className="max-w-md text-[length:var(--text-body)] text-brown">
						中央画布占位（5mm/25mm 网格视觉示意）。毫米比例尺、折线、安全区与参数抽屉在
						Phase 3+ 实现。
					</p>
				</div>
			</div>
		</section>
	);
}
