"""
qingli_video.py - 7일 이상 된 동영상 폴더 자동 삭제
대상 경로: E:\\nginx-1.20.2\\dist\\review
"""
import os
import shutil
import time
from datetime import datetime

REVIEW_DIR = r'E:\nginx-1.20.2\dist\review'
MAX_AGE_DAYS = 7


def cleanup():
    if not os.path.exists(REVIEW_DIR):
        print(f'경로 없음: {REVIEW_DIR}')
        return

    now = time.time()
    cutoff = now - (MAX_AGE_DAYS * 86400)

    deleted = 0
    freed_mb = 0
    errors = 0

    entries = os.listdir(REVIEW_DIR)
    print(f'전체 폴더 수: {len(entries)}')
    print(f'기준: {MAX_AGE_DAYS}일 이상 된 폴더 삭제')
    print(f'기준 시간: {datetime.fromtimestamp(cutoff).strftime("%Y-%m-%d %H:%M:%S")}')
    print('=' * 50)

    for name in entries:
        folder_path = os.path.join(REVIEW_DIR, name)
        if not os.path.isdir(folder_path):
            continue

        # 폴더 생성일 기준 (Windows: getctime = 생성 시간)
        ctime = os.path.getctime(folder_path)
        if ctime < cutoff:
            # 폴더 크기 계산
            folder_size = 0
            for dirpath, _, filenames in os.walk(folder_path):
                for f in filenames:
                    try:
                        folder_size += os.path.getsize(os.path.join(dirpath, f))
                    except OSError:
                        pass

            try:
                shutil.rmtree(folder_path)
                size_mb = folder_size / 1024 / 1024
                freed_mb += size_mb
                deleted += 1
            except Exception as e:
                errors += 1
                print(f'  실패: {name}  ({e})')

    print(f'삭제 완료: {deleted}개 폴더 / {freed_mb:.1f} MB 확보 / 실패 {errors}개')


if __name__ == '__main__':
    cleanup()
