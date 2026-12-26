const ERROR_MESSAGES: Record<string, string> = {
	style_not_found: "未找到该样式，可能已下架或链接有误",
	suite_not_found: "未找到该套装",
	project_not_found: "设计项目不存在或已被删除",
	invalid_style_selection: "请分别选择一款主唛、码标和洗水标",
	invalid_style_selection_roles: "所选模板必须分别属于主唛、码标和洗水标",
	material_type_already_in_project: "这个标种已经在项目中",
	item_not_found: "未找到该物料",
	cannot_remove_last_item: "项目至少需要保留 1 件物料，无法删除最后一件",
	style_material_type_mismatch: "模板与要添加的标种不匹配",
	item_save_conflict: "服务器稿件已有更新，当前草稿仍保留，请重试",
	wash_label_composition_required: "请在元素面板填写洗标的实际成分后再下载工厂稿或提交人工工单；模板示例不算。",
	wash_label_care_invalid: "洗标的护理说明或护理符号有冲突或重复，请在元素面板修正后重试。",
	project_changed_during_submit: "有物料在提交期间更新，请重新核对已保存的成分与规格后再提交。",
	invalid_artwork_dimensions: "这件物料的正面可印区无法从模板规格确认，暂不能下载工厂稿",
	admin_unauthorized: "管理口令无效，请重新输入",
	admin_token_not_configured:
		"服务器未配置 ADMIN_TOKEN，后台已锁定（请在 Cloudflare 为该环境设置密钥）",
	image_required: "请上传图片文件（PNG、JPG 等）",
	param_image_not_allowed: "该参数不允许上传预设图",
	preset_value_not_allowed: "预设取值不在允许列表中",
	files_binding_missing: "文件存储未配置，无法上传",
	not_found: "未找到对应内容",
	missing_product_id: "缺少商品标识",
};

export function userFacingApiError(
	status: number,
	body?: string | { error?: string },
): string {
	if (body && typeof body === "object" && body.error) {
		return ERROR_MESSAGES[body.error] ?? body.error;
	}
	if (typeof body === "string" && body.trim()) {
		try {
			const parsed = JSON.parse(body) as { error?: string };
			if (parsed.error) {
				return ERROR_MESSAGES[parsed.error] ?? parsed.error;
			}
		} catch {
			if (body.length < 120) return body;
		}
	}
	if (status === 404) return "未找到对应内容（404）";
	if (status === 401) return "未授权访问";
	if (status >= 500) return `服务暂时不可用（${status}）`;
	return `请求失败（${status}）`;
}

export function userFacingThrownError(message: string): string {
	if (message.startsWith("catalog_request_failed:")) {
		const parts = message.split(":");
		const status = Number(parts[1]) || 0;
		return userFacingApiError(status);
	}
	if (message.startsWith("project_request_failed:")) {
		const rest = message.slice("project_request_failed:".length);
		const colon = rest.indexOf(":");
		const status = Number(rest.slice(0, colon > 0 ? colon : rest.length)) || 0;
		const raw = colon > 0 ? rest.slice(colon + 1) : "";
		return userFacingApiError(status, raw);
	}
	if (message.startsWith("detail_request_failed:")) {
		const status = Number(message.split(":")[1]) || 404;
		return userFacingApiError(status);
	}
	return ERROR_MESSAGES[message] ?? message;
}