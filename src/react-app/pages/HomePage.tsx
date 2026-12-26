import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import type { StylePreview, SuiteCard as SuiteCardData } from "../../shared/catalog";
import { computeSewGuideGeometryMm } from "../../shared/sew-guide-geometry";
import { ProcessSteps } from "../components/ProcessSteps";
import { SewGuideOverlaySvg } from "../components/SewGuideOverlaySvg";
import {
	loadBrandDraft,
	saveBrandDraft,
} from "../lib/brand-draft";
import {
	resolveMaterialTextureUrl,
	type MaterialRecord,
} from "../../shared/materials";
import {
	explainCatalogError,
	fetchCatalog,
	fetchCatalogMaterials,
	formatMoq,
	formatReferencePrice,
	type CatalogListResponse,
} from "../lib/catalog-api";

const suiteToneBackdrop: Record<StylePreview["tone"], string> = {
	paper: "bg-linen",
	ink: "bg-ink/90",
	linen: "bg-ai/50",
	moss: "bg-moss/20",
	ochre: "bg-ochre/20",
};

const suiteToneLabel: Record<StylePreview["tone"], string> = {
	paper: "border-brown/60 bg-paper text-ink",
	ink: "border-paper/35 bg-ink text-paper",
	linen: "border-brown/50 bg-linen text-brown",
	moss: "border-paper/35 bg-moss text-paper",
	ochre: "border-paper/35 bg-ochre text-paper",
};

function HomeTextureOverlay({
	url,
	dark,
}: {
	url?: string;
	dark: boolean;
}) {
	if (!url) return null;
	return (
		<div
			data-home-material-texture
			data-texture-url={url}
			aria-hidden
			className="pointer-events-none absolute inset-0"
			style={{
				backgroundImage: `url(${url})`,
				backgroundSize: "cover",
				backgroundPosition: "center",
				mixBlendMode: dark ? "soft-light" : "multiply",
				opacity: dark ? 0.36 : 0.6,
			}}
		/>
	);
}

