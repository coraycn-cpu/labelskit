import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

const homeNav: { category: string; label: string }[] = [
	{ category: "all", label: "全部样式" },
	{ category: "main_label", label: "主唛" },
	{ category: "care_label", label: "洗水标" },
	{ category: "size_label", label: "码标" },
	{ category: "hangtag", label: "吊牌" },
	{ category: "suite", label: "品牌套装" },
];

export function AppShell() {
	const location = useLocation();
	const isHome = location.pathname === "/";
	const activeCategory =
		new URLSearchParams(location.search).get("category") || "all";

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
							{homeNav.map((item) => {
								const to =
									item.category === "all"
										? "/"
										: `/?category=${item.category}`;
								const active =
									isHome && activeCategory === item.category;
								return (
									<NavLink
										key={item.category}
										to={to}
										end={item.category === "all"}
										className={() =>
											[
												"rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-meta)] no-underline transition-colors",
												active
													? "bg-ink text-paper hover:text-paper"
													: "text-brown hover:bg-linen hover:text-ink",
											].join(" ")
										}
									>
										{item.label}
									</NavLink>
								);
							})}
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
						<span className="px-2 text-[length:var(--text-meta)] text-brown/60">
							登录
						</span>
						<Link
							to="/#style-library"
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
