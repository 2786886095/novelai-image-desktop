# 发行说明

## Latest — 修复参考预设创建弹窗及桌面全端多层弹窗、浮层与全屏预览层级覆盖问题

- **修复「参考图快捷预设」弹窗内点击「创建参考预设」被母弹窗遮挡**：将 `.reference-preset-create-backdrop`、`.reference-preset-dialog-backdrop`、`.reference-preset-preview-backdrop`、`.reference-preset-confirm-mask`、`.reference-catalog-preview-backdrop`、`.reference-catalog-confirm-mask` 及 `.opus-usage-backdrop` 统一提升至 `var(--z-overlay-raised)`，并同步修复 `Pi Agent` 弹窗遮罩（`.pi-dialog-mask`）对齐常规弹窗层级，确保弹窗内二级编辑、预览与确认层稳定显示在母弹窗上方且仍低于下拉菜单和全局 Toast。
- **修复多处弹窗/灯箱被局部层叠上下文截断**：将设置页数据备份与资源数据库确认遮罩（`.data-confirm-backdrop`）、画风库大图灯箱（`.style-image-lightbox`）及漫画页全屏灯箱（`.redraw-lightbox`）统一通过 `<AppPortal>` 挂载至根节点，并将 Token 获取指南大图预览（`.token-guide-preview`）移至母弹窗遮罩外侧兄弟节点，避免被侧栏、顶栏或父滚动容器裁剪遮挡。
- **统一桌面次级弹窗与全局浮层菜单层级体系**：将提示词助手、权重面板、胶囊编辑器、规范化弹窗及角色命名/保存次级弹窗统一提升至 `var(--z-overlay-raised)`；将酒馆模式/推理弹出层（`.tavern-composer-popover`）、画风菜单（`.style-preset-menu`）、历史操作菜单（`.history-action-menu`）、标签补全（`.ac-dropdown`）、提示词工具浮层（`.prompt-tools-popover`）及提词片段弹层（`.prompt-chunk-popover`）纳入统一语义层级，防止被左侧任务浮层或二级弹窗遮挡，并补齐自动化 PostCSS 与 Portal 结构回归测试。

[当前源码](https://github.com/2786886095/novelai-image-desktop/tree/main) · [五平台下载](https://github.com/2786886095/novelai-image-desktop/releases/latest)。iOS 提供未签名 IPA，需自行签名，不能直接安装到普通 iPhone。