function BrandSuitePreviewCard({
	suite,
	brandName,
	logoDataUrl,
	materialLabels,
	styleLabels,
	mainTextureUrl,
	careTextureUrl,
}: {
	suite: SuiteCardData;
	brandName: string;
	logoDataUrl: string | null;
	materialLabels: Record<string, string>;
	styleLabels: Record<string, string>;
	mainTextureUrl?: string;
	careTextureUrl?: string;
}) {
	const displayBrand = brandName.trim() || suite.preview.brandMark;
	const materialText = suite.materials
		.map((m) => materialLabels[m] ?? m)
		.join(" + ");
	const surface = suiteToneLabel[suite.preview.tone];
	const dark =
		suite.preview.tone === "ink" ||
		suite.preview.tone === "moss" ||
		suite.preview.tone === "ochre";
	const backdrop = suiteToneBackdrop[suite.preview.tone];
	const brandQuery = brandName.trim()
		? `&brand=${encodeURIComponent(brandName.trim())}`
		: "";
	const careGeom = computeSewGuideGeometryMm({
		widthMm: 22,
		heightMm: 60,
		fixMethod: "top_sew",
	});
	const mainGeom = computeSewGuideGeometryMm({
		widthMm: 50,
		heightMm: 18,
		fixMethod: "top_sew",
	});

	return (
		<article className="flex flex-col overflow-hidden rounded-[var(--radius-sm)] border border-line bg-paper transition-colors hover:border-ink">
			<div
				className={`relative flex h-44 flex-col items-center justify-center gap-3 border-b border-line p-4 ${backdrop}`}
			>
				<span className="absolute left-2.5 top-2.5 z-10 rounded-[var(--radius-sm)] border border-line bg-paper px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
					实时换标预览
				</span>

				<div className="flex items-center justify-center">
					<div className={`relative isolate -mr-3 -rotate-3 overflow-hidden border px-2.5 py-4 opacity-90 ${surface}`}>
						<HomeTextureOverlay url={careTextureUrl ?? mainTextureUrl} dark={dark} />
						<SewGuideOverlaySvg
							geometry={careGeom}
							widthMm={22}
							heightMm={60}
							pixelWidth={56}
							pixelHeight={72}
							darkSurface={dark}
							showSeamGuides={false}
							zIndexClass="z-10"
						/>
						<span className="relative z-20 block text-[length:var(--text-mark)] opacity-85">
							CARE
						</span>
					</div>
					<div
						className={`relative isolate z-10 min-w-[10.5rem] max-w-[13rem] overflow-hidden border px-4 py-3 text-center shadow-sm ${surface}`}
					>
						<HomeTextureOverlay url={mainTextureUrl} dark={dark} />
						<SewGuideOverlaySvg
							geometry={mainGeom}
							widthMm={50}
							heightMm={18}
							pixelWidth={168}
							pixelHeight={60}
							darkSurface={dark}
							showSeamGuides={false}
							zIndexClass="z-10"
						/>
						{logoDataUrl ? (
							<img
								src={logoDataUrl}
								alt={displayBrand}
								className="relative z-20 mx-auto h-7 max-w-[7.5rem] object-contain"
							/>
						) : (
							<span className="relative z-20 block truncate font-display text-sm tracking-[0.12em] uppercase">
								{displayBrand}
							</span>
						)}
						{suite.preview.subtitle ? (
							<span className="relative z-20 mt-1 block truncate text-[length:var(--text-mark)] opacity-80">
								{suite.preview.subtitle}
							</span>
						) : null}
					</div>
					<div className={`relative isolate -ml-2.5 rotate-3 overflow-hidden border px-2 py-2.5 text-center opacity-95 ${surface}`}>
						<HomeTextureOverlay url={mainTextureUrl} dark={dark} />
						<span className="relative z-20 block text-[length:var(--text-mark)] font-medium">
							M
						</span>
					</div>
				</div>
			</div>

			<div className="flex flex-1 flex-col gap-2 p-4">
				<div className="flex flex-wrap items-center gap-1.5">
					{suite.styleTags.map((tag) => (
						<span
							key={tag}
							className="rounded-[var(--radius-sm)] border border-line px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown"
						>
							{styleLabels[tag] ?? tag}
						</span>
					))}
					<span className="rounded-[var(--radius-sm)] border border-ochre/50 bg-ai px-1.5 py-0.5 text-[length:var(--text-mark)] text-brown">
						含 {suite.materials.length} 项物料
					</span>
				</div>

				<h3 className="font-display text-[length:var(--text-module)] leading-snug text-ink">
					{suite.name}
				</h3>
				<p className="text-[length:var(--text-meta)] text-brown">{materialText}</p>

				<div className="mt-auto flex items-baseline justify-between gap-2 border-t border-line pt-3">
					<span className="text-[length:var(--text-meta)] text-brown">
						{formatMoq(suite.moq)}
					</span>
					<span className="font-display text-base text-ink">
						{suite.referencePriceLabel}{" "}
						{formatReferencePrice(suite.referencePriceCents)}
					</span>
				</div>

				<Link
					to={`/products/${suite.slug}?kind=suite${brandQuery}`}
					className="mt-1 inline-flex w-full items-center justify-center rounded-[var(--radius-sm)] bg-brick px-3 py-2 text-[length:var(--text-meta)] text-paper no-underline transition-opacity hover:text-paper hover:opacity-90"
				>
					用此套装定制
				</Link>
			</div>
		</article>
	);
}

