"""One operator at a time. Camera credentials and encryption key stay server-side."""
import base64
import threading
import os
import time
import cv2
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from face_detector import decode_image
from face_engine import STUDENT_ID_RE
from walk182 import MOBILE, Engine, Store, Stream, usable


def register(app, auth):
    router = APIRouter(prefix='/api/walk',dependencies=[Depends(auth)])
    lock = threading.Lock()
    state = {}

    def store():
        if 'store' not in state:
            key = os.getenv('NEXUS_VAULT_KEY')
            if not key:
                raise HTTPException(503,'Set NEXUS_VAULT_KEY first. See WALKTHROUGH.md')
            try:
                state['store'] = Store(key)
            except Exception:
                raise HTTPException(503,'Cannot unlock vault. Check the original key.')
        return state['store']

    def engine():
        if 'engine' not in state:
            try:
                state['engine'] = Engine()
            except ValueError as e:
                raise HTTPException(503,str(e))
            except Exception:
                raise HTTPException(503,'Check ONNX files and requirements-walk.txt')
        return state['engine']

    def reset():
        if 'camera' in state:
            state.pop('camera').release()
        state.pop('stream',None)
        state.pop('sid',None)

    @router.get('/rolls')
    def rolls():
        with lock:
            return sorted(store().rows)

    @router.post('/enroll')
    def enroll(roll:str=Form(...), consent:bool=Form(...), photos:list[UploadFile]=File(...)):
        if not MOBILE:
            raise HTTPException(403,'R100 vault is read-only in 18.2')
        if not consent or not STUDENT_ID_RE.fullmatch(roll) or not 2<=len(photos)<=5:
            raise HTTPException(422,'Confirm adult consent and choose 2–5 distinct images.')
        with lock:
            vault, net = store(), engine()
            if roll in vault.rows:
                raise HTTPException(409,'Existing roll protected')
            samples, seen = [], set()
            try:
                for photo in photos:
                    raw = photo.file.read(12*1024*1024+1)
                    if raw in seen:
                        raise ValueError('Duplicate image')
                    seen.add(raw)
                    frame = decode_image(raw)
                    img, boxes, points = net.detect(frame)
                    if len(boxes)!=1 or points is None:
                        raise ValueError('Exactly one face required per photo')
                    x,y,X,Y = boxes[0,:4].astype(int).clip(0)
                    if not usable(frame[y:Y,x:X],boxes[0,4]):
                        raise ValueError('Use a clearer, well-lit close-up')
                    samples.append(net.embedding(img,points[0]))
                vault.change(roll,samples)
                reset()
                return sorted(vault.rows)
            except ValueError as e:
                raise HTTPException(422,str(e))

    @router.post('/stop')
    def stop(sid:str=Form(...)):
        with lock:
            if state.get('sid')==sid:
                reset()
            return {'stopped':True}

    @router.post('/frame')
    def scan(sid:str=Form(...),phase:str=Form("review"),consent:bool=Form(...),image:UploadFile|None=File(None)):
        if not consent:
            raise HTTPException(403,'Adult consent required')
        with lock:
            vault, net = store(), engine()
            if state.get('sid')!=sid or state.get('remote')!=(image is None):
                reset()
                state.update(stream=Stream(),sid=sid,remote=image is None)
            preview = None
            if image is None:
                url = os.getenv('NEXUS_RTSP','')
                if not url.startswith(('rtsp://','rtsps://')):
                    raise HTTPException(503,'Configure NEXUS_RTSP on the laptop')
                if 'camera' not in state:
                    state['camera'] = cv2.VideoCapture(url,cv2.CAP_FFMPEG,[
                        cv2.CAP_PROP_OPEN_TIMEOUT_MSEC,4000,cv2.CAP_PROP_READ_TIMEOUT_MSEC,3000])
                ok, frame = state['camera'].read()
                if not ok:
                    reset()
                    raise HTTPException(503,'IP stream unavailable. Check camera and network.')
                if frame.shape[1]>960:
                    frame=cv2.resize(frame,(960,round(960*frame.shape[0]/frame.shape[1])))
                preview=base64.b64encode(cv2.imencode('.jpg',frame)[1]).decode()
            else:
                try:
                    frame = decode_image(image.file.read(3*1024*1024+1))
                except ValueError:
                    raise HTTPException(422,'Invalid camera frame')
            start = time.perf_counter()
            stream = state['stream']
            check=None
            if phase in stream.check.labels:
                if net.pad is None:
                    raise HTTPException(409,'MiniFASNet missing. Strict mode unavailable.')
                check=stream.check.collect(phase,frame,net)
                faces=[]
            else:
                if phase not in ('review','demo','strict'):
                    raise HTTPException(403,'Unknown mode')
                if phase=='strict' and stream.check.profile is None:
                    raise HTTPException(409,'Liveness controls did not pass.')
                if hasattr(stream,'started') and stream.mode!=phase:
                    raise HTTPException(409,'Restart to change mode')
                stream.started=True
                stream.mode=phase
                faces=stream.process(frame,net,vault.gallery)
            return dict(mode='walk183',timing=getattr(stream,"timing",None) if check is None else None,check=check,faces=faces,preview=preview,provider=net.provider,pad=net.pad is not None,
                        ms=round(1000*(time.perf_counter()-start),1))
    app.include_router(router)
