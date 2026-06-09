"""
VPN 공통 모듈 — vpn_login.py / vpn_watchdog.py 공유 함수
"""
import subprocess
import time
import hashlib
import pyotp
import pyautogui
import pyperclip
import pygetwindow as gw
import os
import sys
import ctypes

pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.05

# ── 설정 ──
SCRIPT_DIR = os.path.dirname(os.path.abspath(sys.argv[0]))
LOGIN_FILE = os.path.join(SCRIPT_DIR, "login.txt")
F5_FPC = r"C:\Program Files (x86)\F5 VPN\f5fpc.exe"
VPN_SERVER = "https://vpn.11stcorp.com"
SESSION_FILE = os.path.join(SCRIPT_DIR, "logout.txt")


def save_session_id(session_id):
    with open(SESSION_FILE, "w", encoding="utf-8") as f:
        f.write(session_id)


def load_session_id():
    if not os.path.exists(SESSION_FILE):
        return None
    try:
        with open(SESSION_FILE, "r", encoding="utf-8") as f:
            sid = f.read().strip()
        return sid if sid else None
    except Exception:
        return None


# ── 로그인 정보 ──

def read_login_info():
    """login.txt에서 사번/비밀번호/OTP 시크릿 읽기 (3줄). 상위 디렉토리도 확인."""
    file_candidates = [
        LOGIN_FILE, # 기존 위치
        os.path.join(os.path.dirname(SCRIPT_DIR), "login.txt") # 상위 디렉토리
    ]
    
    login_path = None
    for path in file_candidates:
        if os.path.exists(path):
            login_path = path
            break
            
    if not login_path:
        return None, None, None

    with open(login_path, "r", encoding="utf-8") as f:
        lines = [line.strip() for line in f.readlines() if line.strip()]

    if len(lines) < 3:
        return None, None, None

    return lines[0], lines[1], lines[2]  # username, password, otp_secret


# ── OTP ──

def get_otp_token(otp_secret):
    """pyotp로 TOTP 토큰 로컬 생성 (네트워크 불필요)"""
    try:
        totp = pyotp.TOTP(otp_secret.upper())
        return totp.now()
    except Exception as e:
        print(f"[오류] OTP 토큰 생성 실패: {e}")
        return None


# ── GUI 제어 ──

def paste_text(text):
    """클립보드 붙여넣기로 즉시 입력"""
    pyperclip.copy(text)
    time.sleep(0.05)
    pyautogui.keyDown('ctrl')
    time.sleep(0.02)
    pyautogui.press('v')
    time.sleep(0.02)
    pyautogui.keyUp('ctrl')


def get_bigip_window():
    """BIG-IP 창 객체 반환 (가시적이고 활성 가능한 최상단 창)"""
    user32 = ctypes.windll.user32
    for w in gw.getAllWindows():
        if w.title and "BIG-IP" in w.title:
            # 창이 화면에 보이고(Visible) 비활성화(Disabled) 상태가 아닌지 확인
            if user32.IsWindowVisible(w._hWnd) and user32.IsWindowEnabled(w._hWnd):
                if w.width > 0 and w.height > 0:
                    return w
    return None


def activate_bigip():
    """BIG-IP 창 찾아서 강력하게 활성화 (HWND_TOPMOST 사용)"""
    w = get_bigip_window()
    if w:
        try:
            hwnd = w._hWnd
            user32 = ctypes.windll.user32
            kernel32 = ctypes.windll.kernel32
            
            # 1. 최소화되어 있으면 복원
            if w.isMinimized:
                user32.ShowWindow(hwnd, 9) # SW_RESTORE
            
            # 2. 강제 포커스 (SetWindowPos + HWND_TOPMOST)
            # -1은 HWND_TOPMOST로, 모든 창 위에 배치합니다.
            user32.SetWindowPos(hwnd, -1, 0, 0, 0, 0, 0x0001 | 0x0002) # SWP_NOSIZE | SWP_NOMOVE
            
            # 3. 스레드 연결을 통한 포그라운드 권한 획득
            foreground_hwnd = user32.GetForegroundWindow()
            foreground_thread = user32.GetWindowThreadProcessId(foreground_hwnd, None)
            current_thread = kernel32.GetCurrentThreadId()
            
            user32.AttachThreadInput(current_thread, foreground_thread, True)
            user32.SetForegroundWindow(hwnd)
            user32.AttachThreadInput(current_thread, foreground_thread, False)
            
            # 4. 다시 TOPMOST 해제 (포커스만 받고 다시 일반 창으로)
            user32.SetWindowPos(hwnd, -2, 0, 0, 0, 0, 0x0001 | 0x0002) # HWND_NOTOPMOST
            
            user32.BringWindowToTop(hwnd)
            user32.ShowWindow(hwnd, 5)  # SW_SHOW
            
            time.sleep(0.2)
            # 창 중앙을 클릭하면 입력 필드(비밀번호 등)에서 포커스가 빠지는 창이 있으므로,
            # 클릭을 아예 하지 않고 API로만 활성화합니다. (AttachThreadInput + SetForegroundWindow로 충분함)
            return True
        except Exception:
            pass
    return False


