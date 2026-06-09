const axios = require('axios');
const tough = require('tough-cookie');
const fs = require('fs');
const path = require('path');

require('dotenv').config();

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

// 리뷰 동영상 엑셀 다운로드 함수
async function fetchReviewMovExcel(sessionManager, params, retryCount = 0) {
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

        // form-urlencoded 방식 파라미터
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

        console.log(`리뷰 동영상 엑셀 다운로드 요청: ${params.fromDate} ~ ${params.toDate}`);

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

        return response.data;
    } catch (error) {
        console.error(`다운로드 실패 (시도 ${retryCount + 1}/${sessionManager.maxRetries}):`, error.message);

        if (error.response && (error.response.status === 401 || error.response.status === 403)) {
            console.log('인증 실패, 세션 초기화 후 재시도');
            sessionManager.clearSession();
        }

        return fetchReviewMovExcel(sessionManager, params, retryCount + 1);
    }
}

// 메인 실행
async function main() {
    console.log('========================================');
    console.log('리뷰 동영상 엑셀 다운로드');
    console.log('========================================\n');

    // 기존 엑셀(xls/xlsx) 파일 삭제
    try {
        const files = fs.readdirSync(__dirname);
        for (const file of files) {
            if (file.startsWith('리뷰동영상_') && (file.endsWith('.xls') || file.endsWith('.xlsx'))) {
                fs.unlinkSync(path.join(__dirname, file));
                console.log(`🗑️ 기존 파일 삭제 완료: ${file}`);
            }
        }
        console.log(''); // 줄바꿈 추가
    } catch (err) {
        console.error('기존 파일 삭제 중 오류:', err.message);
    }

    const sessionManager = new SessionManager();

    // 어제 날짜 자동 계산 (YYYYMMDD 형식)
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yyyymmdd = yesterday.getFullYear().toString()
        + String(yesterday.getMonth() + 1).padStart(2, '0')
        + String(yesterday.getDate()).padStart(2, '0');
    const fromDate = yyyymmdd;
    const toDate = yyyymmdd;

    try {
        const excelBuffer = await fetchReviewMovExcel(sessionManager, {
            fromDate,
            toDate,
            dlvryBgnDate: '',
            dlvryEndDate: '',
            dispCtgr1No: '0',
            dispCtgr2No: '0',
            dispCtgr3No: '0',
            reviewType: '',
            imgYn: '',
            memNo: '',
            contMapNo: '',
            prdNo: '',
            movieEvalScore: '9999',
            sellerAgencyCd: ''
        });

        // 파일 저장
        const filename = path.join(__dirname, `리뷰동영상_${fromDate}_${toDate}.xls`);
        fs.writeFileSync(filename, Buffer.from(excelBuffer));

        console.log(`\n✅ 파일 저장 완료: ${filename}`);
        console.log(`   파일 크기: ${excelBuffer.length} bytes`);

    } catch (error) {
        console.error('\n❌ 다운로드 실패:', error.message);
        process.exit(1);
    }
}

main();
