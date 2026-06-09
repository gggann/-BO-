# 리뷰BO크롤링

11번가 리뷰 동영상 자동 수집·관리 시스템

BO(Back Office)에서 리뷰 동영상 데이터를 수집하고, 영상·메타데이터를 일괄 다운로드하며, Chrome 확장 프로그램으로 리뷰 관리 효율을 높이는 통합 자동화 도구입니다.

---

## 📁 프로젝트 구조

```
리뷰BO크롤링/
├── auto_run.py                  # 전체 자동화 메인 스크립트
├── process_excel_videos.py      # 엑셀 기반 영상 + 메타데이터 다운로더
├── server.js                    # 리뷰 동영상 엑셀 다운로드 API 서버
├── test_product_list.js         # BO 직접 엑셀 다운로드 스크립트
├── vpn_login.py                 # F5 VPN 자동 로그인
├── vpn_logout.py                # F5 VPN 안전 연결 해제
├── vpn_common.py                # VPN 공통 모듈 (로그인/상태확인/GUI제어)
├── qingli_video.py              # 7일 이상 된 동영상 폴더 자동 삭제
├── keep_session.ps1             # 원격 데스크톱 세션 유지 스크립트
├── ext2/                        # Chrome 확장 프로그램 (리뷰 BO 관리 도우미)
├── extension/                   # Chrome 확장 프로그램 (로컬 영상 재생기)
├── run_daily.bat                # 매일 자동 실행 배치 파일
├── auto_run.bat                 # 자동화 실행 배치 파일
├── vpn_login.bat                # VPN 로그인 실행 배치 파일
└── login.txt                    # 로그인 정보 (사번/비밀번호/OTP 시크릿)
```

---

## 🚀 주요 기능

### 1. 전체 자동화 (`auto_run.py`)

전체 크롤링 파이프라인을 순차적으로 실행합니다.

| 단계 | 내용 | 설명 |
|------|------|------|
| 1단계 | API 엑셀 다운로드 | 중계 API로 어제 날짜 리뷰 엑셀 다운로드 시도 |
| 2단계 | VPN 연결 | API 실패 시 F5 VPN 자동 연결 |
| 3단계 | BO 직접 다운로드 | VPN 연결 후 BO에서 직접 엑셀 다운로드 |
| 4단계 | VPN 연결 해제 | 다운로드 완료 후 VPN 안전 해제 |
| 5단계 | 동영상 폴더 정리 | 7일 이상 된 폴더 자동 삭제 |
| 6단계 | 영상 다운로드 | 엑셀 기반 영상·메타데이터 스냅샷 생성 |

**실행 흐름:**
```
API 다운로드 시도 (VPN 없이)
  ├─ 성공 → 바로 영상 다운로드
  └─ 실패 → VPN 연결 → BO 직접 다운로드 → VPN 해제 → 영상 다운로드
```

---

### 2. 영상 + 메타데이터 다운로더 (`process_excel_videos.py`)

`리뷰동영상_*.xls` 파일에서 URL을 읽어 스냅샷을 일괄 생성합니다.

**스냅샷 구성:**
- `{contNo}.mp4` — 리뷰 영상 파일
- `product_image.jpg` — 상품 이미지
- `metadata.json` — 메타데이터 (상품명, 옵션, 리뷰 내용, URL 등)

**주요 특징:**
- 비동기 다운로드 (최대 10개 동시 처리)
- 부분 완료 상태 관리 — 이미 다운로드된 항목은 자동 스킵
- 실패 항목 자동 재시도 (실행당 2회, 최대 누적 5회)
- 손상된 영상 감지 및 복구 모드
- 프록시 서버 지원 — `snsvideo.11st.co.kr` 영상은 내부 프록시 경유
- 진행률 및 남은 시간 실시간 표시
- 크롤링 결과 로그 xlsx 자동 생성
- 실패 항목 보고서 xlsx 자동 생성

---

### 3. API 서버 (`server.js`)

BO 로그인 세션을 유지하며 리뷰 동영상 엑셀을 다운로드하는 HTTP API 서버입니다.

**API 엔드포인트:**

| 엔드포인트 | 방식 | 설명 |
|------------|------|------|
| `/` | GET | 웹 다운로드 페이지 (브라우저 UI) |
| `/api/download` | GET/POST | 리뷰 동영상 엑셀 다운로드 |
| `/api/status` | GET | 서버 상태 및 세션 정보 |

