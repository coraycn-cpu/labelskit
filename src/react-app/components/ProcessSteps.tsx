const steps = [
	{
		n: "01",
		title: "选择样式",
		desc: "先选喜欢的成品样式与套装",
	},
	{
		n: "02",
		title: "多物料一起设计",
		desc: "主唛、码标、洗水标同一画板",
	},
	{
		n: "03",
		title: "预览、报价、下单",
		desc: "生成项目报价与生产工单",
	},
] as const;

export function ProcessSteps() {
	return (
		<section className="border border-line bg-paper p-6">
			<h2 className="font-display text-[length:var(--text-module)]">
				从样式到工厂，三步完成
			</h2>
			<div className="mt-5 grid gap-6 sm:grid-cols-3">
				{steps.map((step) => (
					<div key={step.n} className="space-y-1">
						<p className="text-[length:var(--text-mark)] tracking-[0.14em] text-ochre">
							{step.n}
						</p>
						<p className="font-display text-lg text-ink">{step.title}</p>
						<p className="text-[length:var(--text-meta)] text-brown">
							{step.desc}
						</p>
					</div>
				))}
			</div>
		</section>
	);
}
