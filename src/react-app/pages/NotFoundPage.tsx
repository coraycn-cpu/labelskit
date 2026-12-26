import { Link } from "react-router-dom";

export function NotFoundPage() {
	return (
		<section className="mx-auto max-w-lg space-y-4 py-12 text-center">
			<p className="text-[length:var(--text-meta)] text-ochre">404</p>
			<h1 className="font-display text-[length:var(--text-hero)]">页面不存在</h1>
			<p className="text-[length:var(--text-body)] text-brown">
				你访问的链接可能已失效，或该功能尚未开放。请返回样式库继续定制。
			</p>
			<div className="flex flex-wrap justify-center gap-3 pt-2">
				<Link
					to="/"
					className="rounded-[var(--radius-sm)] bg-brick px-4 py-2 text-paper no-underline transition-opacity hover:text-paper hover:opacity-90"
				>
					返回首页
				</Link>
				<Link
					to="/projects"
					className="rounded-[var(--radius-sm)] border border-line px-4 py-2 text-brown no-underline transition-colors hover:border-brown hover:text-ink"
				>
					历史项目
				</Link>
			</div>
		</section>
	);
}