**사용 예시:**
```
GET  http://10.240.129.15:3900/api/download?fromDate=20260418&toDate=20260418
POST http://10.240.129.15:3900/api/download  {"fromDate":"20260418","toDate":"20260418"}
GET  http://10.240.129.15:3900/api/status
```

**주요 특징:**
- 세션 자동 관리 — 만료 시 자동 재로그인
- 최대 3회 재시도 로직
- 세션 만료(HTML 에러 페이지) 자동 감지
- 다운로드 파일 서버 백업 저장
- CORS 지원

---

### 4. BO 직접 다운로드 (`test_product_list.js`)

VPN 연결 상태에서 BO에 직접 로그인하여 어제 날짜 리뷰 엑셀을 다운로드합니다. `server.js`의 API가 실패할 때 대체 수단으로 사용됩니다.

---

### 5. VPN 자동 관리 (`vpn_login.py` / `vpn_logout.py` / `vpn_common.py`)

F5 VPN 연결을 자동화합니다.

**VPN 로그인 (`vpn_login.py`):**
- `login.txt`에서 사번/비밀번호/OTP 시크릿 읽기
- BIG-IP 창 자동 감지 및 활성화
- 3단계 자동 입력: 연결 → 비밀번호 → OTP
- 화면 변화 감지로 단계별 진행
- 최대 5회 자동 재시도
- Session ID 자동 저장

**VPN 로그아웃 (`vpn_logout.py`):**
- Session ID 기반 정상 연결 해제
- 실패 시 프로세스 강제 종료
- 네트워크 복원 확인

**공통 모듈 (`vpn_common.py`):**
- OTP 토큰 로컬 생성 (pyotp)
- 클립보드 붙여넣기 입력
- BIG-IP 창 감지 및 활성화 (Win32 API)
- 화면 변화 감지 (스크린샷 해시 비교)
- VPN 연결 상태 확인 (내부 IP ping)

---

### 6. 동영상 폴더 정리 (`qingli_video.py`)

`E:\nginx-1.20.2\dist\review` 경로에서 **7일 이상 된 폴더**를 자동으로 삭제하여 디스크 공간을 관리합니다.

---

### 7. Chrome 확장 프로그램

#### 7-1. 리뷰 BO 관리 도우미 (`ext2/`)

BO(Back Office) 페이지에 기능을 추가하는 확장 프로그램입니다.

| 기능 | 설명 |
|------|------|
| 일괄 페이지 크기 지정 | 페이지당 표시 개수를 자유롭게 입력 |
| 일괄통과 / 일괄불합격 | 선택된 리뷰를 한 번에 승인/반려 |
| 반전선택 | 체크박스 전체 반전 |
| 리뷰번호 → 상품번호 검색 | 리뷰 번호로 상품 번호를 빠르게 조회 |
| 검색결과 건수 실시간 표시 | 이미지 수 기반으로 검색 결과 건수 업데이트 |
| 리뷰 일괄 열기 | 링크 목록을 입력하고 개수/지연시간을 지정하여 순차적으로 탭 열기 |
| 리뷰 일괄 보기 | 여러 리뷰를 iframe으로 한 페이지에 종합 표시 |
| 동영상 자동재생 | 탭 활성 시 자동 재생, 비활성 시 일시정지 |

#### 7-2. 로컬 영상 재생기 (`extension/`)

11번가 리뷰 상세 페이지에서 동영상을 로컬 서버 영상으로 교체하여 재생합니다. 트래픽을 절약하고 로딩 속도를 개선합니다.

---

### 8. 원격 데스크톱 세션 유지 (`keep_session.ps1`)

원격 데스크톱 환경에서 GUI 세션이 잠기지 않도록 유지하는 PowerShell 스크립트입니다. 자동화 작업이 중단되지 않도록 백그라운드에서 실행합니다.

---

## ⚙️ 설치 및 설정

### 사전 요구사항

- **Python 3.10+** (venv 권장)
- **Node.js 18+**
- **F5 VPN Client** (`C:\Program Files (x86)\F5 VPN\f5fpc.exe`)
- **Chrome** (확장 프로그램 사용 시)

### Python 패키지 설치

```bash
pip install pandas aiohttp aiofiles openpyxl numpy opencv-python lxml pyotp pyautogui pyperclip pygetwindow requests
```

