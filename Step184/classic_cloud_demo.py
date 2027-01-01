"""Short-lived, one-use recognition evidence for the consenting adult demo.
This does not verify liveness or establish identity for production attendance.
"""
import hashlib
import math
import secrets
import threading
import time
import cloud_demo_sync as sync

_LOCK=threading.Lock()
_TICKETS={}
WINDOW=12.0
MIN_GAP=0.9

def purge(now):
    for key, item in list(_TICKETS.items()):
        if now-item[0]>WINDOW or item[3] is not sync.SESSION:
            _TICKETS.pop(key,None)

def issue(result, raw):
    session=sync.SESSION
    if session is None or session.closed or time.monotonic()>=session.expires:
        return None
    if (result.get('status')!='candidate_for_staff_review' or
            result.get('candidate_id')!=sync.ROLL or
            not result.get('face_box') or result.get('ignored_background_faces')):
        return None
    try:
        distance=float(result['distance'])
        count=float(result['sample_count'])
    except (KeyError,TypeError,ValueError,OverflowError):
        return None
    if not math.isfinite(distance) or not 0<=distance<=0.23 or not math.isfinite(count) or count<2 or not count.is_integer():
        return None
    now=time.monotonic()
    digest=hashlib.sha256(raw).digest()
    with _LOCK:
        purge(now)
        if len(_TICKETS)>=32:
            _TICKETS.pop(min(_TICKETS,key=lambda k:_TICKETS[k][0]),None)
        key=secrets.token_urlsafe(24)
        _TICKETS[key]=(now,digest,sync.ROLL,session)
        return key

def accept(first,second):
    if not isinstance(first,str) or not isinstance(second,str) or first==second:
        return 'invalid_evidence'
    now=time.monotonic()
    with _LOCK:
        purge(now)
        a=_TICKETS.pop(first,None)
        b=_TICKETS.pop(second,None)
    if a is None or b is None or a[3] is not b[3] or a[3] is not sync.SESSION:
        return 'invalid_evidence'
    if a[2]!=sync.ROLL or b[2]!=sync.ROLL or a[1]==b[1] or not MIN_GAP<=b[0]-a[0]<=WINDOW:
        return 'invalid_evidence'
    session=a[3]
    if session.closed or time.monotonic()>=session.expires:
        return 'session_unavailable'
    result=session.offer_approved()
    if result in ('queued','pending','already_recorded'):
        print('[Cloud Classic Demo] Two eligible scans accepted: '+result+'. Cloud method: Manual.',flush=True)
    return result
