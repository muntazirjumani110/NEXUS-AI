"""Local launcher. Derive the vault key from a private passphrase, never store it."""
import base64
import getpass
import os
import hashlib
from pathlib import Path
import uvicorn

def configure():
    if os.getenv('NEXUS_VAULT_KEY'):
        return
    folder = Path(__file__).resolve().parent/'private_demo'
    folder.mkdir(mode=0o700,exist_ok=True)
    salt = folder/'arc.salt'
    if not salt.exists():
        if (folder/'arc-r100.enc').exists():
            raise SystemExit('Restore original arc.salt or supply original NEXUS_VAULT_KEY.')
        salt.write_bytes(os.urandom(16))
    password=getpass.getpass('Private ArcFace passphrase (12+ characters, same each run): ')
    if len(password)<12:
        raise SystemExit('Passphrase too short. Restart with 12+ characters.')
    if not (folder/'arc-r100.enc').exists() and password!=getpass.getpass('Confirm passphrase: '):
        raise SystemExit('Passphrases differ.')
    key=hashlib.pbkdf2_hmac('sha256',password.encode(),salt.read_bytes(),600000,32)
    os.environ['NEXUS_VAULT_KEY']=base64.urlsafe_b64encode(key).decode()

if __name__=='__main__':
    configure()
    uvicorn.run('api:app',host='127.0.0.1',port=8000,access_log=False)
