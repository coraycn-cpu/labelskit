export function HomeHeroPoster() {
	return (
		<section className="overflow-hidden rounded-[var(--radius-sm)] border border-line bg-paper">
			<a href="#style-library" className="block no-underline">
				<img
					src="/hero-banner.png"
					alt="LabelsKit 辅料定制：无需设计师，一站式标签设计与交付，50 件起灵活履约。点击浏览样式库。"
					className="block h-auto w-full"
					width={1024}
					height={234}
					decoding="async"
					fetchPriority="high"
				/>
			</a>
		</section>
	);
}