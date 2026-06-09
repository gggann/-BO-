"""
process_excel_videos.py — 엑셀 기반 영상 + 메타데이터 스냅샷 다운로더
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
리뷰동영상_*.xls* 파일에서 URL을 읽어 스냅샷 일괄 생성
· 엑셀 파싱
· 비동기 다운로드 (영상 + 상품이미지 + metadata.json)
· 부분 완료 상태 관리 (누락된 부분만 보충)
· 실패 재시도 로직
· 진행률 표시
"""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pandas as pd
import re
import json
import time
import asyncio
import aiohttp
import aiofiles
import glob
import numpy as np
import cv2
import subprocess
import platform
from datetime import datetime, timezone, timedelta

try:
    from lxml import html as lxml_html
    LXML_AVAILABLE = True
except ImportError:
    LXML_AVAILABLE = False

# ── 설정 ──
_dir = os.path.dirname(os.path.abspath(__file__))
LOG_DIR = os.path.join(_dir, "영상크롤링로그")
os.makedirs(LOG_DIR, exist_ok=True)
BASE_SAVE_DIR = r'E:\nginx-1.20.2\dist\review'
NGINX_BASE_URL = "http://10.240.129.13/review"
MAX_CONCURRENT = 10       # 동시 다운로드 수
CHUNK_SIZE = 1024 * 512   # 512 KB
MAX_RETRY = 2             # 한 실행 내 재시도 라운드 수
MAX_TOTAL_RETRIES = 5     # 여러 실행에 걸친 최대 재시도 횟수

HEADERS = {}

CRAWL_HEADERS = {}

KST = timezone(timedelta(hours=9))

# ── 代理可用性检测 ──
PROXY_IP = "14.137.247.71"
PROXY_BASE = f"http://{PROXY_IP}:8888/download/"

def _check_proxy_available() -> bool:
    """Ping 代理 VPS，通则返回 True"""
    try:
        if platform.system().lower() == "windows":
            result = subprocess.run(
                ["ping", "-n", "1", "-w", "2000", PROXY_IP],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=5,
            )
        else:
            result = subprocess.run(
                ["ping", "-c", "1", "-W", "2", PROXY_IP],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=5,
            )
        return result.returncode == 0
    except Exception:
        return False

USE_PROXY = _check_proxy_available()
print(f"[프록시 상태] {'사용' if USE_PROXY else '직접다운로드'} (ping {PROXY_IP})")


def extract_cont_no(url: str) -> str | None:
    """URL에서 contNo 파라미터 값을 추출"""
    if not url:
        return None
    m = re.search(r'contNo=(\d+)', url, re.IGNORECASE)
    return m.group(1) if m else None


