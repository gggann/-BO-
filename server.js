const axios = require('axios');
const tough = require('tough-cookie');
const http = require('http');
const fs = require('fs');
const path = require('path');

require('dotenv').config();

const PORT = parseInt(process.env.PORT) || 3900;

// 세션 매니저
class SessionManager {
    constructor() {
        this.token = null;
        this.cookies = null;
        this.loginTime = null;
        this.isLoggingIn = false;
        this.sessionTimeout = parseInt(process.env.SESSION_TIMEOUT) || 30 * 60 * 1000;
        this.maxRetries = parseInt(process.env.MAX_RETRIES) || 3;
        this.username = process.env.LOGIN_USERNAME || 'PP31005';
        this.password = process.env.LOGIN_PASSWORD || 'chldofks-147';
    }

    isSessionValid() {
        if (!this.token || !this.cookies || !this.loginTime) return false;
        if (Date.now() - this.loginTime > this.sessionTimeout) {
            console.log('세션 만료, 재로그인 필요');
            return false;
        }
        return true;
    }

    async login() {
        if (this.isLoggingIn) {
            while (this.isLoggingIn) await new Promise(r => setTimeout(r, 100));
            return this.isSessionValid();
        }
        this.isLoggingIn = true;
        try {
            console.log('로그인 중...');
            const response = await axios.post('https://redbo.11st.co.kr/api/v1/user/login', {
                username: this.username,
                password: this.password
            }, {
                headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
                withCredentials: true,
                timeout: 10000
            });
            this.token = response.data.token;
            this.cookies = response.headers['set-cookie'];
            this.loginTime = Date.now();
            console.log('로그인 성공!');
            return true;
        } catch (error) {
            console.error('로그인 실패:', error.message);
            this.clearSession();
            throw error;
        } finally {
            this.isLoggingIn = false;
        }
    }

    async ensureValidSession() {
        if (!this.isSessionValid()) await this.login();
        return { token: this.token, cookies: this.cookies };
    }

    clearSession() {
        this.token = null;
        this.cookies = null;
        this.loginTime = null;
    }
}

const sessionManager = new SessionManager();

// 리뷰 동영상 엑셀 다운로드 함수
async function fetchReviewMovExcel(params, retryCount = 0) {
    if (retryCount >= sessionManager.maxRetries) {
        throw new Error('리뷰 동영상 엑셀 다운로드 실패: 최대 재시도 횟수 초과');
    }

    try {
        const { token, cookies } = await sessionManager.ensureValidSession();

        const jar = new tough.CookieJar();
        if (cookies) {
            cookies.forEach(cookie => {
                try {
                    jar.setCookie(tough.Cookie.parse(cookie), 'https://bo.11st.co.kr');
                } catch (err) { }
            });
        }

        const formData = new URLSearchParams();
        formData.append('fromDate', params.fromDate || '');
        formData.append('toDate', params.toDate || '');
        formData.append('dlvryBgnDate', params.dlvryBgnDate || '');
        formData.append('dlvryEndDate', params.dlvryEndDate || '');
        formData.append('dispCtgr1No', params.dispCtgr1No || '0');
        formData.append('dispCtgr2No', params.dispCtgr2No || '0');
        formData.append('dispCtgr3No', params.dispCtgr3No || '0');
        formData.append('reviewType', params.reviewType || '');
        formData.append('imgYn', params.imgYn || '');
        formData.append('memNo', params.memNo || '');
        formData.append('contMapNo', params.contMapNo || '');
        formData.append('prdNo', params.prdNo || '');
        formData.append('movieEvalScore', params.movieEvalScore || '9999');
        formData.append('sellerAgencyCd', params.sellerAgencyCd || '');

        console.log(`[${new Date().toLocaleString()}] 리뷰 동영상 엑셀 다운로드 요청: ${params.fromDate} ~ ${params.toDate}`);

        const response = await axios.post(
            'https://bo.11st.co.kr/review/ReviewMovAction.tmall?method=getRevieMovExcel',
            formData.toString(),
            {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Cookie': jar.getCookieStringSync('https://bo.11st.co.kr'),
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                    'Referer': 'https://bo.11st.co.kr/review/ReviewMovAction.tmall'
                },
                responseType: 'arraybuffer',
                timeout: 60000
            }
        );

        const data = response.data;

        // BO 서버가 세션 만료 시 HTTP 200 + HTML 에러 페이지를 반환하는지 확인
        if (data.length < 10240) {
            try {
                const text = Buffer.from(data).toString('utf-8').substring(0, 500).toLowerCase();
                if (text.includes('<html') || text.includes('<!doctype') || text.includes('duplicatelogin')) {
                    console.error(`세션 만료 감지: BO가 HTML 에러 페이지 반환 (${data.length} bytes)`);
                    sessionManager.clearSession();
                    throw new Error('BO 세션 만료 - 재로그인 필요');
                }
            } catch (e) {
                if (e.message === 'BO 세션 만료 - 재로그인 필요') throw e;
            }
        }

        return data;
    } catch (error) {
        console.error(`다운로드 실패 (시도 ${retryCount + 1}/${sessionManager.maxRetries}):`, error.message);
        if (error.response && (error.response.status === 401 || error.response.status === 403)) {
            console.log('인증 실패, 세션 초기화 후 재시도');
            sessionManager.clearSession();
        }
        return fetchReviewMovExcel(params, retryCount + 1);
    }
}

