"""Fast, local primary-face detector for NEXUS AI (YuNet with OpenCV fallback).

This code DETECTS face-like regions; it does not identify people or prove liveness.
Background faces can only be ignored if significantly smaller than the subject.
Two similarly prominent faces always require staff review.

Optional pretrained YuNet model is distributed by OpenCV Zoo under MIT terms.
It is downloaded explicitly with `python download_fast_detector.py`.
"""
from __future__ import annotations
import math
import threading
from pathlib import Path

import cv2
import numpy as np

MODELS_DIR = Path(__file__).resolve().parent / 'models'
MODEL_2023 = MODELS_DIR / 'face_detection_yunet_2023mar.onnx'
MODEL_2026 = MODELS_DIR / 'face_detection_yunet_2026may.onnx'
_YUNET_LOCK = threading.Lock()
_YUNET = None
_YUNET_PATH = None
_HAAR_LOCK = threading.Lock()
_HAAR = None


class FaceSelectionError(ValueError):
    pass


def _model_path():
    major = int(cv2.__version__.split('.')[0])
    options = (MODEL_2026, MODEL_2023) if major >= 5 else (MODEL_2023, MODEL_2026)
    return next((p for p in options if p.is_file() and p.stat().st_size > 20_000), None)


def model_status():
    path = _model_path()
    return 'yunet_available' if path else 'opencv_haar_fallback (optional YuNet download available)'


def _yn_detect(image):
    global _YUNET, _YUNET_PATH
    model_path = _model_path()
    if model_path is None or not hasattr(cv2, 'FaceDetectorYN'):
        return None
    h,w=image.shape[:2]
    with _YUNET_LOCK:
        try:
            if _YUNET is None or _YUNET_PATH != model_path:
                _YUNET=cv2.FaceDetectorYN.create(str(model_path), '', (w,h), 0.68, 0.28, 500)
                _YUNET_PATH=model_path
            else:
                _YUNET.setInputSize((w,h))
            _,output=_YUNET.detect(image)
        except (cv2.error, ValueError):
            _YUNET=None
            return None
    boxes=[]
    for face in (output if output is not None else []):
        x,y,bw,bh = [float(v) for v in face[:4]]
        confidence=float(face[14])
        if bw>12 and bh>12 and confidence>=0.68:
            boxes.append({'x':x,'y':y,'w':bw,'h':bh,'score':confidence,'method':'yunet'})
    return boxes


def _haar_detect(image):
    global _HAAR
    h,w=image.shape[:2]
    gray=cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    with _HAAR_LOCK:
        if _HAAR is None:
            _HAAR=cv2.CascadeClassifier(cv2.data.haarcascades+'haarcascade_frontalface_default.xml')
        if _HAAR.empty():
            return []
        # First try normal image (fewer false positives), CLAHE if empty.
        results=_HAAR.detectMultiScale(gray,scaleFactor=1.09,minNeighbors=5,minSize=(42,42))
        if len(results)==0:
            normalized=cv2.createCLAHE(clipLimit=1.6,tileGridSize=(8,8)).apply(gray)
            results=_HAAR.detectMultiScale(normalized,scaleFactor=1.08,minNeighbors=5,minSize=(42,42))
    return [{'x':float(x),'y':float(y),'w':float(bw),'h':float(bh),'score':0.65,'method':'opencv_haar'}
            for x,y,bw,bh in results]


def _overlap(a,b):
    x=max(a['x'],b['x']);y=max(a['y'],b['y'])
    r=min(a['x']+a['w'],b['x']+b['w']);bottom=min(a['y']+a['h'],b['y']+b['h'])
    intersection=max(0,r-x)*max(0,bottom-y)
    union=a['w']*a['h']+b['w']*b['h']-intersection
    return intersection/max(union,1.0)


def detect(image, max_dimension=640):
    """Return face boxes in original pixel coords and actual detector used."""
    if image is None or len(image.shape)!=3 or image.shape[2]!=3:
        raise ValueError('Expected a BGR image.')
    height,width=image.shape[:2]
    if width<80 or height<80:
        return [], 'invalid_image'
    scale=min(1.,float(max_dimension)/max(height,width))
    sampled=cv2.resize(image,(max(1,round(width*scale)),max(1,round(height*scale))),interpolation=cv2.INTER_AREA) if scale<1 else image
    # YuNet's dynamic OpenCV 5 ONNX input must have stride-aligned dimensions.
    if _model_path() is not None:
        pad_w=(-sampled.shape[1])%32
        pad_h=(-sampled.shape[0])%32
        yunet_input=cv2.copyMakeBorder(sampled,0,pad_h,0,pad_w,cv2.BORDER_CONSTANT,value=(96,96,96))
        boxes=_yn_detect(yunet_input)
    else:
        boxes=None
    method='yunet' if boxes else 'opencv_haar'
    if not boxes:
        boxes=_haar_detect(sampled)
    for b in boxes:
        for k in ('x','y','w','h'):
            b[k]/=scale
    boxes.sort(key=lambda b: b['score']*math.sqrt(b['w']*b['h']),reverse=True)
    output=[]
    for b in boxes:
        if all(_overlap(b,old)<0.42 for old in output):output.append(b)
    return output[:12], method


