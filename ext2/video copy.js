// 查找页面上所有的 <video> 元素
const videoElements = document.querySelectorAll('video');

// 处理每个视频元素
videoElements.forEach(video => {
    // 1. 设置静音（必须，否则自动播放可能失败）
    video.muted = true;
    console.log('已将视频静音，视频源：', video.src || '无 src 属性');

    // 2. 设置自动播放（可选）
    video.autoplay = true;

    // 3. 尝试播放视频
    video.play()
        .then(() => {
            console.log('自动播放成功，视频源：', video.src || '无 src 属性');
        })
        .catch(error => {
            console.error('自动播放失败，视频源：', video.src || '无 src 属性', error);
        });
});

// 可选：处理动态加载的视频
const observer = new MutationObserver(mutationsList => {
    mutationsList.forEach(mutation => {
        if (mutation.type === 'childList') {
            mutation.addedNodes.forEach(node => {
                if (node.tagName === 'VIDEO') {
                    processVideo(node);
                } else if (node.querySelectorAll) {
                    node.querySelectorAll('video').forEach(processVideo);
                }
            });
        }
    });
});

// 配置观察者，监听整个页面
observer.observe(document.body, { childList: true, subtree: true });

// 处理动态添加的视频
function processVideo(video) {
    video.muted = true;
    video.autoplay = true;
    video.play()
        .then(() => {
            console.log('动态视频自动播放成功，视频源：', video.src || '无 src 属性');
        })
        .catch(error => {
            console.error('动态视频自动播放失败，视频源：', video.src || '无 src 属性', error);
        });
}
