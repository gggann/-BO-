"""
전체 자동화 스크립트
1) API로 엑셀 다운로드 시도 (VPN 없이)
   성공 → 바로 영상 다운로드 + AI 채점
   실패 → VPN 연결 후 BO 직접 다운로드
2) 영상 다운로드 (process_excel_videos.py)
3) AI 채점 (리뷰 AI 정식버전/main.py)
"""
import subprocess
import sys
import os
import time
import requests

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
API_HOST = 'http://10.240.129.15:3900'
MIN_FILE_SIZE = 10240  # 10KB 미만은 정상 엑션이 아님

AI_SCORING_DIR = r"E:\nginx-1.20.2\dist\리뷰 AI 정식버전2"


def get_yesterday():
    """어제 날짜를 YYYYMMDD 형식으로 반환"""
    from datetime import date, timedelta
    d = date.today() - timedelta(days=1)
    return d.strftime('%Y%m%d')


def clean_old_excel():
    """기존 리뷰동영상 엑셀 파일 삭제"""
    for f in os.listdir(SCRIPT_DIR):
        if f.startswith('리뷰동영상_') and (f.endswith('.xls') or f.endswith('.xlsx')):
            try:
                os.remove(os.path.join(SCRIPT_DIR, f))
                print(f"  기존 파일 삭제: {f}")
            except OSError:
                pass


def try_api_download():
    """
    중계 API로 엑셀 다운로드 시도.
    성공하면 저장된 파일 경로 반환, 실패하면 None 반환.
    """
    yesterday = get_yesterday()
    url = f'{API_HOST}/api/download?fromDate={yesterday}&toDate={yesterday}'

    print(f'  API 요청: {url}')

    try:
        resp = requests.get(url, timeout=120)
    except requests.RequestException as e:
        print(f'  API 연결 실패: {e}')
        return None

    if resp.status_code != 200:
        print(f'  API 응답 코드: {resp.status_code}')
        return None

    data = resp.content
    size = len(data)

    # HTML 에러 페이지인지 확인 (BO 로그인 리다이렉트 등)
    if size < MIN_FILE_SIZE:
        print(f'  API 응답 크기 {size} bytes — 정상 엑셀이 아님')
        # 내용이 HTML인지 확인
        try:
            text = data.decode('utf-8', errors='replace')[:200]
        except Exception:
            text = ''
        if '<html' in text.lower() or '<!doctype' in text.lower():
            print(f'  API가 HTML 에러 페이지를 반환 (세션 만료 등)')
        return None

    # Content-Disposition에서 파일명 추출
    disposition = resp.headers.get('content-disposition', '')
    filename = None
    import re
    m = re.search(r"filename\*=UTF-8''(.+)", disposition)
    if m:
        from urllib.parse import unquote
        filename = unquote(m.group(1))
    else:
        m = re.search(r'filename="?([^"]+)"?$', disposition)
        if m:
            filename = m.group(1)
    if not filename:
        filename = f'리뷰동영상_{yesterday}_{yesterday}.xls'

    # 저장
    filepath = os.path.join(SCRIPT_DIR, filename)
    with open(filepath, 'wb') as f:
        f.write(data)

    print(f'  API 다운로드 성공: {filename} ({size / 1024:.1f} KB)')
    return filepath


def run_step(name, command, cwd=None, timeout=600):
    print()
    print("=" * 60)
    print(f"  [{name}] 시작")
    print("=" * 60)
    print()

    start = time.time()

    try:
        result = subprocess.run(
            command,
            cwd=cwd or SCRIPT_DIR,
            timeout=timeout,
        )
        elapsed = time.time() - start

        if result.returncode != 0:
            print()
            print(f"[{name}] 실패 (종료 코드: {result.returncode}, {elapsed:.1f}초)")
            return False

        print()
        print(f"[{name}] 완료 ({elapsed:.1f}초)")
        return True

    except subprocess.TimeoutExpired:
        print(f"[{name}] 시간 초과 ({timeout}초)")
        return False
    except Exception as e:
        print(f"[{name}] 오류: {e}")
        return False


def main():
    print()
    print("#" * 60)
    print("  전체 자동화 시작")
    print("#" * 60)
    print()

    vpn_connected = False

    try:
        # ===== 1단계: API 다운로드 시도 (VPN 없이) =====
        print("[1단계] API로 엑셀 다운로드 시도...")
        clean_old_excel()

        excel_path = try_api_download()

        if excel_path:
            # API 성공 — VPN 없이 바로 진행
            print()
            print(f"[API 성공] VPN 없이 바로 진행합니다.")

        else:
            # API 실패 — VPN 연결 후 BO 직접 다운로드
            print()
            print("[API 실패] VPN 연결 후 BO 직접 다운로드를 시도합니다.")

            # ===== 2단계: VPN 연결 =====
            ok = run_step(
                "2단계: VPN 연결",
                [sys.executable, os.path.join(SCRIPT_DIR, "vpn_login.py")],
            )
            if not ok:
                print("[중단] VPN 연결 실패")
                sys.exit(1)

            vpn_connected = True

            # ===== 3단계: BO 직접 엑셀 다운로드 =====
            ok = run_step(
                "3단계: BO 직접 엑셀 다운로드",
                ["node", os.path.join(SCRIPT_DIR, "test_product_list.js")],
            )
            if not ok:
                print("[경고] 엑셀 다운로드 실패 — 계속 진행합니다.")

            # ===== 5단계: VPN 연결 해제 (최대 1회, 30초 타임아웃) =====
            ok = run_step(
                "5단계: VPN 연결 해제",
                [sys.executable, os.path.join(SCRIPT_DIR, "vpn_logout.py")],
                timeout=30,
            )
            vpn_connected = False

            if not ok:
                print("[경고] VPN 연결 해제 실패 — VPN 상태로 계속 진행합니다.")

        # ===== 동영상 폴더 정리 (공통) =====
        ok = run_step(
            "동영상 폴더 정리",
            [sys.executable, os.path.join(SCRIPT_DIR, "qingli_video.py")],
        )
        if not ok:
            print("[경고] 폴더 정리 실패 — 계속 진행합니다.")

        # ===== 영상 다운로드 =====
        ok = run_step(
            "영상 다운로드",
            [sys.executable, os.path.join(SCRIPT_DIR, "process_excel_videos.py")],
            timeout=21600,
        )
        if not ok:
            print("[경고] 영상 다운로드 실패.")

        # ===== 7단계: AI 채점 =====
        print()
        print("[대기] 3초 후 AI 채점을 시작합니다...")
        time.sleep(3)

        ok = run_step(
            "AI 채점",
            [sys.executable, os.path.join(AI_SCORING_DIR, "main.py")],
            cwd=AI_SCORING_DIR,
            timeout=21600,
        )
        if not ok:
            print("[경고] AI 채점 실패.")

    except KeyboardInterrupt:
        print()
        print("[중단] 사용자가 Ctrl+C로 중단했습니다.")
        if vpn_connected:
            print("[알림] VPN이 연결된 상태입니다. 수동으로 해제하세요.")

    print()
    print("#" * 60)
    print("  전체 자동화 종료")
    print("#" * 60)
    print()

    if sys.stdin.isatty():
        input("아무 키나 누르세요...")


if __name__ == "__main__":
    main()
