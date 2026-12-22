# Ride Ledger (Chốt Cung) — ghi chú cho AI/người làm tiếp (Antigravity, Claude, ...)

App PWA 1 file (`index.html`, vanilla JS, không build) lên kế hoạch + chia tiền tour biker. Sổ chung realtime qua Firebase Firestore (project `chot-cung-biker-65`, đăng nhập ẩn danh).

## Hiện trạng (cập nhật 22/12/2026; repo ở v7.13.3, site đã kiểm tra chạy v7.13.2)
- Bản chạy thật: https://rideledger.pages.dev/ (Cloudflare Pages). Link cũ GitHub Pages đã bỏ, đừng thêm lại redirect/service worker cũ.
- Version: **v7.13.3**. Mỗi lần đổi code phải tăng `VERSION` trong `sw.js` để máy cũ nhận bản mới.
- Đã xong: gợi ý cài app ra màn hình chính (sheet Add to Home Screen / Later, nhớ "để sau" 1 tuần, hướng dẫn riêng cho iPhone và cho link mở trong Zalo/Messenger; code ở cuối `index.html`, mục "Install (PWA & Mobile Home Screen Prompt)", key localStorage `ride-ledger-install-snooze` / `ride-ledger-installed`). Web không tự thêm icon được nếu người dùng không bấm, nên đây là mức tự động tối đa. Mới đọc code, chưa test trên nhiều máy thật.
- `firestore.rules` đã sửa cho khớp client v7.8 (thêm field `by` ở `members` và `expenses`) và đã được deploy. Test rules (xem dưới) 57/57 pass ngày 22/12/2026.

## Deploy & hạ tầng
- Hosting: Cloudflare Pages, project `rideledger`, kết nối GitHub `johnwalker65/tour-fee-cal`, nhánh production `main`. **Push lên `main` là tự deploy** (không cần wrangler).
- Build command: `mkdir -p dist && cp -r index.html sw.js manifest.webmanifest icons dist/`, output `dist`. Chỉ 4 thứ đó được đưa lên site; muốn thêm file/thư mục cho app thì phải thêm vào lệnh `cp`.
- Link cũ GitHub Pages (`johnwalker65.github.io/tour-fee-cal`) đã tắt hẳn bằng Settings → Pages → Branch = **None** (Unpublish site một mình không đủ: cấu hình vẫn còn nên push là build lại). Kiểm tra 16/12/2026. Nếu `curl -I https://johnwalker65.github.io/tour-fee-cal/` ra 200 thì GitHub Pages đã bị bật lại, phải đặt lại Branch = None. Người dùng được nhắn xoá icon cũ rồi cài lại từ `rideledger.pages.dev`. Không dựng lại redirect, không bật lại GitHub Pages.
- Firebase rules deploy tay: `npx.cmd -y firebase-tools@latest deploy --only firestore:rules` (không tự động).
- Quyền chủ hành trình gắn với trình duyệt từng máy; mất thì lấy lại bằng khoá khôi phục (16 ký tự) trong **Mã hành trình**.

## Push thông báo (v7.9.0)
Báo cho cả đoàn khi có: điểm phát sinh, giờ xuất phát (tick "Thông báo cho cả đoàn"), khoản chi mới, người mới vào đoàn. Hoạt động cả khi đóng app.
- Client (`index.html`, mục "Web Push"): nút Bật/Tắt thông báo đoàn ở tab Route; `sendPush(code, tag, build)` gọi `/api/notify` với nội dung cả EN và VI (`bi()`); mỗi máy nhận đúng ngôn ngữ đang dùng. Máy gửi không nhận lại thông báo của chính mình (loại theo uid).
- Server: `functions/api/*` (Cloudflare Pages Functions, không phụ thuộc thư viện): `vapid` (trả public key), `subscribe`, `unsubscribe`, `notify`. Mã hoá Web Push (RFC 8291) + VAPID (RFC 8292) viết tay bằng WebCrypto trong `functions/api/_push.js`. Đăng ký thiết bị lưu ở Cloudflare KV, khoá `s:{MÃ}:{hash endpoint}`, hết hạn 90 ngày (app tự gia hạn mỗi lần mở).
- Service worker (`sw.js`): xử lý `push` và `notificationclick`. App đang mở trên màn hình thì bỏ qua push (đã có banner trong app), trừ iPhone vì iOS bắt buộc hiện mọi push.
- Cần cấu hình trên Cloudflare (project `rideledger`): KV binding `PUSH_KV`; biến `VAPID_PUBLIC_KEY` (text), `VAPID_PRIVATE_KEY` (secret), tuỳ chọn `VAPID_SUBJECT` (`mailto:...`). Tạo cặp khoá bằng `node tools/gen-vapid.mjs`. Chưa cấu hình thì `/api/vapid` trả 503 và app tự ẩn nút bật thông báo.
- iPhone chỉ nhận push khi app đã được thêm vào Màn hình chính (iOS 16.4+).
- Chống lạm dụng: chỉ cùng origin, mã hành trình hợp lệ, giới hạn 30 thông báo/phút/hành trình và 60/phút/IP, endpoint chỉ nhận các dịch vụ push thật (FCM, Mozilla, Apple, Windows). Ai có mã hành trình đều gửi được thông báo (cùng mô hình bảo mật với sổ chung).
- Test: `npm run test:push` (mã hoá/giải mã, JWT, lọc người gửi, ngôn ngữ, xoá thiết bị hết hạn, giới hạn tốc độ). `npm test` chạy cả test rules.

