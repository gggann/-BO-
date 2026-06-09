


// background.js

// 监听从 content script 过来的消息
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // 处理"打开链接"请求
  if (msg.action === 'openLinks' && Array.isArray(msg.links)) {
    const { links, delay = 500 } = msg;
    links.forEach((url, i) => {
      setTimeout(() => {
        chrome.tabs.create({ url, active: false });
      }, i * delay);
    });
    sendResponse({ status: 'scheduled' });
    return; // 早期返回，避免继续处理
  }
  
  // 处理聚合评论请求
  if (msg.type === 'AGGREGATE_REVIEWS' && Array.isArray(msg.contNos)) {
    aggregateReviews(msg.contNos);
    sendResponse({ status: 'ok' });
    return; // 早期返回
  }
  
  // 没有异步回复，不要 return true

  // 로컬 비디오 fetch 프록시 (HTTPS→HTTP mixed content 우회)
  if (msg.action === 'fetchLocalVideo') {
    fetch(msg.url)
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then(buffer => {
        const array = Array.from(new Uint8Array(buffer));
        sendResponse({ success: true, data: array });
      })
      .catch(err => {
        sendResponse({ success: false, error: err.message });
      });
    return true; // 비동기 응답 유지
  }
});

// 聚合函数：打开第一个页面，再用 executeScript 整页替换
function aggregateReviews(contNos = []) {
  if (!contNos.length) return;

  // 1. 生成完整 HTML
  const html = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>리뷰일괄열기</title>
<style>
  body { font-family: sans-serif; padding:10px; display:flex; flex-wrap:wrap; justify-content:space-between; }
  .iframe-container { width:49%; margin-bottom:10px; }
  .iframe-container iframe { width:100%; height:900px; border:1px solid #ccc; }
  h1 { width:100%; text-align:center; }
</style>
</head>
<body>
  <h1>리뷰수（총 ${contNos.length} 개）</h1>
  ${contNos.map(id => `
    <div class="iframe-container">
      <h2>ID：${id}</h2>
      <iframe
        src="https://www.11st.co.kr/products/admin/reviews/detail?contNo=${id}"
        loading="lazy"></iframe>
    </div>
  `).join('')}
</body>
</html>`;

  // 2. 构造 Data URL
  const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);

  // 3. 直接打开链接
  chrome.tabs.create({ url, active: false });
}

// function aggregateReviews(contNos = []) {
//   if (!contNos.length) return;

//   // 1. 生成完整 HTML
//   const html = `
// <!DOCTYPE html>
// <html lang="zh-CN">
// <head>
// <meta charset="UTF-8">
// <title>리뷰일괄열기</title>
// <style>
//   body { font-family: sans-serif; padding:10px; display:flex; flex-wrap:wrap; justify-content:space-between; }
//   .iframe-container { width:49%; margin-bottom:1px; }
//   .iframe-container iframe { width:100%; height:950px; border:1px solid #ccc; display:none; }
//   h1 { width:100%; text-align:center; }
// </style>
// </head>
// <body>
//   <h1>리뷰수（총 ${contNos.length} 개）</h1>
//   ${contNos.map(id => `
//     <div class="iframe-container">
//       <h2>ID：${id}</h2>
//       <iframe
//         id="iframe-${id}"
//         src="https://www.11st.co.kr/products/admin/reviews/detail?contNo=${id}"
//         loading="lazy"></iframe>
//     </div>
//   `).join('')}
//   <script>
//     let currentIframeIndex = 0;
//     const iframes = document.querySelectorAll('iframe');
    
//     function loadNextIframe() {
//       if (currentIframeIndex < iframes.length) {
//         const currentIframe = iframes[currentIframeIndex];
//         currentIframe.style.display = 'block';  // 显示当前 iframe
//         currentIframe.onload = function() {
//           currentIframeIndex++;  // 加载完当前 iframe 后，更新为下一个
//           loadNextIframe();  // 继续加载下一个 iframe
//         };
//       }
//     }

//     // 启动按顺序加载 iframe
//     loadNextIframe();
//   </script>
// </body>
// </html>`;

//   // 2. 构造 Data URL
//   const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);

//   // 3. 直接打开链接
//   chrome.tabs.create({ url, active: false });
// }

// 点击扩展图标时触发默认聚合 (暂时注释掉，因为没有定义 defaultContNos)
// chrome.action.onClicked.addListener(() => {
//   aggregateReviews(defaultContNos);
// });

// 消息监听器已经在上面合并了



