# NEXUS AI Step 8 — Teacher Admin Controls, Password Choice, Forgot Password, Parent Cleanup

This is an updated **local browser demonstration**, based on `NEXUS_AI_STEP8_TEACHER_ACCESS_PASSWORD_FIXED.zip`.
Existing Parent Setup (non-expiring, one-use), automatic roll numbers, printable student ID, class/quiz and role dashboards remain in the source.

## 1. Teacher access is controlled by Admin

- Sign in as **Admin**, open **Accounts & Approvals**.
- Under **Create teacher login**: enter teacher name, email/username and class. Copy the temporary password; teacher sets their own password at first login.
- Under **Teacher access management**: choose **Remove Access**, **Restore Access**, or **Reset Password**. Removing access disables login and retains attendance and exam history; it does not destroy history.

## 2. Flexible passwords (demo only)

- Student signup, Parent Activation, Teacher first-login password change, and Student/Parent password reset allow **any non-empty password**. Five or six characters are allowed; 10 are not required.
- Short passwords are easy to guess. For real children/parents, a secure production server should enforce stronger passwords, identity verification, MFA/OTP limits and recovery rules.

## 3. Forgot Password (Student and Parent)

1. Logout, open **Forgot Password** on login.
2. Choose **Student** (username) or **Parent** (mobile number) and press **Request Reset from Admin**.
3. Admin opens **Accounts & Approvals** → **Student & Parent password recovery**, independently verifies identity / guardian relationship and clicks **Verify & generate code**.
4. Admin copies the **12-character one-time reset code** and shares it privately, optionally via the WhatsApp link (WhatsApp requires pressing Send manually). No automatic WhatsApp/SMS is sent.
5. User enters the same username/number, reset code and a new password in **Forgot Password** → **Set New Password**.
6. Previous password stops working. The reset code is removed after successful use, is limited to five wrong attempts, and Admin can cancel/replace it.

**Important:** Reset requests/codes are stored only in the same browser's localStorage. Separate devices cannot see or use each other's records until real backend/database and verified-delivery integration is added. Do not use this recovery mechanism with real user data.

## 4. Parent records and duplicate cleanup

In Admin → **Accounts & Approvals** → **Parent accounts & WhatsApp invitations**:
- **Edit:** Update the parent's name or WhatsApp/mobile number. Changes flow to linked students. Changing the phone number revokes an unused invite; send a fresh one.
- **Delete:** Delete an **unlinked** unused/incorrect parent record. Records linked to students cannot be deleted directly.
- **Merge into [name]:** Available for verified duplicate parent records with exactly the same normalized Pakistani mobile number. The existing active account is preferred. Students are relinked, with attendance/results left unchanged; the old duplicate account and invite are removed.
- **Generate/Replace setup code** and **Cancel code** remain available; invalid placeholder numbers block code generation until corrected.

**Verify guardian identity before editing or merging.** A matching telephone number alone is not proof that two records refer to the same person.

## 5. How to run from VS Code on Windows

1. Extract the ZIP. Open the extracted `nexus-ai` folder.
2. In Terminal / PowerShell run:

```powershell
npm.cmd install
npm.cmd run dev
```

3. Open the `http://localhost:...` address printed by Vite.
4. Use the **same browser and same localhost address/port** that holds your old demo data. Backup the original ZIP and existing folder first; do not clear localStorage or use Settings → Reset Demo Data. Replacing source files does **not** copy data between browser origins or devices.

## 6. Verification and limitation

Automated tests under `tests/` check password length, one-time reset, wrong-attempt lockout, merged parent links, teacher controls, parent activation and roll-number generation. TypeScript JSX parser confirms syntax.
The full React/Vite build and browser click-through **could not** be run in this environment: npm registry could not be reached (`EAI_AGAIN`). Verify login and these flows locally before presenting them as fully tested.

## 7. Suggested quick demo

- Create a fictional Student → Admin approval → automatic roll number → Parent activation.
- Create a fictional Teacher → login → set a 5-character demo password → logout → login.
- Admin disables the Teacher; confirm access is blocked; restore and reset.
- Student presses Forgot Password → Admin issues code → Student changes password and logs in.
- In Parent accounts, edit a fictional parent contact, then delete an unlinked fake record. For duplicate phone records, merge them and confirm linked children remain visible.