def click_bigip_field(x_offset, y_offset):
    """BIG-IP 창 활성화 후 창 내부의 (x_offset, y_offset) 위치를 클릭"""
    w = get_bigip_window()
    if not w:
        return False
    try:
        if w.isMinimized:
            w.restore()
        w.activate()
    except Exception:
        pass
    time.sleep(0.3)
    pyautogui.click(w.left + x_offset, w.top + y_offset)
    time.sleep(0.1)
    return True


def capture_screen_hash():
    """BIG-IP 창 영역의 스크린샷 해시값 (화면 변화 감지용)"""
    w = get_bigip_window()
    if not w:
        return None
    try:
        region = (w.left, w.top, w.width, w.height)
        screenshot = pyautogui.screenshot(region=region)
        return hashlib.md5(screenshot.tobytes()).hexdigest()
    except Exception:
        return None


def wait_for_screen_change(timeout=15):
    """화면이 바뀔 때까지 대기 (스크린샷 해시 비교)"""
    old_hash = capture_screen_hash()
    if old_hash is None:
        time.sleep(0.5)
        return False

    start = time.time()
    time.sleep(0.1)

    while time.time() - start < timeout:
        new_hash = capture_screen_hash()
        if new_hash is not None and new_hash != old_hash:
            time.sleep(0.1)
            return True
        time.sleep(0.1)
    return False


def wait_for_bigip(timeout=20):
    """BIG-IP 창이 나타날 때까지 대기"""
    start = time.time()
    while time.time() - start < timeout:
        if activate_bigip():
            return True
        time.sleep(1)
    return False


# ── VPN 상태 / 제어 (f5fpc CLI) ──

def is_vpn_connected():
    """내부 IP ping으로 VPN 연결 상태 확인 (F5 / FortiVPN 모두 감지)"""
    try:
        result = subprocess.run(
            ["ping", "-n", "1", "-w", "1000", "172.28.30.83"],
            capture_output=True, text=True, timeout=3
        )
        return result.returncode == 0
    except Exception:
        return False


# def is_vpn_connected():
#     """f5fpc -info로 VPN 연결 상태 확인 (F5 전용)"""
#     try:
#         result = subprocess.run(
#             [F5_FPC, "-info"],
#             capture_output=True, text=True, timeout=2
#         )
#         return "established" in result.stdout.strip().lower()
#     except Exception:
#         return False


def stop_vpn():
    """f5fpc -stop으로 VPN 연결 해제 + 클라이언트 종료"""
    # VPN이 연결되어 있으면 먼저 -stop
    try:
        subprocess.run(
            [F5_FPC, "-stop"],
            capture_output=True, text=True, timeout=3  # 10초 → 3초로 단축
        )
    except Exception:
        pass

    # GUI 프로세스도 종료
    try:
        subprocess.run(
            ["taskkill", "/F", "/IM", "f5fpclientW.exe"],
            capture_output=True, timeout=3  # 10초 → 3초로 단축
        )
    except Exception:
        pass

    time.sleep(0.5)  # 3초 → 0.5초로 단축


def start_vpn_client():
    """f5fpc -start로 VPN 클라이언트 시작 (non-blocking)"""
    try:
        subprocess.run(
            [F5_FPC, "-start", "/h", VPN_SERVER, "/nb"],
            capture_output=True, text=True, timeout=1
        )
    except Exception:
        pass
