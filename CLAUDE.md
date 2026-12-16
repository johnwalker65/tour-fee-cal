# Ride Ledger (Chốt Cung) — ghi chú cho người/AI làm tiếp

App PWA 1 file (`index.html`, vanilla JS, không build) lên kế hoạch + chia tiền tour biker. Sổ chung realtime qua Firebase Firestore (project `chot-cung-biker-65`, rules ở `firestore.rules`, đăng nhập ẩn danh).

- Bản chạy thật: https://rideledger.pages.dev/ (Cloudflare Pages). Link cũ GitHub Pages đã bỏ, đừng thêm lại.
- Version hiện tại: v7.8.0. Mỗi lần đổi code phải tăng `VERSION` trong `sw.js` để máy cũ nhận bản mới.
- Giao diện 2 ngôn ngữ EN/VI: chuỗi gốc tiếng Anh, bản dịch ở object `VI` trong `index.html`. Thêm chuỗi mới thì thêm cả bản VI.
- Sửa `firestore.rules` thì phải deploy: `npx firebase-tools deploy --only firestore:rules`. Rules trong repo có thể chưa phản ánh đúng bản đang deploy từ sau v7.2, kiểm tra trên Firebase Console.
- Gợi ý cài app (sheet "Add to Home Screen") nằm ở cuối `index.html`, mục `Install (PWA & Mobile Home Screen Prompt)`. Snooze 3 ngày, key localStorage `ride-ledger-install-snooze` / `ride-ledger-installed`. Chưa test trên máy thật ngoài Chrome/Safari.
- Icon/logo tạo bằng `python tools/make-assets.py`.
- `index.html` và `sw.js` trong repo được lấy lại từ bản deploy v7.8.0; thay đổi cục bộ chưa commit từ trước đó (nếu có) có thể chưa nằm ở đây.
