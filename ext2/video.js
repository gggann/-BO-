// video.js — 탭 활성화 시 비디오 자동재생, 비활성화 시 일시정지

(function () {
    const processedVideos = new WeakSet();

    function setupAutoplay(video) {
        if (processedVideos.has(video)) return;
        processedVideos.add(video);

        video.muted = true;
        video.preload = 'auto';

        // 페이지 로드 시 바로 재생 시도
        video.addEventListener('canplay', () => {
            if (document.visibilityState === 'visible') {
                video.play().catch(() => { });
            }
        }, { once: true });

        // 이미 재생 가능한 상태라면 즉시 재생
        if (video.readyState >= 3 && document.visibilityState === 'visible') {
            video.play().catch(() => { });
        }
    }

    // 탭 활성/비활성 전환 시 모든 비디오 제어
    document.addEventListener('visibilitychange', () => {
        document.querySelectorAll('video').forEach(video => {
            if (document.visibilityState === 'visible') {
                video.play().catch(() => { });
            } else {
                video.pause();
            }
        });
    });

    // 이미 존재하는 비디오 처리
    document.querySelectorAll('video').forEach(setupAutoplay);

    // 동적으로 추가되는 비디오도 처리
    const observer = new MutationObserver(mutations => {
        for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
                if (node.tagName === 'VIDEO') {
                    setupAutoplay(node);
                } else if (node.querySelectorAll) {
                    node.querySelectorAll('video').forEach(setupAutoplay);
                }
            }
        }
    });

    if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            document.querySelectorAll('video').forEach(setupAutoplay);
            observer.observe(document.body, { childList: true, subtree: true });
        });
    }
})();
