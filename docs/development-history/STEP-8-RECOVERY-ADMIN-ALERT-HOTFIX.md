# NEXUS AI - Step 8 Student Forgot Password + Admin Requests Hotfix

**Source:** latest shared `NEXUS.zip` from the previous demo. This package does **not** reset existing browser storage and preserves automatic roll numbers, Parent Activation, Parent Management, Teacher Access and the other existing Step 8 features.

## What was wrong?

The old Forgot Password form displayed a green success message whether `requestRecovery()` actually accepted the request or silently returned false. It did this for an unknown username, an account pending approval and an approved student whose login password had never been initialized. Admin therefore had no record to review even when the form looked successful.

## Improvements

- **Matched requests:** Student and Parent reset requests now appear in the Admin recovery list, including pending/unactivated accounts with a clear status label. Admin cannot issue a code for a pending student or unactivated parent until they are eligible.
- **Unmatched requests:** Mistyped/nonmatching usernames appear only in Admin's **Unmatched reset requests** review inbox. They are never automatically linked to an account or issued a code. Repeated attempts are combined and the inbox is capped to 25 entries.
- **Admin account lookup:** Expand **Student account usernames & statuses** in **Accounts & Approvals** to see the **exact saved username**, whether registration is approved and whether a login password exists.
- **Admin recovery fallback:** For an active student, Admin can use **Start Verified Reset**, then **Verify & generate code**, after manually verifying the student's identity. This also works for admin-created active student records with no old login password.
- **Admin request popup:** An Admin bell on the top bar shows the count of pending student approvals, pending password resets, and unmatched requests; a popup opens on Admin login when requests exist or when the count increases. It updates across same-origin browser tabs; no external notifications are sent.
- **Teacher delete:** The **Remove Access** action disables a teacher login. Only after that, a separate **Delete Teacher** option permanently deletes that teacher login record. Exams, attendance and results are not deleted. Confirm carefully; deleting is not reversible in this local demo.
- **Request-saving errors:** If browser storage is blocked/full, the screen displays a storage error instead of a misleading success message.

## Run and test

1. **Back up your old `nexus-ai` folder**. Do not clear your browser's site data or click **Reset demo data**.
2. Stop any old Vite instance; extract this ZIP and open its `nexus-ai` folder in VS Code.
3. Run `npm.cmd install` (first run) and `npm.cmd run dev`. Ensure the address matches your old origin exactly, including hostname (`localhost` vs `127.0.0.1`) and port.
4. On **Student/Parent > Forgot Password**, request a password reset using the student's exact registered username.
5. Log in as Admin. The bell should show pending requests. Go to **Accounts & Approvals** and look under **Student & Parent password recovery**.
6. If the request is **Unmatched**, open **Student account usernames & statuses** and compare the username. Use the exact saved username for a new request.
7. If the account is **Pending**, approve it first; if it's **Active**, verify identity, **Verify & generate code**, then share the one-time code privately. The student enters the code, new password, and confirmation on the Forgot Password screen.
8. For teacher cleanup: Admin -> **Accounts & Approvals** -> **Teacher access management** -> **Remove Access** -> **Delete Teacher**.

## Limitations and test status

This is a **local browser-only demonstration**. It cannot deliver OTPs via WhatsApp/SMS automatically, share data across different browsers/devices, or enforce secure server-based access control. One-time reset codes are shown once to Admin and must be shared manually after identity verification. Do not enter real children's photos, real parent numbers or sensitive credentials.

Unit/smoke tests, account-recovery edge-case tests, and JSX syntax parsing passed in the working environment. **Full React build/browser interaction could not be verified** because npm registry could not be reached while installing dependencies.

## Free WhatsApp draft follow-up

Parent activation and Student/Parent password-reset code panels now use the same **Open WhatsApp with message (FREE)** action, plus a **Copy message** fallback. The Admin must verify the recipient and press **Send** within WhatsApp. This is a free click-to-chat draft, **not** automatic WhatsApp OTP delivery. Invalid Pakistani mobile numbers show a warning instead of producing a broken chat link. The parent and recovery code-generation, hashing, expiration and local storage behaviors are unchanged.
