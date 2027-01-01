NEXUS AI Step 18.3 | Windows local competition demo
1. Stop old Python and Vite servers. Extract Step183 next to src and ai-backend
   in the existing Step 18 nexus-ai installation. Keep original files.
2. Run Step183/START.cmd. Enter your existing ArcFace vault passphrase.
   Use the default browser that opens automatically. If blocked, restart
   with your default Windows browser configured. Keep the server running.
3. Live Face Attendance > ArcFace Walk-through > Auto Demo > All adults consent
   > Start. Use fictional rolls, consenting adults and existing ArcFace
   enrollments. Move slightly and stay visible for two fresh scans.
   A successful save appears in the shared local Face + QR list.
   Already present? Use the existing demo undo only for test records.
4. Auto Demo skips liveness. A moving photo/video can fool it. Do not use
   for official attendance. Auto + liveness requires live, printed photo,
   and video controls (five samples each). Start with one live adult in view.
   Failed controls stop this mode. No automatic fallback. Uncertain matches
   require review. These checks are experimental and camera dependent.
5. Classic recognition is unchanged. Face admin key entry is removed in both
   tabs. The local browser session grants access to privileged face operations.
   Use a trusted private Windows profile. Stop with Ctrl+C before leaving
   or handing the device over. Browser logout alone doesn't revoke the cookie.
   Vite binds to loopback. Direct LAN access is disabled for this launch.
   Never expose through a tunnel. This is not production authentication.
6. Rollback by closing Step183 and using the old launcher. No changes to
   original files are needed. This patch requires existing models and packages.
Tests: python Step183/test_votes.py. Full Windows camera testing still required.
