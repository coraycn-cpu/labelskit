import { Link } from "react-router-dom";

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

function PosterSwatchCollage() {
	return (
		<div
			className="relative flex min-h-[220px] items-center justify-center bg-linen p-6 sm:min-h-[260px]"
			aria-hidden="true"
		>
			<div className="relative w-full max-w-md">
				{/* 洗水标 */}
				<div className="absolute left-0 top-2 z-[1] w-28 -rotate-6 border border-brown/60 bg-paper px-2.5 pb-2.5 pt-4 text-center shadow-sm">
					<span className="absolute inset-x-1.5 top-1.5 border-t border-dashed border-brick/80" />
					<span className="font-display text-[10px] tracking-wide text-ink">
						YOUR BRAND
					</span>
					<span className="mt-1 block text-[length:var(--text-mark)] text-brown/80">
						WASH CARE
					</span>
					<span className="mt-2 block w-full border-t border-dashed border-line pt-1 text-[9px] text-brown/55">
						30° · ✕ · ⏀
					</span>
				</div>

				{/* 主唛 */}
				<div className="relative z-[3] mx-auto w-[11.5rem] border border-brown/60 bg-paper px-4 py-3 text-center shadow-sm">
					<span className="absolute inset-y-0 left-2 border-l border-dashed border-brick/75" />
					<span className="absolute inset-y-0 right-2 border-r border-dashed border-brick/75" />
					<span className="font-display text-sm tracking-[0.08em] text-ink">
						YOUR BRAND
					</span>
					<span className="mt-0.5 block text-[length:var(--text-mark)] text-brown/75">
						MAIN LABEL
					</span>
				</div>

				{/* 码标 */}
				<div className="absolute right-2 top-6 z-[2] w-14 rotate-4 border border-brown/60 bg-paper px-1.5 pb-2.5 pt-4 text-center shadow-sm">
					<span className="absolute inset-x-1 top-1.5 border-t border-dashed border-brick/80" />
					<span className="font-display text-base leading-none text-ink">M</span>
					<span className="mt-1 block text-[9px] text-brown/70">码标</span>
				</div>

				{/* 吊牌占位 */}
				<div className="absolute -bottom-1 right-8 z-[4] w-20 -rotate-2 border border-dashed border-ochre/60 bg-paper/95 px-2 pb-3 pt-5 text-center">
					<span className="absolute left-1/2 top-2 h-2 w-2 -translate-x-1/2 rounded-full border border-brown/60 bg-linen" />
					<span className="font-display text-[10px] tracking-wider text-brown">
						HANG TAG
					</span>
					<span className="mt-0.5 block text-[9px] text-ochre">占位</span>
				</div>

				{/* 画板暗示 */}
				<div className="pointer-events-none absolute inset-0 -z-[1] rounded-[var(--radius-sm)] border border-dashed border-line/80 bg-paper/40" />
			</div>
		</div>
	);
}

export function HomeHeroPoster() {
	return (
		<section className="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-paper">
			<div className="grid gap-0 lg:grid-cols-[1.15fr_0.85fr]">
				<div className="space-y-5 p-6 sm:p-7">
					<p className="text-[length:var(--text-meta)] uppercase tracking-[0.14em] text-ochre">
						样式先行 · 面料样卡库
					</p>
					<h1 className="font-display text-[length:var(--text-hero)] leading-tight text-ink">
						从样式到工厂，三步完成
					</h1>

					<ol className="grid gap-4 sm:grid-cols-3 sm:gap-3">
						{steps.map((step) => (
							<li
								key={step.n}
								className="rounded-[var(--radius-sm)] border border-line/90 bg-linen/50 p-3 sm:p-3.5"
							>
								<p className="text-[length:var(--text-mark)] tracking-[0.14em] text-ochre">
									{step.n}
								</p>
								<p className="mt-1 font-display text-base leading-snug text-ink sm:text-lg">
									{step.title}
								</p>
								<p className="mt-1 text-[length:var(--text-meta)] leading-snug text-brown">
									{step.desc}
								</p>
							</li>
						))}
					</ol>
				</div>

				<div className="border-t border-line lg:border-l lg:border-t-0">
					<PosterSwatchCollage />
				</div>
			</div>

			<div className="flex flex-wrap items-center gap-3 border-t border-line bg-paper px-6 py-4 sm:px-7">
				<a
					href="#style-library"
					className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper no-underline hover:text-paper hover:opacity-90"
				>
					浏览样式
				</a>
				<a
					href="#process"
					className="rounded-[var(--radius-sm)] border border-line bg-paper px-4 py-2 text-ink no-underline hover:border-brown"
				>
					查看流程
				</a>
				<Link
					to="/custom"
					className="rounded-[var(--radius-sm)] border border-dashed border-line px-4 py-2 text-brown no-underline hover:border-brown hover:text-ink"
				>
					按参数开始设计
				</Link>
				<Link
					to="/projects"
					className="rounded-[var(--radius-sm)] border border-line px-4 py-2 text-[length:var(--text-mark)] text-brown no-underline hover:border-brown hover:text-ink"
				>
					打开历史项目
				</Link>
			</div>
		</section>
	);
}