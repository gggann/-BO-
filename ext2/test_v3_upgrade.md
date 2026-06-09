# Manifest V3 升级测试指南

## 升级完成的修改

### 1. manifest.json 主要变更
- `manifest_version`: 2 → 3
- `background.scripts` → `background.service_worker`
- `browser_action` → `action`
- 权限重新组织：
  - 移除了已弃用的权限：`webRequest`, `webRequestBlocking`, `windows`, `webNavigation`, `messaging`, `runtime`
  - 将主机权限移到 `host_permissions` 字段
  - 添加了 `scripting` 权限以支持动态脚本注入

### 2. background.js 主要变更
- 将 `chrome.browserAction.onClicked` 改为 `chrome.action.onClicked`
- 合并了重复的消息监听器
- 注释掉了未定义的 `defaultContNos` 相关代码

### 3. 其他文件
- popup.js: 无需修改（使用的 API 在 V3 中仍然有效）
- content scripts: 无需修改（使用的 API 在 V3 中仍然有效）
- popup.html: 无需修改（没有内联脚本，符合 V3 CSP 要求）

## 测试步骤

1. **加载扩展**
   - 在 Chrome 中打开 `chrome://extensions/`
   - 启用"开发者模式"
   - 点击"加载已解压的扩展程序"
   - 选择包含 manifest.json 的文件夹

2. **测试基本功能**
   - 点击扩展图标，应该能打开 popup
   - 在 popup 中输入链接并测试批量打开功能
   - 访问 `bo.11st.co.kr/browsing/*` 页面测试 content script 功能
   - 访问 `www.11st.co.kr/products/admin/reviews/detail?contNo=*` 页面测试视频处理功能

3. **检查控制台错误**
   - 在扩展页面检查是否有错误
   - 在目标网页的开发者工具中检查是否有错误

## 已知问题和注意事项

1. **Service Worker 生命周期**
   - V3 中 background script 变成了 service worker，有不同的生命周期
   - 如果需要持久化数据，应使用 chrome.storage API

2. **CSP 限制**
   - V3 有更严格的内容安全策略
   - 不能使用内联脚本和 eval()

3. **权限变更**
   - 一些权限被重新组织或移除
   - 主机权限现在需要在 `host_permissions` 中声明

## 升级成功标志

- 扩展能在 Chrome 中正常加载
- 所有功能正常工作
- 控制台没有相关错误
- 符合 Manifest V3 的最佳实践