async def extract_page_snapshot(session, page_url: str) -> dict | None:
    """
    HTML 페이지에서 영상URL + 상품/리뷰 메타데이터를 추출하여 스냅샷 딕셔너리 반환.
    실패 시 None 반환.
    """
    if page_url.startswith("http://"):
        page_url = "https://" + page_url[7:]

    snapshot = {
        "product": {
            "name": "",
            "option": "",
            "image_source_url": "",
        },
        "review": {
            "text": "",
        },
        "video": {
            "source_urls": [],
        },
    }

    try:
        async with session.get(
            page_url,
            headers=CRAWL_HEADERS,
            timeout=aiohttp.ClientTimeout(total=15),
            allow_redirects=True,
            ssl=False,
        ) as resp:
            if resp.status != 200:
                return None
            html_text = await resp.text(errors="replace")
    except Exception:
        return None

    # lxml 파싱 시도
    if LXML_AVAILABLE:
        try:
            tree = lxml_html.fromstring(html_text)

            # 영상 URL — 다중 선택자 시도
            # 1) #review-detail-video 내 source
            for attr in ("src", "data-src", "data-url", "data-video-src"):
                vals = tree.xpath(f'//*[@id="review-detail-video"]/source/@{attr}')
                for v in vals:
                    v = str(v).strip()
                    if v and v.startswith("http") and not v.startswith("blob"):
                        snapshot["video"]["source_urls"].append(v)
                if snapshot["video"]["source_urls"]:
                    break
            # 2) video > source (일반 video 태그)
            if not snapshot["video"]["source_urls"]:
                for attr in ("src", "data-src"):
                    vals = tree.xpath(f'//video/source/@{attr}')
                    for v in vals:
                        v = str(v).strip()
                        if v and v.startswith("http") and not v.startswith("blob"):
                            snapshot["video"]["source_urls"].append(v)
            # 3) input[name=movieUrl] value
            if not snapshot["video"]["source_urls"]:
                vals = tree.xpath('//input[@name="movieUrl"]/@value')
                for v in vals:
                    v = str(v).strip()
                    if v and v.startswith("http"):
                        snapshot["video"]["source_urls"].append(v)

            # 상품 이미지 (페이지 내 첫 번째 img 태그)
            img_nodes = tree.xpath('//img/@src')
            if img_nodes:
                for src in img_nodes:
                    src = str(src).strip()
                    if src and src.startswith("http"):
                        snapshot["product"]["image_source_url"] = src
                        break

            # 상품명 (a 태그 안 img 뒤 텍스트)
            name_nodes = tree.xpath('//a[@target="blank"]//text()')
            if name_nodes:
                snapshot["product"]["name"] = " ".join(
                    [n.strip() for n in name_nodes if n.strip()][:3]
                )

            # 옵션
            opt_nodes = tree.xpath('//*[@id="review-detail-option"]//text()')
            if opt_nodes:
                snapshot["product"]["option"] = " ".join(
                    [n.strip() for n in opt_nodes if n.strip()]
                )

            # 리뷰 본문
            txt_nodes = tree.xpath('//p[@class="cont_text"]//text()')
            if txt_nodes:
                snapshot["review"]["text"] = " ".join(
                    [n.strip() for n in txt_nodes if n.strip()]
                )[:500]

        except Exception:
            pass

    # 정규식 fallback (줄바꿈 포함 매칭을 위해 html_nl 사용)
    # 영상 URL — 속성 순서·줄바꿈에 무관하게 movieUrl 값 추출
    html_nlb = re.sub(r'\s+', ' ', html_text)  # 줄바꿈 → 공백
    if not snapshot["video"]["source_urls"]:
        # 1) <input name="movieUrl" ... value="..."> (줄바꿈/순서 무관)
        m = re.search(r'name=["\']movieUrl["\'][^>]*value=["\']([^"\']+)["\']', html_nlb)
        if not m:
            m = re.search(r'value=["\']([^"\']+)["\'][^>]*name=["\']movieUrl["\']', html_nlb)
        # 2) <source src="..."> (mp4, m3u8 등 모든 확장자)
        if not m:
            m = re.search(r'<source[^>]+src=["\']([^"\']+)["\']', html_nlb)
        # 3) movieUrl JS 변수 할당
        if not m:
            m = re.search(r'movieUrl\s*=\s*["\']([^"\']+)["\']', html_nlb)
        # 4) *video.11st.co.kr / snsvideo.11st.co.kr 직접 검색
        if not m:
            m = re.search(r'(https?://(?:sns)?video\.11st\.co\.kr/[^"\'<>\s]+)', html_nlb)
        if m:
            snapshot["video"]["source_urls"].append(m.group(1))

    # 상품 이미지 (정규식 fallback)
    if not snapshot["product"]["image_source_url"]:
        m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', html_text)
        if m:
            snapshot["product"]["image_source_url"] = m.group(1)

    # 상품명 (정규식 fallback)
    if not snapshot["product"]["name"]:
        m = re.search(r'target=["\']blank["\'][^>]*><img[^/]*/></a>', html_text)
        if not m:
            m = re.search(r'target=["\']blank["\']><img[^>]*>\s*([^<]+)', html_text)
        if m:
            snapshot["product"]["name"] = m.group(1).strip()

    # 옵션 (정규식 fallback)
    if not snapshot["product"]["option"]:
        m = re.search(r'review-detail-option[^>]*>([^<]+)', html_text)
        if m:
            snapshot["product"]["option"] = m.group(1).strip()

    # 리뷰 본문 (정규식 fallback)
    if not snapshot["review"]["text"]:
        m = re.search(r'class=["\']cont_text["\'][^>]*>(.*?)</p>', html_text, re.DOTALL)
        if m:
            snapshot["review"]["text"] = re.sub(r'<[^>]+>', '', m.group(1)).strip()[:500]

    # 중복 제거
    snapshot["video"]["source_urls"] = list(dict.fromkeys(snapshot["video"]["source_urls"]))[:3]

    return snapshot