def choose_primary(boxes,width,height):
    """Focus on the largest centered face; never silently ignore other LARGE faces."""
    if not boxes:
        raise FaceSelectionError('FACE_NOT_DETECTED: No clear face found. Move closer, face the camera, improve front lighting.')
    def rank(b):
        cx=(b['x']+b['w']/2)/width;cy=(b['y']+b['h']/2)/height
        dist=((cx-.5)**2+(cy-.5)**2)**.5
        return (b['w']*b['h'])*max(.4,1-0.65*dist)
    primary=max(boxes,key=rank)
    center_x=(primary['x']+primary['w']/2)/width
    center_y=(primary['y']+primary['h']/2)/height
    if not .14<=center_x<=.86 or not .10<=center_y<=.91:
        raise FaceSelectionError('FACE_OFF_CENTER: Move your face toward the middle of the camera preview.')
    if primary['w']<max(45,width*.072) or primary['h']<max(45,height*.072):
        raise FaceSelectionError('FACE_TOO_SMALL: Move closer. The face is too small for reliable matching.')
    primary_area=primary['w']*primary['h']
    rivals=[b for b in boxes if b is not primary and b['w']*b['h'] >= .43*primary_area]
    if rivals:
        raise FaceSelectionError('MULTIPLE_PROMINENT_FACES: Two people are similarly visible. Frame ONE main person for review.')
    return primary, len(boxes)-1


def preview(image):
    height,width=image.shape[:2]
    boxes,method=detect(image,max_dimension=480)
    normalized=[]
    for b in boxes:
        normalized.append({'x':round(max(0,b['x']/width),4),
                           'y':round(max(0,b['y']/height),4),
                           'width':round(min(1,b['w']/width),4),
                           'height':round(min(1,b['h']/height),4),
                           'score':round(b['score'],3)})
    try:
        primary,ignored=choose_primary(boxes,width,height)
        index=boxes.index(primary)
        state='one_primary'
        reason='Main face found. Background faces are not used for matching.' if ignored else 'One clear face found.'
    except FaceSelectionError as exc:
        index=None
        ignored=0
        state='review' if boxes else 'none'
        reason=str(exc)
    return {'status':'ok','count':len(boxes),'boxes':normalized,'primary_index':index,
            'ignored_background_faces':ignored,'face_state':state,'reason':reason,
            'detector':method,'liveness_verified':False}


def decode_image(raw: bytes):
    if not (400 <= len(raw) <= 12*1024*1024):
        raise FaceSelectionError('INVALID_IMAGE: Choose a complete image under 12MB.')
    frame=cv2.imdecode(np.frombuffer(raw,dtype=np.uint8),cv2.IMREAD_COLOR)
    if frame is None:
        raise FaceSelectionError('INVALID_IMAGE: Use a readable JPEG, PNG or WebP photo.')
    height,width=frame.shape[:2]
    if min(height,width)<120 or height*width>50_000_000:
        raise FaceSelectionError('IMAGE_DIMENSIONS: Image too small or over 50 megapixels.')
    return frame


def focus_face(frame):
    """Isolate the primary face ROI; discard most background before recognition."""
    height,width=frame.shape[:2]
    boxes,method=detect(frame,max_dimension=480 if _model_path() is not None else 640)
    face,ignored=choose_primary(boxes,width,height)
    # Slight context helps FaceNet512 extract a face without background scenery.
    pad_x=round(face['w']*.17);pad_y=round(face['h']*.19)
    x0=max(0,round(face['x'])-pad_x);y0=max(0,round(face['y'])-pad_y)
    x1=min(width,round(face['x']+face['w'])+pad_x)
    y1=min(height,round(face['y']+face['h'])+pad_y)
    crop=frame[y0:y1,x0:x1]
    if crop.size==0 or min(crop.shape[:2])<70:
        raise FaceSelectionError('FACE_TOO_SMALL: Face crop too small. Move closer.')
    if cv2.Laplacian(cv2.cvtColor(crop,cv2.COLOR_BGR2GRAY),cv2.CV_64F).var() < 7:
        raise FaceSelectionError('FACE_BLURRY: Face is blurry. Hold the camera steady.')
    return crop,{'ignored_background_faces':ignored,'detector':method,
                 'face_box':{'x':round(face['x']/width,4),'y':round(face['y']/height,4),
                             'width':round(face['w']/width,4),'height':round(face['h']/height,4)}}
