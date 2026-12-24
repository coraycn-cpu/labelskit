import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { CanvasShell } from "./layouts/CanvasShell";
import { AdminPage } from "./pages/AdminPage";
import { CanvasPage } from "./pages/CanvasPage";
import { CustomStartPage } from "./pages/CustomStartPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ProjectsHistoryPage } from "./pages/ProjectsHistoryPage";
import { HomePage } from "./pages/HomePage";
import { StylesPage } from "./pages/StylesPage";
import { ConfigurePage } from "./pages/ConfigurePage";
import { ProofPage } from "./pages/ProofPage";
import { ProductDetailPage } from "./pages/ProductDetailPage";
import { SewingGuidePage } from "./pages/SewingGuidePage";
import { GoodsPage } from "./pages/GoodsPage";
import { GoodDetailPage } from "./pages/GoodDetailPage";

export default function App() {
	return (
		<BrowserRouter>
			<Routes>
				<Route element={<AppShell />}>
					<Route index element={<HomePage />} />
					<Route path="configure" element={<ConfigurePage />} />
					<Route path="proof/:projectId" element={<ProofPage />} />
					<Route path="styles" element={<StylesPage />} />
					<Route path="products/:productId" element={<ProductDetailPage />} />
					<Route path="custom" element={<CustomStartPage />} />
					<Route path="projects" element={<ProjectsHistoryPage />} />
					<Route path="goods" element={<GoodsPage />} />
					<Route path="goods/:slug" element={<GoodDetailPage />} />
					<Route path="guide" element={<SewingGuidePage />} />
					<Route path="admin" element={<AdminPage />} />
					<Route path="*" element={<NotFoundPage />} />
				</Route>
				<Route element={<CanvasShell />}>
					<Route path="canvas" element={<CanvasPage />} />
				</Route>
			</Routes>
		</BrowserRouter>
	);
}