// 날짜 문자열 파싱 (YYYYMMDD)
function parseDate(str) {
    if (!str || !/^\d{8}$/.test(str)) return null;
    const y = parseInt(str.substring(0, 4));
    const m = parseInt(str.substring(4, 6));
    const d = parseInt(str.substring(6, 8));
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return dt;
}

// 어제 날짜 (YYYYMMDD)
function getYesterday() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.getFullYear().toString()
        + String(d.getMonth() + 1).padStart(2, '0')
        + String(d.getDate()).padStart(2, '0');
}

// URL 파싱
function parseUrl(url) {
    const result = {};
    const [pathname, query] = url.split('?');
    result.pathname = pathname;
    result.query = {};
    if (query) {
        query.split('&').forEach(pair => {
            const [key, val] = pair.split('=');
            result.query[decodeURIComponent(key)] = decodeURIComponent(val || '');
        });
    }
    return result;
}

// JSON 응답
function sendJson(res, statusCode, data) {
    const body = JSON.stringify(data, null, 2);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
    });
    res.end(body);
}

// HTTP 서버
const server = http.createServer(async (req, res) => {
    const { pathname, query } = parseUrl(req.url);

    // CORS preflight
    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        });
        res.end();
        return;
    }

    // POST 다운로드 (JSON body 지원)
    if (pathname === '/api/download' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', async () => {
            try {
                let postParams = {};
                if (body) {
                    try { postParams = JSON.parse(body); } catch { postParams = {}; }
                }
                const fromDate = postParams.fromDate || query.fromDate || getYesterday();
                const toDate = postParams.toDate || query.toDate || fromDate;

                if (!parseDate(fromDate) || !parseDate(toDate)) {
                    sendJson(res, 400, { error: '날짜 형식 오류. YYYYMMDD 형식으로 입력하세요.', example: '/api/download?fromDate=20260418&toDate=20260418' });
                    return;
                }

                const excelBuffer = await fetchReviewMovExcel({
                    fromDate, toDate,
                    dlvryBgnDate: postParams.dlvryBgnDate || query.dlvryBgnDate || '',
                    dlvryEndDate: postParams.dlvryEndDate || query.dlvryEndDate || '',
                    dispCtgr1No: postParams.dispCtgr1No || query.dispCtgr1No || '0',
                    dispCtgr2No: postParams.dispCtgr2No || query.dispCtgr2No || '0',
                    dispCtgr3No: postParams.dispCtgr3No || query.dispCtgr3No || '0',
                    reviewType: postParams.reviewType || query.reviewType || '',
                    imgYn: postParams.imgYn || query.imgYn || '',
                    memNo: postParams.memNo || query.memNo || '',
                    contMapNo: postParams.contMapNo || query.contMapNo || '',
                    prdNo: postParams.prdNo || query.prdNo || '',
                    movieEvalScore: postParams.movieEvalScore || query.movieEvalScore || '9999',
                    sellerAgencyCd: postParams.sellerAgencyCd || query.sellerAgencyCd || ''
                });

                const filename = `리뷰동영상_${fromDate}_${toDate}.xls`;

                // 서버에도 백업 저장
                const savePath = path.join(__dirname, 'downloads');
                if (!fs.existsSync(savePath)) fs.mkdirSync(savePath, { recursive: true });
                const filePath = path.join(savePath, filename);
                const fileExists = fs.existsSync(filePath);
                fs.writeFileSync(filePath, Buffer.from(excelBuffer));
                console.log(fileExists ? `기존 파일 덮어쓰기: ${filePath}` : `새 파일 저장: ${filePath}`);

                // 클라이언트에 다운로드 응답
                res.writeHead(200, {
                    'Content-Type': 'application/vnd.ms-excel',
                    'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
                    'Content-Length': excelBuffer.length,
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Expose-Headers': 'Content-Disposition'
                });
                res.end(Buffer.from(excelBuffer));
                console.log(`[${new Date().toLocaleString()}] 클라이언트 다운로드 완료: ${filename} (${excelBuffer.length} bytes)`);

            } catch (error) {
                console.error('다운로드 에러:', error.message);
                sendJson(res, 500, { error: '다운로드 실패', detail: error.message });
            }
        });
        return;
    }

    // GET 다운로드 (브라우저에서 바로 접근)
    if (pathname === '/api/download' && req.method === 'GET') {
        try {
            const fromDate = query.fromDate || getYesterday();
            const toDate = query.toDate || fromDate;

            if (!parseDate(fromDate) || !parseDate(toDate)) {
                sendJson(res, 400, { error: '날짜 형식 오류. YYYYMMDD 형식으로 입력하세요.', example: '/api/download?fromDate=20260418&toDate=20260418' });
                return;
            }

            const excelBuffer = await fetchReviewMovExcel({
                fromDate, toDate,
                dlvryBgnDate: query.dlvryBgnDate || '',
                dlvryEndDate: query.dlvryEndDate || '',
                dispCtgr1No: query.dispCtgr1No || '0',
                dispCtgr2No: query.dispCtgr2No || '0',
                dispCtgr3No: query.dispCtgr3No || '0',
                reviewType: query.reviewType || '',
                imgYn: query.imgYn || '',
                memNo: query.memNo || '',
                contMapNo: query.contMapNo || '',
                prdNo: query.prdNo || '',
                movieEvalScore: query.movieEvalScore || '9999',
                sellerAgencyCd: query.sellerAgencyCd || ''
            });

            const filename = `리뷰동영상_${fromDate}_${toDate}.xls`;

            // 서버 백업 저장
            const savePath = path.join(__dirname, 'downloads');
            if (!fs.existsSync(savePath)) fs.mkdirSync(savePath, { recursive: true });
            const filePath = path.join(savePath, filename);
            const fileExists = fs.existsSync(filePath);
            fs.writeFileSync(filePath, Buffer.from(excelBuffer));
            console.log(fileExists ? `기존 파일 덮어쓰기: ${filePath}` : `새 파일 저장: ${filePath}`);

            // 클라이언트에 다운로드
            res.writeHead(200, {
                'Content-Type': 'application/vnd.ms-excel',
                'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
                'Content-Length': excelBuffer.length,
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Expose-Headers': 'Content-Disposition'
            });
            res.end(Buffer.from(excelBuffer));
            console.log(`[${new Date().toLocaleString()}] 클라이언트 다운로드 완료: ${filename} (${excelBuffer.length} bytes)`);

        } catch (error) {
            console.error('다운로드 에러:', error.message);
            sendJson(res, 500, { error: '다운로드 실패', detail: error.message });
        }
        return;
    }

    // 상태 확인
    if (pathname === '/api/status') {
        sendJson(res, 200, {
            status: 'running',
            sessionValid: sessionManager.isSessionValid(),
            serverTime: new Date().toLocaleString(),
            yesterday: getYesterday(),
            usage: {
                default: `http://<서버IP>:${PORT}/api/download`,
                withDate: `http://<서버IP>:${PORT}/api/download?fromDate=20260418&toDate=20260418`
            }
        });
        return;
    }

    // 사용법 페이지 (브라우저에서 접속 시)
    if (pathname === '/' || pathname === '') {
        const yesterday = getYesterday();
        const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<title>리뷰 동영상 엑셀 다운로드</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Malgun Gothic', sans-serif; background: #f5f5f5; padding: 40px; }
  .container { max-width: 700px; margin: 0 auto; background: #fff; border-radius: 8px; padding: 30px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
  h1 { color: #333; margin-bottom: 20px; font-size: 22px; }
  .form-group { margin-bottom: 15px; }
  label { display: block; margin-bottom: 5px; font-weight: bold; color: #555; }
  input[type="date"] { width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 4px; font-size: 14px; }
  button { background: #1a73e8; color: #fff; border: none; padding: 12px 30px; border-radius: 4px; font-size: 16px; cursor: pointer; margin-top: 10px; }
  button:hover { background: #1557b0; }
  button:disabled { background: #ccc; cursor: not-allowed; }
  .info { background: #e8f0fe; padding: 15px; border-radius: 4px; margin-top: 20px; font-size: 13px; color: #333; }
  .info code { background: #d0e0ff; padding: 2px 6px; border-radius: 3px; font-size: 12px; }
  .status { margin-top: 10px; font-size: 13px; color: #888; }
  #result { margin-top: 15px; padding: 10px; border-radius: 4px; display: none; }
  .success { background: #d4edda; color: #155724; }
  .error { background: #f8d7da; color: #721c24; }
</style>
</head>
<body>
<div class="container">
  <h1>리뷰 동영상 엑셀 다운로드</h1>
  <div class="form-group">
    <label>시작일 (fromDate)</label>
    <input type="date" id="fromDate" value="${yesterday.substring(0,4)}-${yesterday.substring(4,6)}-${yesterday.substring(6,8)}">
  </div>
  <div class="form-group">
    <label>종료일 (toDate)</label>
    <input type="date" id="toDate" value="${yesterday.substring(0,4)}-${yesterday.substring(4,6)}-${yesterday.substring(6,8)}">
  </div>
  <button id="btn" onclick="download()">다운로드</button>
  <div id="result"></div>
  <div class="status" id="status"></div>

  <div class="info">
    <strong>API 사용법:</strong><br><br>
    GET: <code>http://${req.headers.host || 'localhost:' + PORT}/api/download?fromDate=YYYYMMDD&amp;toDate=YYYYMMDD</code><br>
    POST: <code>POST http://${req.headers.host || 'localhost:' + PORT}/api/download</code> with JSON body<br>
    상태: <code>http://${req.headers.host || 'localhost:' + PORT}/api/status</code><br><br>
    <strong>기본값:</strong> 날짜 미지정시 어제 날짜(${yesterday})로 자동 설정
  </div>
</div>
<script>
function dateToStr(d) {
  return d.replace(/-/g, '');
}

async function download() {
  const btn = document.getElementById('btn');
  const result = document.getElementById('result');
  const status = document.getElementById('status');
  const from = dateToStr(document.getElementById('fromDate').value);
  const to = dateToStr(document.getElementById('toDate').value);

  btn.disabled = true;
  btn.textContent = '다운로드 중...';
  result.style.display = 'none';
  status.textContent = '서버에서 엑셀 파일을 가져오는 중입니다...';

  try {
    const resp = await fetch('/api/download?fromDate=' + from + '&toDate=' + to);
    if (!resp.ok) {
      const err = await resp.json();
      throw new Error(err.detail || err.error || '다운로드 실패');
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '리뷰동영상_' + from + '_' + to + '.xls';
    a.click();
    URL.revokeObjectURL(url);

    result.className = 'success';
    result.textContent = '다운로드 완료! 파일 크기: ' + blob.size + ' bytes';
    result.style.display = 'block';
    status.textContent = '';
  } catch(e) {
    result.className = 'error';
    result.textContent = '오류: ' + e.message;
    result.style.display = 'block';
    status.textContent = '';
  } finally {
    btn.disabled = false;
    btn.textContent = '다운로드';
  }
}
</script>
</body>
</html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
    }

    // 404
    sendJson(res, 404, { error: 'Not Found', endpoints: { '/': '사용법 페이지', '/api/download': '엑셀 다운로드 (GET/POST)', '/api/status': '서버 상태' } });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log('========================================');
    console.log('리뷰 동영상 엑셀 다운로드 API 서버');
    console.log('========================================');
    console.log(`서버 시작: http://0.0.0.0:${PORT}`);
    console.log(`브라우저 접속: http://localhost:${PORT}`);
    console.log(`다운로드 API: http://localhost:${PORT}/api/download`);
    console.log('========================================\n');
});
