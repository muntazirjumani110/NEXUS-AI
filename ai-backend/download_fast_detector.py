"""Explicit one-time YuNet download (OpenCV Zoo MIT licensed model).

Run inside ai-backend: .\\.venv\\Scripts\\python.exe download_fast_detector.py
If offline, the system continues with OpenCV Haar detection.
"""
from pathlib import Path
from urllib.request import Request,urlopen
import cv2

import hashlib
major=int(cv2.__version__.split('.')[0]);name='face_detection_yunet_2026may.onnx' if major>=5 else 'face_detection_yunet_2023mar.onnx'
dest=Path(__file__).resolve().parent/'models'/name
# Official OpenCV Zoo pinned Git-LFS content for dynamic YuNet on OpenCV 5.
# Hugging Face mirror is a secondary source if GitHub is unreachable.
if major>=5:
    sources=[
      'https://media.githubusercontent.com/media/opencv/opencv_zoo/47534e27c9851bb1128ccc0102f1145e27f23f98/models/face_detection_yunet/'+name,
      'https://huggingface.co/pollen-robotics/face_detection_yunet_2026may/resolve/main/'+name,
    ]
    expected_sha256='ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0'
else:
    sources=[
      'https://huggingface.co/opencv/opencv_zoo/resolve/main/models/face_detection_yunet/'+name,
      'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/'+name,
    ]
    expected_sha256=None
dest.parent.mkdir(parents=True,exist_ok=True)
print(f'OpenCV {cv2.__version__}: downloading MIT-licensed YuNet detector {name}')
if dest.exists() and dest.stat().st_size > 20_000:
    print('Model already downloaded:',dest)
else:
    last_error=None
    for url in sources:
        try:
            print('Trying official/mirror model source:', url)
            request=Request(url,headers={'User-Agent':'NEXUSAI-LocalDemo/1.0'})
            with urlopen(request,timeout=45) as r:
                data=r.read(5*1024*1024)
            if not (20_000<len(data)<5*1024*1024):
                raise RuntimeError('Model file is empty, incomplete or unexpectedly large.')
            if expected_sha256 and hashlib.sha256(data).hexdigest()!=expected_sha256:
                raise RuntimeError('Downloaded model SHA256 mismatch; refusing to use the file.')
            tmp=dest.with_suffix('.partial');tmp.write_bytes(data);tmp.replace(dest)
            print('Saved:',dest,'size:',len(data),'bytes')
            break
        except Exception as e:
            last_error=e
    else:
        print('Model download failed:',last_error)
        print('Project still works with the offline OpenCV Haar detector.')
        raise SystemExit(1)
# Check model is readable before reporting success.
try:
    engine=cv2.FaceDetectorYN.create(str(dest),'',(320,320),0.7,0.3,500)
    print('YuNet READY (fast CPU face detection).')
except Exception as e:
    print('Model downloaded but incompatible with this OpenCV build:',e)
    print('Fallback detector remains available.')
    raise SystemExit(2)
