# NEXUS AI - Step 2 Student Management

Roman Urdu guide:

1. VS Code mein project folder kholo, terminal mein `npm.cmd install` aur `npm.cmd run dev` chalao.
2. Top-right demo account mein admin select karo. Students page kholo.
3. Register new student form mein Name, unique Roll Number, Class aur optional Parent/Email/Photo add karo.
4. Save karne par student list update hoti hai. Search box se student dhoondo.
5. QR button se demo QR image generate/download karo. Attendance & QR page par NEXUS-DEMO code type karke attendance test karo.
6. Edit aur Delete buttons bhi admin demo mein working hain. Delete related demo attendance aur result records hata deta hai.
7. Yeh sirf local browser demo hai, real database/authentication nahi. Real student photo/phone number mat use karo.

Old local data: Same browser aur localhost origin rakho. New fields old students mein blank dikh sakte hain, unhein Edit se add karo.

Important modules: `src/App.jsx` Students component; `src/data.js` readData/writeData; `src/styles.css` student-form classes. Har important function ke upar Roman Urdu comments diye hain.