export function HomePage() {
	const initialDraft = useMemo(() => loadBrandDraft(), []);
	const [brandName, setBrandName] = useState(initialDraft.brandName);
	const [logoDataUrl, setLogoDataUrl] = useState<string | null>(
		initialDraft.logoDataUrl,
	);
	const [logoFileName, setLogoFileName] = useState<string | undefined>(
		initialDraft.logoFileName,
	);
	const [data, setData] = useState<CatalogListResponse | null>(null);
	const [materials, setMaterials] = useState<MaterialRecord[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		saveBrandDraft({ brandName, logoDataUrl, logoFileName });
	}, [brandName, logoDataUrl, logoFileName]);

	useEffect(() => {
		let cancelled = false;
		fetchCatalog({ category: "all" })
			.then((res) => {
				if (!cancelled) {
					setData(res);
					setLoading(false);
				}
			})
			.catch((err: unknown) => {
				if (!cancelled) {
					setError(err instanceof Error ? err.message : "load_failed");
					setLoading(false);
				}
			});
		void fetchCatalogMaterials()
			.then((res) => {
				if (!cancelled) setMaterials(res.materials);
			})
			.catch(() => {
				/* 无后台材料图时回退纯色 */
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const styleLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const tag of data?.meta.styleTags ?? []) map[tag.id] = tag.label;
		return map;
	}, [data]);

	const materialLabels = useMemo(() => {
		const map: Record<string, string> = {};
		for (const m of data?.meta.materialTypes ?? []) map[m.id] = m.label;
		for (const k of data?.meta.labelKinds ?? []) map[k.id] = k.label;
		return map;
	}, [data]);

	function handleLogoUpload(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") {
				setLogoDataUrl(reader.result);
				setLogoFileName(file.name);
			}
		};
		reader.readAsDataURL(file);
	}

	const featuredSuites = data?.suites ?? [];

	return (
		<div className="space-y-10">
			{/* Hero: live brand-name preview */}
			<section className="rounded-[var(--radius-sm)] border border-line bg-paper p-6 sm:p-10">
				<div className="max-w-3xl space-y-4">
					<p className="text-[length:var(--text-mark)] uppercase tracking-[0.14em] text-brick">
						LabelsKit · 先看实物感，再下单
					</p>
					<h1 className="font-display text-3xl leading-tight text-ink sm:text-4xl">
						输入你的品牌名，样标<span className="text-brick">立刻换上你的标</span>
					</h1>
					<p className="text-[length:var(--text-body)] leading-relaxed text-brown">
						无需先懂折叠方式或车缝术语。输入品牌名或上传 Logo，实时预览主唛、码标、洗水标套装效果与参考起价；选定后即可进入画板生成标准设计稿。
					</p>

					<div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
						<label className="flex h-12 flex-1 items-center rounded-[var(--radius-sm)] border border-ink/30 bg-white px-3 focus-within:border-brick">
							<span className="mr-2.5 shrink-0 text-[length:var(--text-meta)] text-brown">
								品牌名
							</span>
							<input
								type="text"
								value={brandName}
								maxLength={24}
								onChange={(e) => setBrandName(e.target.value)}
								placeholder="输入英文或中文品牌名"
								className="w-full bg-transparent text-base font-medium tracking-wide text-ink outline-none"
							/>
						</label>

						<label className="inline-flex h-12 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-line bg-linen px-4 text-[length:var(--text-meta)] text-ink transition-colors hover:border-brown whitespace-nowrap">
							<span>{logoDataUrl ? "更换 Logo 图片" : "上传 Logo 预览"}</span>
							<input
								type="file"
								accept="image/png,image/jpeg,image/svg+xml"
								onChange={handleLogoUpload}
								className="hidden"
							/>
						</label>

						{logoDataUrl ? (
							<button
								type="button"
								onClick={() => setLogoDataUrl(null)}
								className="h-12 cursor-pointer rounded-[var(--radius-sm)] border border-line bg-paper px-3 text-[length:var(--text-meta)] text-brick hover:border-brick whitespace-nowrap"
							>
								恢复文字
							</button>
						) : null}
					</div>
				</div>

				{/* Two crisp customer entry paths */}
				<div className="mt-8 grid gap-3 border-t border-line pt-6 sm:grid-cols-2">
					<Link
						to={`/configure${brandName.trim() ? `?brand=${encodeURIComponent(brandName.trim())}` : ""}`}
						className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] bg-ink p-4 text-paper no-underline transition-opacity hover:text-paper hover:opacity-90"
					>
						<div>
							<p className="text-[length:var(--text-body)] font-medium">
								快速分步配置标签
							</p>
							<p className="mt-0.5 text-[length:var(--text-mark)] text-paper/80">
								文字 Logo / 传图、横竖尺寸、透明参考价，4 步生成设计稿
							</p>
						</div>
						<span aria-hidden="true" className="text-lg">
							→
						</span>
					</Link>
					<Link
						to="/custom"
						className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-line bg-linen p-4 text-ink no-underline transition-colors hover:border-brown hover:text-ink"
					>
						<div>
							<p className="text-[length:var(--text-body)] font-medium">
								已有 Logo / 旧标快速开单
							</p>
							<p className="mt-0.5 text-[length:var(--text-mark)] text-brown">
								选用标准空白标模板或上传旧标文件，确保生产规格一致
							</p>
						</div>
						<span aria-hidden="true" className="text-lg text-brown">
							→
						</span>
					</Link>
				</div>
				<div className="mt-3 flex flex-wrap items-center gap-2 text-[length:var(--text-mark)] text-brown">
					<span>只要单款？直达：</span>
					{[
						["main", "只要主唛 / 织唛"],
						["size", "只要码标"],
						["care", "只要洗水标"],
					].map(([scene, label]) => {
						const qs = new URLSearchParams({ scene });
						if (brandName.trim()) qs.set("brand", brandName.trim());
						return (
							<Link
								key={scene}
								to={`/configure?${qs.toString()}`}
								className="rounded-[var(--radius-sm)] border border-line bg-paper px-2.5 py-1 text-ink no-underline transition-colors hover:border-brick hover:text-brick"
							>
								{label}
							</Link>
						);
					})}
				</div>
			</section>

			{/* Featured Suites with Live Brand Preview */}
			<section className="space-y-4">
				<div className="flex flex-wrap items-end justify-between gap-3">
					<div>
						<h2 className="font-display text-[length:var(--text-module)] text-ink">
							精选品牌套装 · 实时预览
						</h2>
						<p className="text-[length:var(--text-meta)] text-brown">
							选中任意套装即可代入你的品牌名，进入画板微调文字、配色与数量。
						</p>
					</div>
					<Link
						to="/styles"
						className="rounded-[var(--radius-sm)] border border-brown px-3 py-1.5 text-[length:var(--text-meta)] text-ink no-underline transition-colors hover:border-brick hover:text-brick"
					>
						按工艺 / 标种浏览全部样式 →
					</Link>
				</div>

				{loading ? (
					<p className="border border-dashed border-line bg-paper p-6 text-[length:var(--text-body)] text-brown">
						正在加载精选套装…
					</p>
				) : null}

				{error ? (
					<p className="border border-brick/40 bg-paper p-6 text-[length:var(--text-body)] text-brick">
						套装加载失败：{explainCatalogError(error)}。
					</p>
				) : null}

				{!loading && !error ? (
					featuredSuites.length > 0 ? (
						<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
							{featuredSuites.map((suite) => (
								<BrandSuitePreviewCard
									key={suite.id}
									suite={suite}
									brandName={brandName}
									logoDataUrl={logoDataUrl}
									materialLabels={materialLabels}
									styleLabels={styleLabels}
									mainTextureUrl={resolveMaterialTextureUrl(materials, {
										materialId: "mat-damask-woven",
										materialName: "织唛",
									})}
									careTextureUrl={resolveMaterialTextureUrl(materials, {
										materialId: "mat-satin-label",
										materialName: "缎面标签",
									})}
								/>
							))}
						</div>
					) : (
						<p className="border border-dashed border-line bg-paper p-6 text-[length:var(--text-body)] text-brown">
							暂无已发布套装，可前往{" "}
							<Link to="/styles" className="underline">
								全部样式库
							</Link>{" "}
							挑选单物料模板。
						</p>
					)
				) : null}
			</section>

			<div id="process" className="scroll-mt-6">
				<ProcessSteps />
			</div>
		</div>
	);
}
