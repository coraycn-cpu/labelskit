export const FACTORY_ARTWORK_WARNINGS_HEADER = "X-LabelsKit-Artwork-Warnings";

export const FACTORY_ARTWORK_WARNINGS = {
	unfolded_layout_unavailable: "仅包含成品正面版位，未生成展开、背面或折返版位；请按工单与工厂确认展开排版。",
	expanded_dimensions_unavailable: "未保存有效的展开尺寸；请与工厂确认。",
	definition_incomplete: "物料定义仍有未补齐项；此稿不表示生产已确认。",
	company_preset_content: "稿件含公司示例内容，请在生产前确认或替换。",
	live_text: "文字未转曲，也未嵌入字体；换设备可能改变字形、换行或裁切，生产前请核对并转曲。",
	raster_image: "已内嵌位图（非矢量）；请在原尺寸下核对清晰度。",
	asset_blocked: "部分图片不属于当前物料的可导出资源，未嵌入；请在此物料重新上传。",
	asset_unavailable: "部分图片无法从文件存储读取，未嵌入。",
	asset_unsupported: "部分图片不是受支持的 PNG/JPEG 位图，未嵌入；请上传 PNG/JPEG 或另交矢量原稿。",
	asset_too_large: "部分图片超出单图或整稿内嵌大小上限，未嵌入。",
	reference_images_omitted: "材质/色样预览及识别参考原件不是印刷图层，未写入 SVG。",
	artwork_clipped: "部分元素超出可印区域，已按成品及可编辑区边界裁切。",
	unsupported_symbol: "部分符号没有已知矢量图形，未绘制，请核对。",
	invalid_layer: "部分图层的尺寸或颜色无效，已忽略图层或使用默认颜色。",
	empty_artwork: "未绘制有效的印刷图层，请补齐后重新导出。",
} as const;

export type FactoryArtworkWarningCode = keyof typeof FACTORY_ARTWORK_WARNINGS;

export function factoryArtworkFilename(projectId: string, itemId: string): string {
	const shortId = (id: string) => id.replace(/[^\w-]/g, "_").slice(0, 12);
	return `labelskit-${shortId(projectId)}-${shortId(itemId)}-artwork.svg`;
}
