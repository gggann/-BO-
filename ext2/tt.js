// background.js

const defaultContNos = ["111", "222", "333"]; // Placeholder default IDs

async function aggregateReviews(contNos = [], delay = 1000) {
  if (!contNos || contNos.length === 0) {
    console.warn('No content numbers provided.');
    return;
  }
  if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
    console.error('This function must be run in a Chrome Extension environment with "tabs" and "scripting" permissions.');
    return;
  }

  function loadIframesSequentiallyInternal(ids, loadDelay) {
    const wrapper = document.getElementById('iframe-wrapper');
    if (!wrapper) {
      console.error('Target element #iframe-wrapper not found in the new tab.');
      return;
    }

    const remainingIds = [...ids];

    function loadNext() {
      if (remainingIds.length === 0) {
        console.log('All iframes loading initiated.');
        const h1 = document.querySelector('h1');
        if(h1) {
           const statusSpan = document.getElementById('loading-status');
           if (statusSpan) statusSpan.textContent = `(총 ${ids.length} 개 로딩 완료)`;
           else h1.textContent += ` (로딩 완료)`;
        }
         const body = document.body;
         if (body && body.classList.contains('loading-in-progress')) {
            body.classList.remove('loading-in-progress');
            body.classList.add('loading-complete');
         }
        return;
      }

      const id = remainingIds.shift();

      console.log(`Loading iframe for ID: ${id}`);

      const div = document.createElement('div');
      div.className = 'iframe-container';
      div.innerHTML = `
        <h2>ID：${id}</h2>
        <iframe
          src="https://www.11st.co.kr/products/admin/reviews/detail?contNo=${id}"
          loading="lazy"
          title="Review Detail ${id}"></iframe>
      `;
      wrapper.appendChild(div);

      setTimeout(loadNext, loadDelay);
    }
    loadNext();
  }

  const initialHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>리뷰일괄열기 (순차 로딩)</title>
<style>
  body { font-family: sans-serif; padding: 10px; }
  #iframe-wrapper { display: flex; flex-wrap: wrap; justify-content: space-between; }
  .iframe-container { width: 49%; margin-bottom: 10px; box-sizing: border-box; border: 1px solid #eee; padding: 5px; }
  .iframe-container h2 { font-size: 1em; margin: 0 0 5px 0; word-break: break-all; }
  .iframe-container iframe { width: 100%; height: 850px; border: 1px solid #ccc; }
  h1 { width: 100%; text-align: center; margin-bottom: 20px; }
  #loading-status { margin-left: 10px; font-style: italic; font-size: 0.9em; }
  body.loading-in-progress::before {
    content: '正在顺序加载 ${contNos.length} 个 iframe...'; display: block; text-align: center; padding: 10px;
    background-color: #f0f0f0; font-weight: bold; margin-bottom: 15px;
  }
   body.loading-complete::before {
     content: '所有 ${contNos.length} 个 iframe 已启动加载。'; display: block; text-align: center; padding: 10px;
     background-color: #d4edda; font-weight: bold; margin-bottom: 15px;
   }
</style>
</head>
<body class="loading-in-progress">
  <h1>리뷰수 <span id="loading-status">(총 ${contNos.length} 개 로딩중...)</span></h1>
  <div id="iframe-wrapper"></div>
</body>
</html>`;

  const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(initialHtml);

  try {
    const tab = await chrome.tabs.create({ url, active: true });
    await new Promise(resolve => setTimeout(resolve, 200));

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      function: loadIframesSequentiallyInternal,
      args: [contNos, delay]
    });

    console.log(`Initiated sequential loading in tab ${tab.id}`);

  } catch (error) {
    console.error('Failed to create tab or execute script:', error);
  }
}


chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  let messageProcessed = false;

  if (msg.action === 'openLinks' && Array.isArray(msg.links)) {
    const { links, delay = 500 } = msg;
    links.forEach((url, i) => {
      setTimeout(() => {
        chrome.tabs.create({ url, active: false });
      }, i * delay);
    });
    sendResponse({ status: 'scheduled' });
    messageProcessed = true;
  }

  if (msg.type === 'AGGREGATE_REVIEWS' && Array.isArray(msg.contNos)) {
    const delay = typeof msg.delay === 'number' ? msg.delay : 1000;
    aggregateReviews(msg.contNos, delay);
    sendResponse({ status: 'aggregation_started' });
    messageProcessed = true;
  }

  // Return true only if sendResponse will be called asynchronously.
  // In this combined listener, both current paths call sendResponse synchronously.
  // If you add async operations before sendResponse, return true from those branches.
  // For now, returning false or nothing is correct.
  return false;
});


chrome.action.onClicked.addListener((tab) => {
  // You might want to get contNos dynamically here, perhaps from storage
  // or by sending a message to the content script in the active tab 'tab'.
  // Using placeholder defaultContNos for now.
  console.log('Action button clicked. Aggregating default reviews.');
  aggregateReviews(defaultContNos);
});