# Ride Ledger (Chốt Cung) — ghi chú cho AI/người làm tiếp (Antigravity, Claude, ...)

App PWA 1 file (`index.html`, vanilla JS, không build) lên kế hoạch + chia tiền tour biker. Sổ chung realtime qua Firebase Firestore (project `chot-cung-biker-65`, đăng nhập ẩn danh).

## Hiện trạng (cập nhật 16/12/2026)
- Bản chạy thật: https://rideledger.pages.dev/ (Cloudflare Pages). Link cũ GitHub Pages đã bỏ, đừng thêm lại redirect/service worker cũ.
- Version: **v7.8.1**. `index.html` và `sw.js` trong repo đã được lấy lại từ bản deploy v7.8.1. Mỗi lần đổi code phải tăng `VERSION` trong `sw.js` để máy cũ nhận bản mới.
- Đã xong: gợi ý cài app ra màn hình chính (sheet Add to Home Screen / Later, nhớ "để sau" 1 tuần, hướng dẫn riêng cho iPhone và cho link mở trong Zalo/Messenger; code ở cuối `index.html`, mục "Install (PWA & Mobile Home Screen Prompt)", key localStorage `ride-ledger-install-snooze` / `ride-ledger-installed`). Web không tự thêm icon được nếu người dùng không bấm, nên đây là mức tự động tối đa. Mới đọc code, chưa test trên nhiều máy thật.
- `firestore.rules` đã sửa cho khớp client v7.8 (thêm field `by` ở `members` và `expenses`) và đã được deploy. Đã có test rules (xem dưới) 36/36 pass.

## Quy ước
- Giao diện EN/VI: chuỗi gốc tiếng Anh, bản dịch ở object `VI` trong `index.html`. Thêm chuỗi mới thì thêm cả bản VI.
- Mỗi lần client ghi thêm field vào Firestore: sửa `firestore.rules` (danh sách `hasOnly` + kiểm tra kiểu), chạy test, rồi deploy: `npx.cmd -y firebase-tools@latest deploy --only firestore:rules` (PowerShell).
- Quyền xoá khoản chi/thành viên hiện chỉ chặn ở phía app (`canDeleteExpense`, `canDeleteMember`), rules vẫn cho xoá nếu mã hành trình hợp lệ.
- Icon/logo tạo bằng `python tools/make-assets.py`.

## Test rules
```
npm install
npm run test:rules
```
Cần Java (emulator Firestore). Test nằm ở `tests/rules.test.mjs`, cấu hình emulator ở `firebase.test.json`.

## Việc có thể làm tiếp
- Test tính năng cài app trên Android/iPhone/Zalo thật.
- Chặn xoá khoản chi/thành viên ở rules theo `by` nếu muốn bảo mật chắc hơn.
