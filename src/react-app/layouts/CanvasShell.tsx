import { Link, Outlet } from "react-router-dom";

/** Immersive shell for the design canvas — minimal chrome, full viewport height. */
export function CanvasShell() {
	return (
		<div className="flex min-h-screen flex-col bg-linen text-ink">
			<Outlet />
			<footer className="border-t border-line bg-paper/80 px-3 py-1.5 text-center text-[length:var(--text-mark)] text-brown">
				<Link to="/" className="text-brown">
					返回样式库
				</Link>
				<span className="mx-2 text-line">·</span>
				<span>LabelsKit 画板 · Phase 3</span>
			</footer>
		</div>
	);
}