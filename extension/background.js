// background service worker – 로컬 비디오 fetch 프록시만 담당

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'fetchLocalVideo') {
        fetch(request.url)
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
        return true;
    }
});
