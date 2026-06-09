"""
F5 VPN 자동 로그인 스크립트

login.txt: 1줄=사번, 2줄=비밀번호, 3줄=OTP 시크릿

[흐름] 키보드 입력 + 화면 변화 감지 + 실패 시 자동 재시도
1단계: Enter (연결) → 화면 변화 감지 후 진행
2단계: 비밀번호 붙여넣기 → Enter (로그인) → 화면 변화 감지 후 진행
3단계: OTP 토큰 로컬 생성 → 입력 → Enter (로그온)
4단계: 연결 확인 → 실패 시 종료 후 재시도 (최대 5회)
"""
import time
import sys
import os
import re
import subprocess
import multiprocessing
import pyautogui

from vpn_common import (
    read_login_info, get_otp_token, paste_text,
    get_bigip_window, activate_bigip, wait_for_screen_change,
    is_vpn_connected, stop_vpn, start_vpn_client,
    save_session_id, F5_FPC,
)

MAX_RETRIES = 5


def _fetch_session_id_worker(queue):
    script_dir = os.path.dirname(os.path.abspath(__file__))
    tmp_file = os.path.join(script_dir, "_f5fpc_info_login.txt")
    try:
        with open(tmp_file, "w") as f:
            proc = subprocess.Popen(
                [F5_FPC, "-info"],
                stdout=f,
                stderr=subprocess.PIPE,
            )
            proc.wait(timeout=60)
        with open(tmp_file, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
        for line in content.split("\n"):
            line = line.strip()
            m = re.match(r"^(\d+)\s+\d+\s+", line)
            if m:
                queue.put(m.group(1))
                break
    except Exception as e:
        queue.put(f"ERROR:{e}")
    finally:
        if os.path.exists(tmp_file):
            try:
                os.remove(tmp_file)
            except OSError:
                pass


def fetch_and_save_session_id():
    print("[Session] VPN 연결 직후 Session ID 저장 중...")
    try:
        queue = multiprocessing.Queue()
        p = multiprocessing.Process(target=_fetch_session_id_worker, args=(queue,))
        p.start()
        p.join(timeout=65)
        if p.is_alive():
            p.terminate()
            p.join()
            print("[Session] 시간 초과 — 저장 실패 (다음에 재시도)")
            return
        if not queue.empty():
            result = queue.get()
            if not result.startswith("ERROR:"):
                save_session_id(result)
                print(f"[Session] 저장 완료: {result}")
                return
        print("[Session] Session ID 가져오기 실패 (무시 가능)")
    except Exception as e:
        print(f"[Session] 오류: {e} (무시 가능)")


def is_interactive():
    """交互 터미널인지 판단 (예약 작업이면 False)"""
    return sys.stdin.isatty() and not os.environ.get("VPN_UNATTENDED")


def try_login(password, otp_secret):
    """로그인 1회 시도. 성공=True, 실패=False"""

    # ===== 1단계: VPN 클라이언트 실행 → 로그인 화면이 바로 나옴 =====
    print("[1단계] VPN 클라이언트 실행...")
    start_vpn_client()

    # 로그인 창이 나타날 때까지 대기
    print("[1단계] 로그인 화면 대기...")
    
    # ===== 1단계: 연결 버튼 누르기 =====
    step1_success = False
    for _ in range(15):
        if activate_bigip():
            time.sleep(1)
            pyautogui.press('enter')
            print("[1단계] 연결 버튼(Enter) 누름 완료")
            step1_success = True
            break
        time.sleep(1)
        
    if not step1_success:
        print("[오류] 1단계 BIG-IP 창 활성화 실패")
        return False

    # 화면 변화 대기 (연결 창 -> 비밀번호 창)
    print("[1단계 -> 2단계] 화면 전환 대기 중...")
    wait_for_screen_change(timeout=10)
    time.sleep(1)  # 화면 준비 대기 1.5 -> 0.3으로 단축

    # ===== 2단계: 비밀번호 붙여넣기 → Enter =====
    print("[2단계] 비밀번호 입력 중...")
    step2_success = False
    for _ in range(15):
        if activate_bigip():
            time.sleep(1)
            paste_text(password)
            time.sleep(0.2)
            pyautogui.press('enter')
            print("[2단계] 비밀번호 입력 및 Enter 완료")
            step2_success = True
            break
        time.sleep(1)
        
    if not step2_success:
        print("[오류] 2단계 BIG-IP 창 활성화 실패")
        return False
    
    # OTP 화면 대기
    print("[2단계 -> 3단계] OTP 화면 대기...")
    wait_for_screen_change(timeout=10)
    time.sleep(0.2)  # 화면 준비 대기 1.5 -> 0.3으로 단축

    # ===== 3단계: OTP 토큰 로컬 생성 → 붙여넣기 → Enter =====
    print("[3단계] OTP 토큰 생성 중...")
    token = get_otp_token(otp_secret)
        
    step3_success = False
    for _ in range(15):
        if activate_bigip():
            time.sleep(0.1)
            paste_text(token)
            time.sleep(0.2)
            pyautogui.press('enter')
            print("[3단계] OTP 입력 완료!")
            step3_success = True
            break
        time.sleep(1)

    if not step3_success:
        print("[오류] 3단계 BIG-IP 창 활성화 실패")
        return False

    # ===== 4단계: 연결 확인 =====
    print("[확인] VPN 연결 확인 중...")
    wait_for_screen_change(timeout=5)

    for i in range(10):
        if is_vpn_connected():
            fetch_and_save_session_id()
            return True
        print(f"[확인] ping 시도 {i+1}/10...")
        time.sleep(5)
        
    # BIG-IP 창이 아직 있으면 (= 에러 화면) 실패
    if get_bigip_window():
        print("[실패] 로그인 화면이 아직 표시됨 — 인증 실패")
        return False

    # 창이 닫혔어도 실제 연결 상태 한 번 더 확인
    if is_vpn_connected():
        fetch_and_save_session_id()
        return True

    print("[실패] BIG-IP 창은 닫혔지만 VPN 연결이 확인되지 않음")
    return False


def main():
    print("=" * 40)
    print("  F5 VPN 자동 로그인")
    print("=" * 40)
    print()

    username, password, otp_secret = read_login_info()
    if not username:
        print("[오류] login.txt를 읽을 수 없습니다 (3줄: 사번/비밀번호/OTP 시크릿)")
        if is_interactive():
            input("아무 키나 누르세요...")
        sys.exit(1)

    print(f"[정보] 사번: {username}")
    print()

    # 이미 연결되어 있으면 바로 종료
    if is_vpn_connected():
        print("[정보] VPN이 이미 연결되어 있습니다.")
        fetch_and_save_session_id()
        print()
        print("=" * 40)
        print("  VPN 연결 성공! 🎉")
        print("=" * 40)
        time.sleep(3)
        return

    for attempt in range(1, MAX_RETRIES + 1):
        if attempt > 1:
            print()
            print(f"{'=' * 40}")
            print(f"  재시도 {attempt}/{MAX_RETRIES}")
            print(f"{'=' * 40}")
            print()

        # 기존 클라이언트 종료 후 새로 시작 (연결 버튼 포커스 보장)
        print("[준비] VPN 연결 해제 후 재시작...")
        stop_vpn()

        success = try_login(password, otp_secret)

        if success:
            print()
            print("=" * 40)
            print("  VPN 연결 성공! 🎉")
            print("=" * 40)
            time.sleep(3)
            return

        print(f"[실패] {attempt}번째 시도 실패")

    print()
    print("=" * 40)
    print(f"  {MAX_RETRIES}회 모두 실패 ❌")
    print("  수동으로 연결해주세요.")
    print("=" * 40)
    if is_interactive():
        input("아무 키나 누르세요...")
    sys.exit(1)


if __name__ == "__main__":
    main()