### Node.js 패키지 설치

```bash
npm install
```

### 환경 설정

1. **`login.txt` 생성** (VPN 자동 로그인용):
```
사번
비밀번호
OTP_시크릿키
```

2. **`.env` 파일 생성** (API 서버용):
```
PORT=3900
LOGIN_USERNAME=PP31005
LOGIN_PASSWORD=your_password
SESSION_TIMEOUT=1800000
MAX_RETRIES=3
```

3. **Chrome 확장 프로그램 설치**:
   - Chrome → `chrome://extensions/` → 개발자 모드 → "압축해제된 확장 프로그램을 로드합니다"
   - `ext2/` 폴더 선택 (BO 관리 도우미)
   - `extension/` 폴더 선택 (로컬 영상 재생기)

---

## 📋 실행 방법

### 전체 자동화 실행
```bash
python auto_run.py
```

### 개별 실행

```bash
# API 서버 시작
node server.js

# VPN 로그인
python vpn_login.py

# VPN 로그아웃
python vpn_logout.py

# 영상 다운로드
python process_excel_videos.py

# 동영상 폴더 정리
python qingli_video.py
```

### 예약 작업 등록
`run_daily.bat`을 Windows 작업 스케줄러에 등록하면 매일 자동으로 실행됩니다.

---

## 🔧 설정값

| 항목 | 기본값 | 설명 |
|------|--------|------|
| `MAX_CONCURRENT` | 10 | 영상 동시 다운로드 수 |
| `MAX_RETRY` | 2 | 실행당 재시도 라운드 수 |
| `MAX_TOTAL_RETRIES` | 5 | 누적 최대 재시도 횟수 |
| `MAX_AGE_DAYS` | 7 | 폴더 보관 기간 (일) |
| `BASE_SAVE_DIR` | `E:\nginx-1.20.2\dist\review` | 영상 저장 경로 |
| `API_HOST` | `http://10.240.129.15:3900` | 중계 API 서버 주소 |
| `PROXY_IP` | `14.137.247.71` | 영상 다운로드 프록시 서버 |
| `MIN_FILE_SIZE` | 10240 (10KB) | 정상 엑셀 최소 크기 |

---

## 📊 출력 파일

### 영상 스냅샷
```
E:\nginx-1.20.2\dist\review\
└── {contNo}/
    ├── {contNo}.mp4           # 리뷰 영상
    ├── product_image.jpg      # 상품 이미지
    └── metadata.json          # 메타데이터
```

### metadata.json 구조
```json
{
  "schema_version": 1,
  "cont_no": "12345678",
  "page_url": "https://...",
  "crawl_time": "2026-04-18T10:30:00",
  "product": {
    "name": "상품명",
    "option": "옵션정보",
    "image_source_url": "https://...",
    "image_local_url": "http://10.240.129.13/review/12345678/product_image.jpg"
  },
  "review": {
    "text": "리뷰 내용..."
  },
  "video": {
    "source_urls": ["https://..."],
    "local_file": "12345678.mp4",
    "local_url": "http://10.240.129.13/review/12345678/12345678.mp4"
  },
  "status": {
    "metadata_ok": true,
    "image_ok": true,
    "video_ok": true,
    "retry_count": 0
  }
}
```

### 로그 파일
- `영상크롤링로그/영상크롤링로그_YYYYMMDD.xlsx` — 전체 크롤링 결과
- `영상크롤링로그/영상실패_YYYYMMDD_HHMMSS.xlsx` — 실패 항목 상세 보고서

---

## 🔒 보안

- `login.txt`, `logout.txt`, `.env` 파일은 `.gitignore`에 포함되어 GitHub에 업로드되지 않습니다.
- OTP 토큰은 로컬에서 생성되어 네트워크 전송이 없습니다.
- VPN 세션 ID는 자동 저장/관리됩니다.

---

## 🛠 기술 스택

| 분류 | 기술 |
|------|------|
| 크롤링 | Python, aiohttp, pandas, lxml |
| 서버 | Node.js, Express, axios |
| GUI 자동화 | pyautogui, pyperclip, pygetwindow, Win32 API |
| VPN | F5 VPN CLI, pyotp |
| 브라우저 확장 | Chrome Extension Manifest V3 |
| 영상 처리 | OpenCV (cv2) |
| 엑셀 처리 | openpyxl, pandas |
