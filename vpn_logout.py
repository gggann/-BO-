"""
F5 VPN 安全断开脚本

[安全断开原则]
1. 获取 Session ID (使用multiprocessing加速)
2. 使用 Session ID 正常断开
3. 等待连接真正断开
4. 验证网络恢复正常
"""
import sys
import os
import time
import subprocess
import re
import multiprocessing

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from vpn_common import is_vpn_connected, F5_FPC, load_session_id


def _run_f5fpc_info(queue):
    """멀티프로세스로 f5fpc -info 실행"""
    script_dir = os.path.dirname(os.path.abspath(__file__))
    tmp_file = os.path.join(script_dir, "_f5fpc_info.txt")
    
    try:
        with open(tmp_file, "w") as f:
            proc = subprocess.Popen(
                [F5_FPC, "-info"],
                stdout=f,
                stderr=subprocess.PIPE
            )
            proc.wait(timeout=60)
        
        with open(tmp_file, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
        
        for line in content.split('\n'):
            line = line.strip()
            match = re.match(r'^(\d+)\s+\d+\s+', line)
            if match:
                queue.put(match.group(1))
                break
    except Exception as e:
        queue.put(f"ERROR:{e}")
    finally:
        if os.path.exists(tmp_file):
            try:
                os.remove(tmp_file)
            except:
                pass


def get_vpn_session_id():
    """f5fpc -info로 session ID 추출 (멀티프로세스 사용)"""
    try:
        queue = multiprocessing.Queue()
        p = multiprocessing.Process(target=_run_f5fpc_info, args=(queue,))
        p.start()
        p.join(timeout=65)
        
        if p.is_alive():
            p.terminate()
            p.join()
            print("[경고] f5fpc -info 시간 초과")
            return None
        
        if not queue.empty():
            result = queue.get()
            if result.startswith("ERROR:"):
                print(f"[경고] session ID 가져오기 실패: {result[6:]}")
                return None
            return result
        
    except Exception as e:
        print(f"[경고] session ID 가져오기 실패: {e}")
    
    return None


def graceful_disconnect(session_id, max_retries=3):
    """Session ID를 사용한 정상적인 연결 해제"""
    print("[진행] 정상적인 VPN 연결 해제 시도...")
    
    for attempt in range(1, max_retries + 1):
        print(f"[진행] 연결 해제 시도 {attempt}/{max_retries}...")
        
        try:
            subprocess.run(
                [F5_FPC, "-stop", "/s", session_id],
                capture_output=True,
                timeout=10
            )
            
            for wait_time in range(20):
                time.sleep(1)
                if not is_vpn_connected():
                    print(f"[완료] VPN 연결이 정상적으로 해제되었습니다. ({wait_time + 1}초)")
                    return True
                if wait_time % 5 == 0:
                    print(f"  대기 중... {wait_time + 1}/20초")
            
            if not is_vpn_connected():
                return True
                
        except subprocess.TimeoutExpired:
            print(f"[경고] 연결 해제 시간 초과 (시도 {attempt}/{max_retries})")
        except Exception as e:
            print(f"[경고] 연결 해제 오류: {e}")
        
        if attempt < max_retries:
            print("[진행] 재시도 대기... (5초)")
            time.sleep(5)
    
    return False


def kill_vpn_processes():
    """VPN 프로세스 강제 종료"""
    print("[진행] VPN 프로세스 강제 종료...")
    
    processes = [
        ("f5fpclientW.exe", "F5 VPN GUI"),
        ("f5fpc.exe", "F5 VPN CLI"),
    ]
    
    for proc_name, proc_desc in processes:
        try:
            result = subprocess.run(
                ["tasklist", "/FI", f"IMAGENAME eq {proc_name}"],
                capture_output=True, text=True, timeout=5
            )
            
            if proc_name in result.stdout:
                print(f"[진행] {proc_desc} ({proc_name}) 종료 중...")
                subprocess.run(
                    ["taskkill", "/F", "/IM", proc_name],
                    capture_output=True, timeout=10
                )
                print(f"[완료] {proc_name} 종료 완료")
            else:
                print(f"[정보] {proc_name} 실행 중이지 않음")
                
        except Exception as e:
            print(f"[경고] {proc_name} 종료 실패: {e}")
    
    time.sleep(2)


def verify_network_restored():
    """네트워크 연결 복원 확인"""
    print("[진행] 네트워크 연결 복원 확인...")
    
    if is_vpn_connected():
        print("[경고] VPN이 아직 연결되어 있습니다!")
        return False
    
    print("[진행] 네트워크 연결 테스트...")
    try:
        result = subprocess.run(
            ["ping", "-n", "2", "-w", "1000", "8.8.8.8"],
            capture_output=True, text=True, timeout=5
        )
        if result.returncode == 0:
            print("[완료] 네트워크 연결 정상")
            return True
        else:
            print("[경고] 네트워크 연결 테스트 실패")
            print("[정보] 수동으로 네트워크 연결을 확인해주세요.")
            return False
    except Exception:
        print("[경고] 네트워크 연결 테스트 실패")
        return False


def main():
    print("=" * 50)
    print("  F5 VPN 안전 연결 해제")
    print("=" * 50)
    print()
    
    if not is_vpn_connected():
        print("[정보] VPN이 연결되어 있지 않습니다.")
        kill_vpn_processes()
        return
    
    print("[정보] VPN이 연결되어 있습니다.")
    print()

    print("[Step 1] Session ID 가져오는 중...")
    session_id = load_session_id()
    if session_id:
        print(f"[완료] logout.txt에서 Session ID 불러옴: {session_id}")
    else:
        print("[정보] logout.txt 없음 — f5fpc -info로 조회 (15-20초 소요)")
        session_id = get_vpn_session_id()

        if not session_id:
            print()
            print("[경고] 첫 번째 시도 실패. 재시도 중...")
            for retry in range(1, 4):
                print(f"[재시도] {retry}/3...")
                time.sleep(5)
                session_id = get_vpn_session_id()
                if session_id:
                    break
    
    if not session_id:
        print()
        print("=" * 50)
        print("  [중요] Session ID를 가져올 수 없습니다!")
        print("  수동으로 VPN을 연결 해제해주세요.")
        print("=" * 50)
        if sys.stdin.isatty():
            input("아무 키나 누르세요...")
        sys.exit(1)
    
    print(f"[완료] Session ID: {session_id}")
    print()

    print("[Step 2] 정상적인 연결 해제 시도...")
    
    if graceful_disconnect(session_id, max_retries=2):
        print("[완료] VPN 연결이 정상적으로 해제되었습니다!")
    else:
        print("[경고] 정상적인 연결 해제 실패, 강제 종료 시도...")
        
        print()
        print("[Step 3] VPN 프로세스 강제 종료...")
        kill_vpn_processes()
        
        print()
        print("[진행] 연결 해제 확인 중...")
        time.sleep(3)
        if not is_vpn_connected():
            print("[완료] VPN 연결이 해제되었습니다.")
        else:
            print("[경고] VPN 연결이 아직 활성 상태입니다.")
            print("[정보] 수동으로 VPN을 연결 해제해주세요.")
    
    print()
    print("[Step 4] 네트워크 연결 확인...")
    if verify_network_restored():
        print()
        print("=" * 50)
        print("  VPN 연결 해제 완료!")
        print("  네트워크 연결 정상 ✅")
        print("=" * 50)
    else:
        print()
        print("=" * 50)
        print("  ⚠️  VPN 연결 해제는 완료되었으나")
        print("  ⚠️  네트워크 연결에 문제가 있을 수 있습니다.")
        print("=" * 50)
        if sys.stdin.isatty():
            input("아무 키나 누르세요...")
        sys.exit(1)
    
    time.sleep(2)


if __name__ == "__main__":
    main()
