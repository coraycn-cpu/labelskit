import { Link, NavLink, Outlet } from "react-router-dom";

export function AppShell() {
	return (
		<div className="min-h-screen bg-linen text-ink">
			<header className="border-b border-line bg-paper">
				<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
					<div className="flex flex-wrap items-center gap-6">
						<Link to="/" className="no-underline">
							<p className="font-display text-2xl tracking-tight text-ink">
								LabelsKit
							</p>
							<p className="text-[length:var(--text-mark)] text-brown">
								辅料定制 · 样式先行
							</p>
						</Link>
						<nav aria-label="主导航" className="flex flex-wrap gap-1">
							<NavLink
								to="/configure"
								className={({ isActive }) =>
									[
										"rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-meta)] no-underline transition-colors",
										isActive
											? "bg-ink text-paper hover:text-paper"
											: "text-brown hover:bg-linen hover:text-ink",
									].join(" ")
								}
							>
								快速配置
							</NavLink>
							<NavLink
								to="/styles"
								className={({ isActive }) =>
									[
										"rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-meta)] no-underline transition-colors",
										isActive
											? "bg-ink text-paper hover:text-paper"
											: "text-brown hover:bg-linen hover:text-ink",
									].join(" ")
								}
							>
								全部样式
							</NavLink>
							<NavLink
								to="/goods"
								className={({ isActive }) =>
									[
										"rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-meta)] no-underline transition-colors",
										isActive
											? "bg-ink text-paper hover:text-paper"
											: "text-brown hover:bg-linen hover:text-ink",
									].join(" ")
								}
							>
								常规商品
							</NavLink>
							<NavLink
								to="/guide"
								className={({ isActive }) =>
									[
										"rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-meta)] no-underline transition-colors",
										isActive
											? "bg-ink text-paper hover:text-paper"
											: "text-brown hover:bg-linen hover:text-ink",
									].join(" ")
								}
							>
								缝制指南
							</NavLink>
						</nav>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<NavLink
							to="/projects"
							className={({ isActive }) =>
								[
									"rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-meta)] no-underline transition-colors",
									isActive
										? "bg-linen text-ink"
										: "text-brown hover:bg-linen hover:text-ink",
								].join(" ")
							}
						>
							我的项目
						</NavLink>
						<Link
							to="/configure"
							className="rounded-[var(--radius-sm)] bg-ink px-3 py-1.5 text-[length:var(--text-meta)] text-paper no-underline hover:text-paper hover:opacity-90"
						>
							开始定制
						</Link>
					</div>
				</div>
			</header>
			<main className="mx-auto max-w-6xl px-4 py-8">
				<Outlet />
			</main>
			<footer className="border-t border-line bg-paper/60">
				<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 text-[length:var(--text-mark)] text-brown">
					<span>LabelsKit.com · 纺织工作室样卡库</span>
					<div className="flex flex-wrap items-center gap-4">
						<Link to="/custom" className="text-brown">
							按参数开始设计
						</Link>
						<Link to="/projects" className="text-brown">
							历史项目与复购
						</Link>
					</div>
				</div>
			</footer>
		</div>
	);
}