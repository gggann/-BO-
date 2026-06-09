// popup.js with detailed comments (커스텀 열기 기능을 기존 열기 버튼으로 통합)

// 상태 저장을 위한 초기 객체
let batchState = { links: [], index: 0, contentHash: "" };

// 단축키 이벤트 핸들러 - 열기/리셋
function handleKeyDown(event) {
  // Ctrl 또는 Cmd + E => 열기
  if ((event.ctrlKey || event.metaKey) && (event.key === 'e' || event.key === 'E')) {
    event.preventDefault();
    document.getElementById('openBtn').click();
  }
  // Ctrl 또는 Cmd + Q => 리셋
  if ((event.ctrlKey || event.metaKey) && (event.key === 'q' || event.key === 'Q')) {
    event.preventDefault();
    document.getElementById('resetBtn').click();
  }
}

// DOM 로드 후 이벤트 연결 및 상태 초기화
document.addEventListener('DOMContentLoaded', () => {
  // 크롬 저장소에서 이전 상태/지연시간/링크 목록 불러오기
  chrome.storage.local.get(['delay', 'batchState', 'linksContent', 'customCount'], ({ delay, batchState: savedState, linksContent, customCount }) => {
    if (delay !== undefined) document.getElementById('delay').value = delay;
    if (savedState) batchState = savedState;
    if (linksContent !== undefined) document.getElementById('links').value = linksContent;
    if (customCount !== undefined) document.getElementById('customCount').value = customCount;
  updateLinkCounter();
});


  // 리셋 버튼 이벤트 연결
  document.getElementById('resetBtn').addEventListener('click', resetState);

  // 입력된 링크 변경 시 로컬 스토리지에 자동 저장
  document.getElementById('links').addEventListener('input', function () {
    chrome.storage.local.set({ linksContent: this.value });
  });

  // 기존 열기 버튼을 커스텀 열기 기능으로 변경
  document.getElementById('openBtn').addEventListener('click', () => {
  const count = parseInt(document.getElementById('customCount').value, 10);
  if (isNaN(count) || count <= 0) return alert('유효한 숫자를 입력해주세요.');
  chrome.storage.local.set({ customCount: count }); // ✅ 입력값 저장
  openLinksByCount(count);
  window.close();
});


  // 단축키 등록
  document.addEventListener('keydown', handleKeyDown);
});

// 팝업이 닫힐 때 단축키 제거
window.addEventListener('beforeunload', () => {
  document.removeEventListener('keydown', handleKeyDown);
});

// 상태 초기화 및 저장소 클리어
function resetState() {
  document.getElementById('links').value = '';
  batchState = { links: [], index: 0, contentHash: "" };
  chrome.storage.local.set({ batchState, linksContent: '' });
  updateLinkCounter(); // 카운터도 초기화
}

// 간단한 텍스트 해시 생성 (링크 리스트 변경 감지용)
function generateHash(content) {
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    hash = ((hash << 5) - hash) + content.charCodeAt(i);
    hash |= 0;
  }
  return hash.toString();
}

// 링크 수 상태 UI에 표시
function updateLinkCounter() {
  const total = batchState.links.length;
  const opened = Math.min(batchState.index, total);
  document.getElementById('linkCounter').textContent = `현재 열린 링크 수: ${opened} / ${total}`;
}

// 링크 열기 함수 (개수 지정 가능)
function openLinksByCount(count) {
  const raw = document.getElementById('links').value;
  const delay = parseInt(document.getElementById('delay').value, 10) || 0;
  chrome.storage.local.set({ delay, linksContent: raw });

  // URL 파싱 및 정규화
  const normalizedRaw = raw.replace(/\s+/g, ' ').trim();
  const allLinks = normalizedRaw.split(/\s+/).map(s => s.trim()).filter(s => /^https?:\/\//i.test(s));

  // 해시가 다르면 새로 시작
  const currentHash = generateHash(normalizedRaw);
  if (batchState.contentHash !== currentHash) {
    batchState = { links: allLinks, index: 0, contentHash: currentHash };
  }

  const startIndex = batchState.index;
  const endIndex = Math.min(startIndex + count, batchState.links.length);
  const linksToOpen = batchState.links.slice(startIndex, endIndex);

  // 열 링크가 더 이상 없을 때
  if (linksToOpen.length === 0) {
    alert('모든 링크를 열었습니다!');
    resetState();
    return;
  }

  // 백그라운드에 열기 요청 보내기
  chrome.runtime.sendMessage({ action: 'openLinks', links: linksToOpen, delay });

  // 다음 인덱스로 이동
  batchState.index = endIndex;
  chrome.storage.local.set({ batchState });
  updateLinkCounter();
}
