# Ride Ledger (Chốt Cung) — ghi chú cho AI/người làm tiếp (Antigravity, Claude, ...)

App PWA 1 file (`index.html`, vanilla JS, không build) lên kế hoạch + chia tiền tour biker. Sổ chung realtime qua Firebase Firestore (project `chot-cung-biker-65`, đăng nhập ẩn danh).

## Hiện trạng (cập nhật 16/12/2026, đã kiểm tra: site khớp repo, v7.8.1)
- Bản chạy thật: https://rideledger.pages.dev/ (Cloudflare Pages). Link cũ GitHub Pages đã bỏ, đừng thêm lại redirect/service worker cũ.
- Version: **v7.8.1**. `index.html` và `sw.js` trong repo đã được lấy lại từ bản deploy v7.8.1. Mỗi lần đổi code phải tăng `VERSION` trong `sw.js` để máy cũ nhận bản mới.
- Đã xong: gợi ý cài app ra màn hình chính (sheet Add to Home Screen / Later, nhớ "để sau" 1 tuần, hướng dẫn riêng cho iPhone và cho link mở trong Zalo/Messenger; code ở cuối `index.html`, mục "Install (PWA & Mobile Home Screen Prompt)", key localStorage `ride-ledger-install-snooze` / `ride-ledger-installed`). Web không tự thêm icon được nếu người dùng không bấm, nên đây là mức tự động tối đa. Mới đọc code, chưa test trên nhiều máy thật.
- `firestore.rules` đã sửa cho khớp client v7.8 (thêm field `by` ở `members` và `expenses`) và đã được deploy. Đã có test rules (xem dưới) 36/36 pass.

## Deploy & hạ tầng
- Hosting: Cloudflare Pages, project `rideledger`, kết nối GitHub `johnwalker65/tour-fee-cal`, nhánh production `main`. **Push lên `main` là tự deploy** (không cần wrangler).
- Build command: `mkdir -p dist && cp -r index.html sw.js manifest.webmanifest icons dist/`, output `dist`. Chỉ 4 thứ đó được đưa lên site; muốn thêm file/thư mục cho app thì phải thêm vào lệnh `cp`.
- Link cũ GitHub Pages (`johnwalker65.github.io/tour-fee-cal`) phải để chết. Chủ repo đã bấm tắt (Settings → Pages) nhưng mỗi lần push lên `main` link cũ vẫn bị build lại và trả 200 (kiểm tra 16/12/2026), tức GitHub Pages chưa tắt thật hoặc bị bật lại. Việc cần làm: xác nhận Settings → Pages không còn "Your site is live", rồi kiểm tra `curl -I https://johnwalker65.github.io/tour-fee-cal/` ra 404 **sau một lần push**. Người dùng được nhắn xoá icon cũ rồi cài lại từ `rideledger.pages.dev`. Không dựng lại redirect, không bật lại GitHub Pages.
- Firebase rules deploy tay: `npx.cmd -y firebase-tools@latest deploy --only firestore:rules` (không tự động).
- Quyền chủ hành trình gắn với trình duyệt từng máy; mất thì lấy lại bằng khoá khôi phục (16 ký tự) trong **Mã hành trình**.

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
