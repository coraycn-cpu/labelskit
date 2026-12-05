import { NavLink, Outlet } from "react-router-dom";

const nav: { to: string; label: string; end?: boolean }[] = [
	{ to: "/", label: "首页", end: true },
	{ to: "/products/demo", label: "商品详情" },
	{ to: "/canvas", label: "画板" },
	{ to: "/custom", label: "自定义开始" },
	{ to: "/admin", label: "后台" },
];

export function AppShell() {
	return (
		<div className="min-h-screen bg-linen text-ink">
			<header className="border-b border-line bg-paper/80 backdrop-blur-sm">
				<div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
					<div>
						<p className="font-display text-2xl tracking-tight text-ink">
							LabelsKit
						</p>
						<p className="text-[length:var(--text-meta)] text-brown">
							辅料定制 · Phase 0 骨架
						</p>
					</div>
					<nav className="flex flex-wrap gap-1">
						{nav.map((item) => (
							<NavLink
								key={item.to}
								to={item.to}
								end={item.end}
								className={({ isActive }) =>
									[
										"rounded-[var(--radius-sm)] px-3 py-1.5 text-[length:var(--text-meta)] no-underline transition-colors",
										isActive
											? "bg-ink text-paper"
											: "text-brown hover:bg-linen hover:text-ink",
									].join(" ")
								}
							>
								{item.label}
							</NavLink>
						))}
					</nav>
				</div>
			</header>
			<main className="mx-auto max-w-6xl px-4 py-8">
				<Outlet />
			</main>
		</div>
	);
}
