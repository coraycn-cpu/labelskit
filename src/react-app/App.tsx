import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { CanvasShell } from "./layouts/CanvasShell";
import { AdminPage } from "./pages/AdminPage";
import { CanvasPage } from "./pages/CanvasPage";
import { CustomStartPage } from "./pages/CustomStartPage";
import { ProjectsHistoryPage } from "./pages/ProjectsHistoryPage";
import { HomePage } from "./pages/HomePage";
import { ProductDetailPage } from "./pages/ProductDetailPage";

export default function App() {
	return (
		<BrowserRouter>
			<Routes>
				<Route element={<AppShell />}>
					<Route index element={<HomePage />} />
					<Route path="products/:productId" element={<ProductDetailPage />} />
					<Route path="custom" element={<CustomStartPage />} />
					<Route path="projects" element={<ProjectsHistoryPage />} />
					<Route path="admin" element={<AdminPage />} />
				</Route>
				<Route element={<CanvasShell />}>
					<Route path="canvas" element={<CanvasPage />} />
				</Route>
				<Route path="*" element={<Navigate to="/" replace />} />
			</Routes>
		</BrowserRouter>
	);
}
