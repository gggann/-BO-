const LOCAL_SERVER = 'http://10.240.129.13';

// 요소 참조
const enableToggle = document.getElementById('enableToggle');
const serverStatus = document.getElementById('serverStatus');
const serverStatusText = document.getElementById('serverStatusText');

// 초기 상태 로드
document.addEventListener('DOMContentLoaded', async () => {
    chrome.storage.local.get(['enabled'], (result) => {
        enableToggle.checked = result.enabled !== false;
    });
    await checkServerStatus();
});

// nginx 서버 상태 확인
async function checkServerStatus() {
    try {
        const response = await fetch(`${LOCAL_SERVER}/`, {
            method: 'HEAD',
            signal: AbortSignal.timeout(3000)
        });
        serverStatus.classList.add('active');
        serverStatusText.textContent = '연결됨';
    } catch (error) {
        serverStatus.classList.remove('active');
        serverStatusText.textContent = '연결 안됨';
    }
}

// 토글 변경 이벤트
enableToggle.addEventListener('change', (e) => {
    const enabled = e.target.checked;
    chrome.storage.local.set({ enabled });

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, {
                action: 'statusChanged',
                enabled
            }).catch(() => { });
        }
    });
});

// 5초마다 서버 상태 갱신
setInterval(checkServerStatus, 5000);
