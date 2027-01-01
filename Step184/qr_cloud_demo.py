"""One-use, short-lived QR for the existing staff-authorized adult demo.
Opaque server-generated tokens; ordinary static student cards remain local-only.
A QR is not identity proof. No token, image or local ID reaches Supabase.
"""
import re
import secrets
import threading
import time
import cloud_demo_sync as sync

PREFIX='NEXUS-CLOUD-DEMO:'
TTL=120
CLAIM_TTL=15
_LOCK=threading.Lock()
_ACTIVE=None
_CLAIM=None

def active_session():
    s=sync.SESSION
    if s is None or s.closed or time.monotonic()>=s.expires:
        return None
    return s

def issue(roll, local_id):
    global _ACTIVE,_CLAIM
    s=active_session()
    if s is None:
        return {'outcome':'session_unavailable'}
    if roll!=sync.ROLL or not isinstance(local_id,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',local_id):
        return {'outcome':'invalid_student'}
    code=PREFIX+secrets.token_urlsafe(24)
    with _LOCK:
        _ACTIVE=(code,local_id,time.monotonic()+TTL,s,sync.day())
        _CLAIM=None
    return {'outcome':'issued','code':code,'expires_in':TTL}

def claim(code):
    global _ACTIVE,_CLAIM
    with _LOCK:
        item=_ACTIVE
        if item is None or not isinstance(code,str) or not re.fullmatch(r'NEXUS-CLOUD-DEMO:[A-Za-z0-9_-]{32}',code) or not secrets.compare_digest(code,item[0]):
            return {'outcome':'invalid_or_used'}
        _ACTIVE=None
        if time.monotonic()>=item[2] or item[3] is not active_session() or item[4]!=sync.day():
            return {'outcome':'expired'}
        ticket=secrets.token_urlsafe(24)
        _CLAIM=(ticket,time.monotonic()+CLAIM_TTL,item[3],item[4])
        return {'outcome':'claimed','claim':ticket,'local_id':item[1],'roll':sync.ROLL,'class_code':sync.CLASS}

def commit(ticket):
    global _CLAIM
    with _LOCK:
        item=_CLAIM
        if not item or not isinstance(ticket,str) or not re.fullmatch(r'[A-Za-z0-9_-]{32}',ticket) or not secrets.compare_digest(ticket,item[0]):
            return {'outcome':'invalid_or_used'}
        _CLAIM=None
        if time.monotonic()>=item[1] or item[2] is not active_session() or item[3]!=sync.day():
            return {'outcome':'expired'}
    result=item[2].offer_approved()
    if result in ('queued','pending','already_recorded'):
        print('[Cloud QR Demo] One-use code accepted: '+result+'. Cloud method: Manual.',flush=True)
    return {'outcome':result}
