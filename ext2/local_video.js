// local_video.js — 리뷰 동영상을 로컬 nginx 파일로 대체 (트래픽 절약)
// 로컬에 파일이 있으면 대체, 없으면 원본 유지

function getContNo() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('contNo');
}

function fetchVideoAsBlob(contNo) {
    const url = `http://10.240.129.13/review/${contNo}/${contNo}.mp4`;
    return new Promise((resolve) => {
        chrome.runtime.sendMessage(
            { action: 'fetchLocalVideo', url },
            (response) => {
                if (chrome.runtime.lastError || !response || !response.success) {
                    resolve(null);
                    return;
                }
                const uint8 = new Uint8Array(response.data);
                const blob = new Blob([uint8], { type: 'video/mp4' });
                resolve(URL.createObjectURL(blob));
            }
        );
    });
}

let blobUrlPromise = null;
function getBlobUrl(contNo) {
    if (!blobUrlPromise) {
        blobUrlPromise = fetchVideoAsBlob(contNo);
    }
    return blobUrlPromise;
}

async function tryReplaceLocal(node, contNo) {
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset.localProcessed) return;

    let targetNode = null;
    let isSource = false;

    if (node.tagName === 'VIDEO' && node.src && !node.src.startsWith('blob:')) {
        targetNode = node;
    } else if (node.tagName === 'SOURCE' && node.src && !node.src.startsWith('blob:')) {
        targetNode = node;
        isSource = true;
    } else if (node.tagName === 'INPUT' && node.name === 'movieUrl' && !node.value.startsWith('blob:')) {
        targetNode = node;
    }

    if (targetNode) {
        targetNode.dataset.localProcessed = 'pending';
        try {
            const blobUrl = await getBlobUrl(contNo);
            if (!blobUrl) {
                targetNode.dataset.localProcessed = 'skipped';
                return;
            }
            if (targetNode.tagName === 'INPUT') {
                targetNode.value = blobUrl;
            } else {
                targetNode.src = blobUrl;
                if (isSource) {
                    const video = targetNode.closest('video');
                    if (video) {
                        video.load();
                        addLocalBadge(video);
                    }
                } else {
                    targetNode.load();
                    addLocalBadge(targetNode);
                }
            }
            targetNode.dataset.localProcessed = 'true';
            console.log(`[Local Player] 교체 완료: ${targetNode.tagName}`);
        } catch (err) {
            console.warn('[Local Player] 로컬 파일 로드 실패:', err);
            targetNode.dataset.localProcessed = 'failed';
        }
    }

    node.querySelectorAll('video, source, input[name="movieUrl"]').forEach(
        child => tryReplaceLocal(child, contNo)
    );
}

function addLocalBadge(videoElement) {
    const parent = videoElement.parentElement;
    if (parent && !parent.querySelector('.local-player-badge')) {
        const badge = document.createElement('div');
        badge.className = 'local-player-badge';
        badge.textContent = 'LOCAL';
        badge.style.cssText = `
            position: absolute; top: 10px; right: 10px;
            background: rgba(0, 128, 0, 0.8); color: white;
            padding: 5px 10px; border-radius: 5px;
            font-size: 12px; font-weight: bold;
            z-index: 9999; pointer-events: none;
        `;
        if (getComputedStyle(parent).position === 'static') {
            parent.style.position = 'relative';
        }
        parent.appendChild(badge);
    }
}

(function () {
    const contNo = getContNo();
    if (!contNo) return;

    console.log(`[Local Player] contNo: ${contNo}, 로컬 파일 확인 중...`);

    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                tryReplaceLocal(node, contNo);
            }
        }
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    tryReplaceLocal(document.documentElement, contNo);
})();