def is_snapshot_complete(folder: str, cont_no: str) -> bool:
    """
    contNo 폴더의 스냅샷이 완전한지 확인.
    mp4(무결성 포함), metadata.json, product_image.jpg 모두 OK여야 True.
    """
    mp4_path = os.path.join(folder, f"{cont_no}.mp4")
    img_path = os.path.join(folder, "product_image.jpg")
    meta_path = os.path.join(folder, "metadata.json")

    if not (os.path.exists(mp4_path) and os.path.getsize(mp4_path) > 0):
        return False
    if not _is_valid_video(mp4_path):
        return False
    if not (os.path.exists(img_path) and os.path.getsize(img_path) > 0):
        return False
    if not _is_valid_metadata(meta_path, cont_no):
        return False
    return True


def _is_valid_metadata(meta_path: str, cont_no: str) -> bool:
    """metadata.json이 존재하고 유효한지 확인"""
    if not os.path.exists(meta_path):
        return False
    try:
        with open(meta_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return False
        if data.get("cont_no") != cont_no:
            return False
        if "product" not in data or "video" not in data:
            return False
        return True
    except (json.JSONDecodeError, OSError):
        return False


async def download_image_as_jpg(session, image_url: str, save_path: str) -> bool:
    """이미지를 다운로드하여 JPG로 변환 저장. 성공 시 True"""
    if not image_url:
        return False
    if image_url.startswith("//"):
        image_url = "https:" + image_url
    try:
        async with session.get(
            image_url,
            timeout=aiohttp.ClientTimeout(total=15),
        ) as r:
            if r.status != 200:
                return False
            data = await r.read()

        arr = np.frombuffer(data, np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            return False

        # 적절한 크기로 리사이즈
        h, w = img.shape[:2]
        if max(h, w) > 800:
            scale = 800 / max(h, w)
            img = cv2.resize(img, (int(w * scale), int(h * scale)))

        cv2.imwrite(save_path, img, [cv2.IMWRITE_JPEG_QUALITY, 90])
        return os.path.exists(save_path) and os.path.getsize(save_path) > 0
    except Exception:
        return False


def write_metadata_json(meta_path: str, cont_no: str, page_url: str,
                         snapshot: dict, video_ok: bool, image_ok: bool,
                         prev_retry_count: int = 0) -> bool:
    """metadata.json 작성. 성공 시 True"""
    now = datetime.now(KST).strftime("%Y-%m-%dT%H:%M:%S")
    retry_count = prev_retry_count + (0 if video_ok else 1)
    metadata = {
        "schema_version": 1,
        "cont_no": cont_no,
        "page_url": page_url,
        "crawl_time": now,
        "product": {
            "name": snapshot.get("product", {}).get("name", ""),
            "option": snapshot.get("product", {}).get("option", ""),
            "image_source_url": snapshot.get("product", {}).get("image_source_url", ""),
            "image_local_file": "product_image.jpg",
            "image_local_url": f"{NGINX_BASE_URL}/{cont_no}/product_image.jpg",
        },
        "review": {
            "text": snapshot.get("review", {}).get("text", ""),
        },
        "video": {
            "source_urls": snapshot.get("video", {}).get("source_urls", []),
            "local_file": f"{cont_no}.mp4",
            "local_url": f"{NGINX_BASE_URL}/{cont_no}/{cont_no}.mp4",
        },
        "status": {
            "metadata_ok": True,
            "image_ok": image_ok,
            "video_ok": video_ok,
            "retry_count": retry_count,
        },
    }
    try:
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, ensure_ascii=False, indent=2)
        return True
    except Exception:
        return False


def _is_valid_video(filepath: str) -> bool:
    """파일 존재 + 5KB 이상이면 정상 영상으로 간주"""
    try:
        return os.path.exists(filepath) and os.path.getsize(filepath) >= 5 * 1024
    except OSError:
        return False


def _save_failed_report(cont_nos: set):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment

    failed_rows = []
    for cont_no_val in sorted(cont_nos):
        folder = os.path.join(BASE_SAVE_DIR, cont_no_val)
        meta_path = os.path.join(folder, "metadata.json")
        if not os.path.exists(meta_path):
            continue
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except Exception:
            continue

        video_ok = meta.get("status", {}).get("video_ok", False)
        if video_ok:
            mp4_path = os.path.join(folder, f"{cont_no_val}.mp4")
            if os.path.exists(mp4_path) and _is_valid_video(mp4_path):
                continue

        mp4_path = os.path.join(folder, f"{cont_no_val}.mp4")
        mp4_exists = os.path.exists(mp4_path)
        source_urls = meta.get("video", {}).get("source_urls", [])
        page_url = meta.get("page_url", "")

        if not video_ok and not source_urls:
            reason = "영상 URL 추출 실패"
        elif not video_ok and source_urls:
            reason = "영상 다운로드 실패"
        elif video_ok and mp4_exists:
            reason = "영상 손상 (moov atom 등)"
        elif video_ok and not mp4_exists:
            reason = "mp4 파일 없음"
        else:
            reason = "알 수 없음"

        failed_rows.append({
            "cont_no": cont_no_val,
            "page_url": page_url,
            "product_name": meta.get("product", {}).get("name", ""),
            "option": meta.get("product", {}).get("option", ""),
            "video_ok": video_ok,
            "source_urls": ", ".join(source_urls) if source_urls else "없음",
            "reason": reason,
        })

    if not failed_rows:
        print("\n✅ 실패 항목 없음 — xlsx 생략")
        return

    wb = Workbook()
    ws = wb.active
    ws.title = "영상 다운로드 실패"

    headers = ["cont_no", "상품명", "옵션", "실패사유", "video_ok", "영상URL", "리뷰페이지URL"]
    ws.append(headers)

    header_fill = PatternFill(start_color="FF0000", end_color="FF0000", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")
    for col_idx, _ in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    for row in failed_rows:
        ws.append([
            row["cont_no"],
            row["product_name"],
            row["option"],
            row["reason"],
            str(row["video_ok"]),
            row["source_urls"],
            row["page_url"],
        ])

    ws.column_dimensions["A"].width = 14
    ws.column_dimensions["B"].width = 30
    ws.column_dimensions["C"].width = 20
    ws.column_dimensions["D"].width = 25
    ws.column_dimensions["E"].width = 10
    ws.column_dimensions["F"].width = 50
    ws.column_dimensions["G"].width = 60

    report_path = os.path.join(LOG_DIR, f"영상실패_{datetime.now(KST).strftime('%Y%m%d_%H%M%S')}.xlsx")
    wb.save(report_path)
    print(f"\n📄 실패 보고서 저장: {report_path} ({len(failed_rows)}건)")


async def download_one(session, semaphore, url, filepath, counter):
    """
    단일 리뷰 스냅샷 생성.
    mp4 + metadata.json + product_image.jpg 중 누락된 부분만 다운로드/작성.
    성공=None, 실패=(url, filepath) 반환
    """
    cont_no = os.path.splitext(os.path.basename(filepath))[0]
    folder = os.path.dirname(filepath)

    async with semaphore:
        try:
            # ── 완전성 체크 ──
            mp4_exists = os.path.exists(filepath) and os.path.getsize(filepath) > 0
            image_path = os.path.join(folder, "product_image.jpg")
            image_exists = os.path.exists(image_path) and os.path.getsize(image_path) > 0
            meta_path = os.path.join(folder, "metadata.json")
            meta_exists = _is_valid_metadata(meta_path, cont_no)

            # mp4가 존재하지만 손상되었을 수 있음 → 크기 확인
            if mp4_exists and not _is_valid_video(filepath):
                print(f"  [WARN] 기존 mp4 손상 감지: {cont_no} ({os.path.getsize(filepath)} bytes)")
                mp4_exists = False

            if mp4_exists and image_exists and meta_exists:
                counter['skip'] += 1
                print(f"  [SKIP] 스냅샷 완료: {cont_no}")
                return None

            # ── HTML 크롤링: 메타데이터 + 영상 URL 추출 ──
            snapshot = await extract_page_snapshot(session, url)
            if not snapshot:
                counter['fail'] += 1
                done = counter['ok'] + counter['fail'] + counter['skip']
                print(f"  [ERR] {cont_no} 페이지 파싱 실패  [{done}/{counter['total']}]")
                return (url, filepath)

            source_urls = snapshot.get("video", {}).get("source_urls", [])
            print(f"  [INFO] {cont_no} | 영상URL={len(source_urls)}개 | "
                  f"mp4={'있음' if mp4_exists else '없음'} | "
                  f"img={'있음' if image_exists else '없음'}")

            os.makedirs(folder, exist_ok=True)

            # ── 영상 다운로드 (필요 시) ──
            video_ok = mp4_exists
            if not mp4_exists:
                video_url = None
                if source_urls:
                    video_url = source_urls[0]
                # snsvideo.11st.co.kr 限速，代理可用时走内网代理
                if video_url and video_url.startswith("https://snsvideo.11st.co.kr/"):
                    if USE_PROXY:
                        video_url = PROXY_BASE + video_url[len("https://snsvideo.11st.co.kr/"):]
                    else:
                        print(f"    [WARN] 프록시 불통，직접 다운로드: {cont_no}")
                if video_url:
                    print(f"    [다운로드] {cont_no} ← {video_url[:80]}...")
                    async with session.get(
                        video_url, timeout=aiohttp.ClientTimeout(total=120)
                    ) as r:
                        r.raise_for_status()
                        total_size = 0
                        async with aiofiles.open(filepath, "wb") as f:
                            async for chunk in r.content.iter_chunked(CHUNK_SIZE):
                                await f.write(chunk)
                                total_size += len(chunk)
                    # 파일 존재 + 크기 확인
                    video_ok = os.path.exists(filepath) and os.path.getsize(filepath) >= 5 * 1024
                    if video_ok:
                        size_mb = os.path.getsize(filepath) / 1024 / 1024
                        print(f"    [다운로드] {cont_no} 완료 ({size_mb:.1f} MB)")
                    else:
                        print(f"    [다운로드] {cont_no} 파일 크기 0 — 실패")
                else:
                    print(f"    [WARN] {cont_no} 영상 URL 없음 — source_urls 비어있음")

            # ── 상품 이미지 다운로드 (필요 시) ──
            image_ok = image_exists
            if not image_exists:
                image_url = snapshot.get("product", {}).get("image_source_url", "")
                if image_url:
                    image_ok = await download_image_as_jpg(session, image_url, image_path)
                    print(f"    [이미지] {cont_no} {'성공' if image_ok else '실패'}")
                else:
                    print(f"    [WARN] {cont_no} 이미지 URL 없음")

            # ── metadata.json 작성 ──
            # 기존 retry_count 유지
            prev_retry_count = 0
            if meta_exists:
                try:
                    with open(meta_path, "r", encoding="utf-8") as f:
                        old_meta = json.load(f)
                    prev_retry_count = old_meta.get("status", {}).get("retry_count", 0)
                except Exception:
                    pass
            write_metadata_json(meta_path, cont_no, url, snapshot,
                                video_ok=video_ok, image_ok=image_ok,
                                prev_retry_count=prev_retry_count)

            # ── 결과 보고 ──
            parts = f"v={'O' if video_ok else 'X'} i={'O' if image_ok else 'X'} m=O"
            done = counter['ok'] + counter['fail'] + counter['skip'] + 1
            total = counter['total']
            remain = total - done
            elapsed = time.time() - counter['t0']
            speed = done / elapsed if elapsed > 0 else 0
            eta = remain / speed if speed > 0 else 0
            eta_str = f"{eta/60:.1f}분" if eta >= 60 else f"{eta:.0f}초"

            if video_ok:
                size_mb = os.path.getsize(filepath) / 1024 / 1024
                counter['ok'] += 1
                print(f"  [OK] {cont_no}  ({size_mb:.1f} MB)  [{done}/{total}]  {parts}  남은시간≈{eta_str}")
            else:
                counter['fail'] += 1
                print(f"  [ERR] {cont_no} 영상 최종 실패  [{done}/{total}]  {parts}  남은시간≈{eta_str}")
                if os.path.exists(filepath):
                    try:
                        os.remove(filepath)
                    except OSError:
                        pass

            return None

        except Exception as e:
            counter['fail'] += 1
            done = counter['ok'] + counter['fail'] + counter['skip']
            print(f"  [ERR] {cont_no}: {e}  [{done}/{counter['total']}]")
            if os.path.exists(filepath):
                try:
                    os.remove(filepath)
                except OSError:
                    pass
            folder = os.path.dirname(filepath)
            if os.path.exists(folder) and not os.listdir(folder):
                try:
                    os.rmdir(folder)
                except OSError:
                    pass
            return (url, filepath)


async def run_batch(session, semaphore, tasks, counter):
    """배치 다운로드 실행, 실패 목록 반환"""
    coros = [download_one(session, semaphore, u, fp, counter) for u, fp in tasks]
    results = await asyncio.gather(*coros)
    return [r for r in results if r is not None]


def _collect_video_failed_tasks(cont_nos: set) -> list:
    """
    엑셀에 포함된 cont_no 중에서 video_ok: false 이거나 mp4가 손상된 항목을 찾아 재시도 태스크 반환.
    metadata.json에서 page_url을 읽어 재다운로드에 사용.
    """
    tasks = []

    print("\n── 기존 스냅샷 무결성 검사 시작 ──")
    checked, ok_count, damaged_count = 0, 0, 0

    for cont_no_val in sorted(cont_nos):
        folder = os.path.join(BASE_SAVE_DIR, cont_no_val)
        if not os.path.isdir(folder):
            continue

        meta_path = os.path.join(folder, "metadata.json")
        if not os.path.exists(meta_path):
            continue
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except (json.JSONDecodeError, OSError):
            continue

        checked += 1
        video_ok = meta.get("status", {}).get("video_ok", False)
        retry_count = meta.get("status", {}).get("retry_count", 0)
        mp4_check = os.path.join(folder, f"{cont_no_val}.mp4")

        # 재시도 횟수 초과 → 더 이상 재시도 안 함
        if retry_count >= MAX_TOTAL_RETRIES:
            continue

        need_retry = False

        if not video_ok:
            print(f"  [재시도대상] {cont_no_val} — video_ok:false (영상 다운로드 실패했던 항목)")
            need_retry = True
        elif os.path.exists(mp4_check):
            if not _is_valid_video(mp4_check):
                print(f"  [재시도대상] {cont_no_val} — video_ok:true but 영상 손상 (moov atom 등)")
                need_retry = True
            else:
                ok_count += 1
        else:
            print(f"  [재시도대상] {cont_no_val} — mp4 파일 없음")
            need_retry = True

        if not need_retry:
            continue

        damaged_count += 1
        page_url = meta.get("page_url", "")
        if not page_url:
            print(f"    [WARN] {cont_no_val} page_url 없음 — 재시도 불가")
            continue

        if os.path.exists(mp4_check):
            try:
                os.remove(mp4_check)
                print(f"    [삭제] {cont_no_val} 손상된 mp4 삭제")
            except OSError:
                pass

        tasks.append((page_url, mp4_check))

    print(f"── 무결성 검사 완료: 검사 {checked}건 / 정상 {ok_count}건 / 재시도대상 {damaged_count}건 ──\n")

    return tasks


def _save_crawl_log(cont_nos: set):
    """전체 처리 결과를 xlsx 로그로 출력 (성공/실패 모두 포함)."""
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment

    wb = Workbook()
    ws = wb.active
    ws.title = "영상 크롤링 로그"

    headers = ["cont_no", "결과", "영상크기(KB)", "리뷰페이지URL", "로컬영상URL", "외부영상URL"]
    ws.append(headers)

    # 헤더 스타일
    header_fill = PatternFill(start_color="4472C4", end_color="4472C4", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")
    for col_idx, _ in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    ok_count = 0
    fail_count = 0
    no_meta = 0

    for cont_no_val in sorted(cont_nos):
        folder = os.path.join(BASE_SAVE_DIR, cont_no_val)
        mp4_path = os.path.join(folder, f"{cont_no_val}.mp4")
        meta_path = os.path.join(folder, "metadata.json")

        page_url = ""
        source_urls = ""
        local_url = ""
        status = "실패"
        size_kb = ""

        # metadata 읽기
        meta = None
        if os.path.exists(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8") as f:
                    meta = json.load(f)
                page_url = meta.get("page_url", "")
                source_urls = ", ".join(meta.get("video", {}).get("source_urls", [])) or ""
                local_url = meta.get("video", {}).get("local_url", "")
            except Exception:
                pass

        if not meta:
            no_meta += 1
            status = "메타데이터없음"
            fail_count += 1
        elif os.path.exists(mp4_path) and os.path.getsize(mp4_path) >= 5 * 1024:
            size_kb = f"{os.path.getsize(mp4_path) / 1024:.1f}"
            status = "성공"
            ok_count += 1
        else:
            video_ok = meta.get("status", {}).get("video_ok", False)
            mp4_exists = os.path.exists(mp4_path)
            if not video_ok and not meta.get("video", {}).get("source_urls"):
                status = "URL추출실패"
            elif not video_ok:
                status = "다운로드실패"
            elif not mp4_exists:
                status = "mp4없음"
            else:
                status = "파일손상"
            fail_count += 1

        ws.append([
            cont_no_val,
            status,
            size_kb,
            page_url,
            local_url,
            source_urls,
        ])

    # 결과 색상 표시
    success_fill = PatternFill(start_color="C6EFCE", end_color="C6EFCE", fill_type="solid")
    fail_fill = PatternFill(start_color="FFC7CE", end_color="FFC7CE", fill_type="solid")
    for row_idx in range(2, ws.max_row + 1):
        cell = ws.cell(row=row_idx, column=2)
        if cell.value == "성공":
            cell.fill = success_fill
        else:
            cell.fill = fail_fill

    # 열 너비
    ws.column_dimensions["A"].width = 14
    ws.column_dimensions["B"].width = 16
    ws.column_dimensions["C"].width = 14
    ws.column_dimensions["D"].width = 60
    ws.column_dimensions["E"].width = 60
    ws.column_dimensions["F"].width = 60

    # 저장
    yesterday = (datetime.now(KST) - timedelta(days=1)).strftime('%Y%m%d')
    report_path = os.path.join(LOG_DIR, f"영상크롤링로그_{yesterday}.xlsx")
    wb.save(report_path)

    total = ok_count + fail_count + no_meta
    print(f"\n📄 크롤링 로그 저장: {report_path}")
    print(f"   전체 {total}건 | 성공 {ok_count}건 | 실패 {fail_count}건")


async def async_main():
    # 엑셀 파일 찾기 (runtime에 수행하여 import 시 sys.exit 방지)
    excel_files = glob.glob(os.path.join(_dir, "리뷰동영상_*.xls*"))
    if not excel_files:
        print("❌ 오류: '리뷰동영상_*.xls' 또는 '.xlsx' 파일을 찾을 수 없습니다.")
        return
    excel_file = max(excel_files, key=os.path.getmtime)

    print(f"엑셀 읽는 중: {excel_file}")
    df = pd.read_excel(excel_file, header=None)
    raw = df.iloc[:, 7].dropna().astype(str).tolist()

    tasks = []
    seen = set()
    for url in raw:
        m = re.search(r'contNo=(\d+)', url)
        if not m:
            continue
        cont_no = m.group(1)
        if cont_no in seen:
            continue
        seen.add(cont_no)

        folder = os.path.join(BASE_SAVE_DIR, cont_no)
        filepath = os.path.join(folder, f"{cont_no}.mp4")

        # 완전성 기반 스킵: 모든 파일이 있어야 스킵
        if is_snapshot_complete(folder, cont_no):
            continue
        tasks.append((url, filepath))

    # ── video_ok:false / 손상 영상 재시도 대상 수집 ──
    retry_tasks = _collect_video_failed_tasks(seen)

    if retry_tasks:
        # 손상/실패 항목만 먼저 복구
        print(f"── 복구 모드: 손상/실패 영상 {len(retry_tasks)}건 재다운로드 ──\n")
        all_tasks = retry_tasks
    elif tasks:
        # 손상 항목이 없으면 신규 다운로드
        all_tasks = tasks
        print(f"── 신규 다운로드: {len(tasks)}건 ──\n")
    else:
        print("새로운 대상이 없습니다.")
        _save_failed_report(seen)
        return

    print(f"처리 대상: {len(all_tasks)}건  |  동시 {MAX_CONCURRENT} 개")
    print(f"엑셀 전체 리뷰: {len(seen)}건 (중복제거)")
    if tasks and retry_tasks:
        print(f"  ※ 신규 {len(tasks)}건은 복구 완료 후 재실행 시 처리됩니다.\n")

    counter = {'ok': 0, 'fail': 0, 'skip': 0, 'total': len(all_tasks), 't0': 0}
    semaphore = asyncio.Semaphore(MAX_CONCURRENT)

    connector = aiohttp.TCPConnector(
        limit=20, limit_per_host=10,
        ttl_dns_cache=600, enable_cleanup_closed=True,
    )

    t0 = time.time()
    counter['t0'] = t0

    async with aiohttp.ClientSession(connector=connector, headers=HEADERS) as session:
        # 1차: 전체 다운로드
        failed = await run_batch(session, semaphore, all_tasks, counter)

        # 2차~: 실패분만 재시도
        for retry_round in range(1, MAX_RETRY + 1):
            if not failed:
                break
            print(f"\n── 재시도 {retry_round}/{MAX_RETRY} ({len(failed)}건) ──\n")
            counter['fail'] -= len(failed)
            time.sleep(3)
            failed = await run_batch(session, semaphore, failed, counter)

    elapsed = time.time() - t0
    ok, fail, skip = counter['ok'], counter['fail'], counter['skip']
    speed = len(all_tasks) / elapsed if elapsed > 0 else 0
    print(f"\n{'='*60}")
    print(f"최종 결과: 성공 {ok} / 실패 {fail} / 스킵 {skip} / 전체 {len(all_tasks)}")
    print(f"소요시간: {elapsed:.0f}초 ({speed:.1f}건/초)")
    if fail > 0:
        print(f"⚠ 실패 {fail}건은 video_ok:false로 기록됨 — 다음 실행 시 자동 재시도")
    print(f"{'='*60}")

    # ── 전체 크롤링 로그 xlsx 출력 ──
    _save_crawl_log(seen)


def main():
    asyncio.run(async_main())


if __name__ == "__main__":
    main()
