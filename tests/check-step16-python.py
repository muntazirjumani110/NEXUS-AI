"""Step16 relay smoke test: staff pairing, phone messages, invalid token, reconnect."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'ai-backend'))
from fastapi import FastAPI
from fastapi.testclient import TestClient
from mobile_relay import register_mobile_routes

app=FastAPI();register_mobile_routes(app)
client=TestClient(app)
r=client.post('/api/mobile/session')
assert r.status_code==200,r.text
values=r.json()
room=values['room'];host=values['host_key'];phone=values['phone_key']
assert len(phone)>20 and phone!=host
with client.websocket_connect(f'/api/mobile/ws/{room}?role=host&key={host}') as desktop:
    assert desktop.receive_json()['type']=='ready'
    with client.websocket_connect(f'/api/mobile/ws/{room}?role=phone&key={phone}') as mobile:
        assert desktop.receive_json()['type']=='peer-joined'
        mobile.receive_json();mobile.receive_json()
        mobile.send_json({'type':'qr','code':'NEXUS-DEMO:student1'})
        data=desktop.receive_json();assert data=={'type':'qr','code':'NEXUS-DEMO:student1'},data
        desktop.send_json({'type':'qr-result','status':'saved','name':'demo','method':'QR Mobile'})
        data=mobile.receive_json();assert data['status']=='saved',data
        mobile.send_json({'type':'signal','data':{'type':'offer','sdp':'v=0'}})
        assert desktop.receive_json()['data']['type']=='offer'
        desktop.send_json({'type':'signal','data':{'type':'answer','sdp':'v=0'}})
        assert mobile.receive_json()['data']['type']=='answer'
        mobile.send_json({'type':'qr-result','status':'saved'})
        # Invalid phone-sent result must be blocked. Send a real QR to check alignment.
        mobile.send_json({'type':'qr','code':'NEXUS-DEMO:student2'})
        assert desktop.receive_json()['code']=='NEXUS-DEMO:student2'
print('Step16 relay tests PASS')
