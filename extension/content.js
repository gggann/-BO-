// 11st 리뷰 페이지 동영상을 로컬 nginx 파일로 대체하는 Content Script
// HTTPS 페이지에서 HTTP 리소스 직접 로드 불가 → background를 통해 blob URL로 변환

// URL에서 contNo 추출
function getContNo() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('contNo');
}

// Background를 통해 비디오를 Blob URL로 가져오기 (없으면 null 반환)
function fetchVideoAsBlob(contNo) {
    const url = `http://10.240.129.13/review/${contNo}/${contNo}.mp4`;
    return new Promise((resolve) => {
        chrome.runtime.sendMessage(
            { action: 'fetchLocalVideo', url },
            (response) => {
                if (chrome.runtime.lastError || !response || !response.success) {
                    resolve(null); // 로컬 파일 없음 → 원본 유지
                    return;
                }
                const uint8 = new Uint8Array(response.data);
                const blob = new Blob([uint8], { type: 'video/mp4' });
                resolve(URL.createObjectURL(blob));
            }
        );
    });
}

function startReplacement() {
    const contNo = getContNo();
    if (!contNo) {
        console.log('[11st Local Player] contNo를 찾을 수 없습니다.');
        return;
    }

    console.log(`[11st Local Player] contNo: ${contNo}, 로컬 파일 확인 중...`);

    // blob URL을 한번만 생성해서 재사용
    let blobUrlPromise = null;

    function getBlobUrl() {
        if (!blobUrlPromise) {
            blobUrlPromise = fetchVideoAsBlob(contNo);
        }
        return blobUrlPromise;
    }

    // 단일 요소 교체
    async function tryReplace(node) {
        if (!(node instanceof HTMLElement)) return;
        if (node.dataset.localProcessed) return;

        let targetNode = null;
        let isSource = false;

        // <video src="...">
        if (node.tagName === 'VIDEO' && node.src && !node.src.startsWith('blob:')) {
            targetNode = node;
        }
        // <source src="...">
        else if (node.tagName === 'SOURCE' && node.src && !node.src.startsWith('blob:')) {
            targetNode = node;
            isSource = true;
        }
        // <input name="movieUrl" value="...">
        else if (node.tagName === 'INPUT' && node.name === 'movieUrl' && !node.value.startsWith('blob:')) {
            targetNode = node;
        }

        if (targetNode) {
            targetNode.dataset.localProcessed = 'pending';
            try {
                const blobUrl = await getBlobUrl();
                if (!blobUrl) {
                    // 로컬 파일 없음 → 원본 유지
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
                console.log(`[11st Local Player] 교체 완료: ${targetNode.tagName}`);
            } catch (err) {
                console.warn('[11st Local Player] 로컬 파일 로드 실패 (원본 유지):', err);
                targetNode.dataset.localProcessed = 'failed';
            }
        }

        // 자식 요소도 확인
        node.querySelectorAll('video, source, input[name="movieUrl"]').forEach(tryReplace);
    }

    // 시각적 표시 배지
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

    // MutationObserver
    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                tryReplace(node);
            }
        }
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    // 이미 존재하는 요소들
    tryReplace(document.documentElement);

    // popup에서 상태 변경 수신
    chrome.runtime.onMessage.addListener((message) => {
        if (message.action === 'statusChanged' && !message.enabled) {
            observer.disconnect();
            console.log('[11st Local Player] 비활성화됨');
        }
    });
}

// 항상 활성화
startReplacement();