## Tính năng v7.11 (chưa deploy rules thì ảnh hoá đơn/ngân hàng không đồng bộ được)
- **VietQR**: hồ sơ thành viên có `bank` = `BIN:SốTK` (rules: 6 số BIN + `:` + 6-19 số). Màn Chốt sổ có nút QR cho mỗi khoản chuyển nếu người nhận có `bank`; ảnh QR lấy từ `img.vietqr.io` (cần mạng).
- **Ảnh hoá đơn**: field `photo` trên khoản chi, JPEG data URL nén còn ~95 KB, rules cho tối đa 100000 ký tự.
- **Thời tiết**: Open-Meteo (không cần khoá), chỉ cho điểm dừng có toạ độ trong link Maps và ngày nằm trong 15 ngày tới.
- **Thẻ chia sẻ dạng ảnh**: vẽ bằng canvas (`makeCard`): chốt sổ và tổng kết chuyến đi.
- **Giao diện theo mùa** (Giáng sinh, Năm mới, Tết): tự đổi theo ngày; xem thử bằng `?theme=xmas|ny|tet|off`. Tết 2027 là 6/2; năm khác thêm vào `TET_DATES`.
- Sửa rules rồi phải chạy test và deploy trước khi dùng field mới trên máy thật: nếu client ghi `bank`/`photo` mà rules cũ chưa có thì lần ghi đó bị từ chối.

## Tính năng v7.11.1 – v7.13.3
- **Ra mắt công khai**: lần đầu vào mặc định tiếng Việt, icon mới, tên "Ride Ledger - Nomad Republic", ảnh xem trước khi chia sẻ link (OG).
- **Chốt sổ**: đánh dấu khoản đã trả, lưu ở `trips/{mã}/settlements/{from_to}` (`paid`, `amount`, `at`, `by`). Số tiền đổi (lệch từ 100₫) thì dấu "đã trả" không còn tính.
- **Bình chọn đoàn** (tab Chuẩn bị): `trips/{mã}/polls`, 2-8 lựa chọn; chỉ chủ/người được duyệt xoá được.
- **Road SOS**: lấy GPS, gửi báo động cho đoàn, gọi nhanh Lead/Sweep.
- **Cảnh báo tầm xăng** theo số km đặt trong Cài đặt; **Rider Passport** là thống kê cá nhân qua các hành trình trên máy.
- **My Maps**: nút xoá cả lộ trình, lựa chọn thay thế khi import.
- **Tab Cài đặt**: hồ sơ, chế độ tối, bật/tắt giao diện theo mùa, sao lưu, ép tải bản mới.
- **Màn chào**: nút "Vào màn hình chính" biến hành trình tạm thành hành trình thường trên máy.
- **Giới hạn chia tiền** tăng từ 60 lên 150 người trong rules.

- **Ảnh đại diện** (v7.13.6): `avatar` trên thành viên, JPEG vuông 96px, tối đa 12000 ký tự (rules). Phải deploy rules trước khi push client.

## Quy ước
- Giao diện EN/VI: chuỗi gốc tiếng Anh, bản dịch ở object `VI` trong `index.html`. Thêm chuỗi mới thì thêm cả bản VI.
- Mỗi lần client ghi thêm field vào Firestore: sửa `firestore.rules` (danh sách `hasOnly` + kiểm tra kiểu), chạy test, rồi deploy: `npx.cmd -y firebase-tools@latest deploy --only firestore:rules` (PowerShell).
- Quyền xoá khoản chi/thành viên được chặn cả ở app (`canDeleteExpense`, `canDeleteMember`) và rules: chủ/người được duyệt xoá tất cả, người khác chỉ xoá cái mình tạo (`by`).
- Icon/logo tạo bằng `python tools/make-assets.py`.

## Test rules
```
npm install
npm run test:rules
```
Cần Java 11+ (emulator Firestore; máy này đã cài Temurin 21, nhưng Java 8 cũ có thể đứng trước trong PATH, khi đó đặt `JAVA_HOME`). Đừng `npm install` ngay trong thư mục Google Drive (rất dễ kẹt): copy `package.json`, `firestore.rules`, `firebase.test.json`, `tests/` ra thư mục tạm rồi chạy. Test rules nằm ở `tests/rules.test.mjs`, cấu hình emulator ở `firebase.test.json`.

## Việc có thể làm tiếp
- Test tính năng cài app trên Android/iPhone/Zalo thật.
