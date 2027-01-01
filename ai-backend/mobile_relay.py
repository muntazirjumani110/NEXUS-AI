"""Step 16 optional in-memory phone->laptop pairing relay; LOCAL ADULT DEMO ONLY.

The relay transports SDP/ICE + phone QR text, never attendance database changes.
Host browser decides attendance. Rooms last five minutes for initial pairing.
No authentication suitable for student data or public deployment is provided.
"""
import json
import secrets
import time
from fastapi import HTTPException, WebSocket, WebSocketDisconnect

_ROOMS = {}
_MAX_MESSAGE = 90_000
_PAIR_SECONDS = 5 * 60


def register_mobile_routes(app):
    @app.post('/api/mobile/session')
    async def create_mobile_session():
        now=time.monotonic()
        for room in list(_ROOMS):
            if _ROOMS[room]['expires'] < now and not _ROOMS[room]['peers']:
                del _ROOMS[room]
        # Prevent unlimited untrusted in-memory sessions.
        if len(_ROOMS)>=64:
            raise HTTPException(429, 'Too many pairing sessions. Restart local demo backend if needed.')
        room=secrets.token_urlsafe(9)
        host_key=secrets.token_urlsafe(24)
        phone_key=secrets.token_urlsafe(24)
        _ROOMS[room]={'expires':now+_PAIR_SECONDS,'keys':{'host':host_key,'phone':phone_key},'peers':{}}
        return {'room':room,'host_key':host_key,'phone_key':phone_key,'expires_in':_PAIR_SECONDS,'demo_only':True}

    @app.websocket('/api/mobile/ws/{room}')
    async def mobile_signal(websocket:WebSocket,room:str):
        role=websocket.query_params.get('role','')
        key=websocket.query_params.get('key','')
        item=_ROOMS.get(room)
        if not item or role not in ('host','phone') or not secrets.compare_digest(item['keys'][role],key):
            await websocket.close(code=4403)
            return
        if time.monotonic()>item['expires'] and role not in item['peers']:
            await websocket.close(code=4408)
            return
        if role in item['peers']:
            await websocket.close(code=4409)
            return
        await websocket.accept()
        item['peers'][role]=websocket
        other_role='phone' if role=='host' else 'host'
        try:
            await websocket.send_json({'type':'ready','role':role})
            if other_role in item['peers']:
                await item['peers'][other_role].send_json({'type':'peer-joined','role':role})
                await websocket.send_json({'type':'peer-joined','role':other_role})
            while True:
                raw=await websocket.receive_text()
                if len(raw)>_MAX_MESSAGE:
                    await websocket.close(code=4400)
                    break
                try:
                    event=json.loads(raw)
                except (ValueError,TypeError):
                    continue
                if not isinstance(event,dict) or event.get('type') not in ('signal','qr','qr-result','notice'):
                    continue
                # Phone cannot spoof a saved result and host cannot submit a scan.
                if event['type']=='qr' and role!='phone':continue
                if event['type']=='qr-result' and role!='host':continue
                if event['type']=='qr' and (not isinstance(event.get('code'),str) or len(event['code'])>160):continue
                if event['type']=='signal' and (not isinstance(event.get('data'),dict)):
                    continue
                dest=item['peers'].get(other_role)
                if dest:
                    try:
                        await dest.send_json(event)
                    except (RuntimeError,WebSocketDisconnect):
                        pass
        except WebSocketDisconnect:
            pass
        finally:
            if item['peers'].get(role) is websocket:
                item['peers'].pop(role,None)
            dest=item['peers'].get(other_role)
            if dest:
                try:await dest.send_json({'type':'peer-left','role':role})
                except (RuntimeError,WebSocketDisconnect):pass
            if not item['peers']:
                _ROOMS.pop(room,None)
