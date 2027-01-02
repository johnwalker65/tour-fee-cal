# Ride Ledger (Chốt Cung) — ghi chú cho AI/người làm tiếp (Antigravity, Claude, ...)

App PWA 1 file (`index.html`, vanilla JS, không build) lên kế hoạch + chia tiền tour biker. Sổ chung realtime qua Firebase Firestore (project `chot-cung-biker-65`, đăng nhập ẩn danh).

## Hiện trạng (cập nhật 25/12/2026; repo ở v7.21.0)
- Bản chạy thật: https://rideledger.pages.dev/ (Cloudflare Pages). Link cũ GitHub Pages đã bỏ, đừng thêm lại redirect/service worker cũ.
- Version: **v7.21.0**. Mỗi lần đổi code phải tăng `VERSION` trong `sw.js` để máy cũ nhận bản mới.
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

## Tính năng v7.14.0
- **Chế độ lái** (nút 🏍️ ở tab Lộ trình): màn hình toàn khung, chữ to, điểm dừng kế tiếp, nút Chỉ đường (Maps) và "Đã tới, đánh dấu xong" (có Hoàn tác), km còn lại hôm nay, cảnh báo tầm xăng, nút SOS. Giữ sáng màn hình bằng Screen Wake Lock (máy không hỗ trợ thì báo trên màn hình). Code: mục "Drive mode" trong `index.html`.
- **SOS dự phòng**: khi mất mạng hoặc 4G yếu, SOS có nút gửi SMS (có sẵn tọa độ GPS thô + link Maps) cho Lead/Chốt đoàn hoặc cả đoàn có số điện thoại; có banner "Không có mạng". Bản SOS vẫn lưu và gửi lại khi có sóng.
- **Chia tiền không đều**: trong form khoản chi, mục "Chia không đều" cho mỗi người một phần ½, 1, 1½, 2 hoặc 3 (field `weights` trên khoản chi, mảng cùng độ dài với `split`). Không đều thì mới lưu `weights`. **Phải deploy `firestore.rules` trước** (rules cho `weights` chỉ nhận các giá trị 0.5/1/1.5/2/3, test ở `tests/rules.test.mjs`).
- **Hoàn tác**: xoá khoản chi, xoá điểm dừng và đánh dấu xong trong chế độ lái đều có nút Hoàn tác (7 giây); không còn hộp xác nhận khi xoá khoản chi/điểm dừng.
- **Xuất CSV** (tab Chốt sổ): chi tiết khoản chi, số dư từng người, danh sách chuyển khoản; UTF-8 có BOM để Excel đọc đúng tiếng Việt.
- Sửa nhỏ: toast chúc mừng mùa lễ không còn che nút Tạo hành trình ở màn chào và chỉ hiện ở các màn khác; đệm cuối trang để nút nổi không đè chữ; chữ nút đang chọn ở Cài đặt đủ tương phản.

## Giao diện v7.15.0 (Cài đặt → Giao diện & ngôn ngữ)
- **Màu giao diện**: 5 bảng màu (Hoàng hôn mặc định, Biển, Rừng, Lửa, Than chì), lưu ở `localStorage['ride-ledger-palette']`, áp bằng `html[data-palette]`. Thêm bảng màu mới: thêm vào `PALETTES` (JS) và một khối CSS `html[data-palette="..."]` (xem khối "v7.14 colour palettes", sinh theo mẫu của các bảng đã có). Trang trí mùa lễ vẫn đè lên bảng màu trong mùa.
- **Chế độ hiển thị**: Sáng / Tối / Theo máy (`getThemeMode()` là lựa chọn, `getThemePref()` là giá trị đang hiển thị).

## Tên vai trò (v7.21.0)
Giá trị lưu trong dữ liệu (`role`) **không đổi**: `Lead dẫn đoàn`, `Chốt đoàn`, `Thủ quỹ`, `Kỹ thuật / Y tế`. Chỉ tên hiển thị đổi, khai báo trong `ROLES` (`vi` và `label`): Dẫn đoàn / Road Captain, Chốt đoàn / Sweep Rider, Thủ quỹ / Treasurer, Hỗ trợ kỹ thuật & y tế / Tech & Medic Support, Thành viên / Rider. Đừng đổi `id`, vì code, SOS, đồng bộ và dữ liệu cũ dựa vào đó. Dùng `roleLabelOf(id)` để hiển thị.

## Tìm kiếm & lọc khoản chi (v7.21.0)
Tab Chi tiêu → Đã chi: khi có từ 4 khoản trở lên sẽ hiện ô tìm kiếm (không phân biệt dấu; khớp mô tả, hạng mục, người trả, ngày, số tiền) cùng bộ lọc người trả và hạng mục, kèm dòng "Hiện x/y khoản · tổng". Chỉ lọc hiển thị, không đụng dữ liệu. Code: mục "Expense search & filter" trong `index.html`.

## Nhắc giờ xuất phát (v7.21.0)
- Giờ xuất phát từng ngày đã có sẵn (`t.days[].start`). Mới thêm: nhắc trước 15/30/60/120 phút (Cài đặt → Thông báo & ứng dụng; mặc định 30, lưu ở `localStorage['ride-ledger-remind-min']`). Chỉ chạy khi app đang mở hoặc vừa mở lại (kiểm tra mỗi 30 giây và khi quay lại app): hiện banner có nút Chế độ lái, kèm thông báo hệ thống nếu đã cấp quyền. Mỗi ngày chỉ nhắc một lần.
- Nhắc khi **đóng app** thì dùng nút "Thêm giờ xuất phát vào lịch" (xuất file `.ics`, mỗi ngày một sự kiện có chuông báo trước X phút và đúng giờ; UID cố định nên nhập lại sẽ cập nhật thay vì trùng).
- Chưa có nhắc từ máy chủ (Cloudflare Pages Functions không có cron). Muốn có thì cần một Worker riêng chạy theo lịch, đọc giờ từ Firestore và gọi `functions/api/_push.js`.

## Mã QR mời vào đoàn (v7.21.0)
Hộp "Mã hành trình" (bấm nút Mã trên đầu trang) hiện mã QR của link mời `?c=MÃ`; bạn bè quét bằng camera là vào đoàn. Thư viện `qrcode-generator` 2.0.4 (MIT) được nhúng bản rút gọn trong thẻ `<script>` đầu tiên của `index.html` (không cần build thêm file, vì lệnh build của Cloudflare chỉ copy vài file cố định). Hàm dùng: `qrSvg(text)`.

## Sổ đổ xăng (v7.21.0)
Khoản chi hạng mục "Xăng dầu" có thêm mục tuỳ chọn "Chi tiết đổ xăng": `liters` (lít, 0 đến 200), `odo` (số km đồng hồ, đến 1.000.000), `fuelFor` (id thành viên có xe đó, bỏ trống = người trả). Thẻ "⛽ Sổ đổ xăng" ở tab Chốt sổ tính lít/100km và đ/km cho từng xe theo cách đổ đầy bình: bỏ lần đổ đầu, cộng lít các lần sau chia cho số km từ lần đầu đến lần cuối (`fuelStats`). Cần deploy `firestore.rules` mới (3 field mới trong `isValidExpense`).

## Lịch sử chỉnh sửa (v7.21.0)
Mỗi lần thêm, sửa (chỉ khi có thay đổi thật), xoá khoản chi, hoặc hoàn tác xoá đều ghi một dòng vào collection `trips/{mã}/history` (`ts, act add|edit|del, title, amt, name, note, by`). Rules: ai trong đoàn cũng tạo được, `by` phải đúng uid người ghi, **không ai sửa hoặc xoá** (kể cả chủ). Nút "🕘 Lịch sử chỉnh sửa" ở cuối danh sách Đã chi mở bảng 100 dòng gần nhất. Chuyến chưa có mã thì lưu cục bộ trong `t.history`. Chỉ ghi khoản chi (chưa ghi điểm dừng, thành viên). Cần deploy `firestore.rules` mới.

## Lịch trình chi tiết từng ngày (v7.21.0)
Tab Lộ trình có thanh chọn "Điểm dừng | Chi tiết từng ngày" (`routeSub`). Chi tiết = dòng thời gian mỗi ngày gộp giờ xuất phát, điểm dừng và các **mục kế hoạch** mới (collection `trips/{mã}/plans`, mảng `t.plans`): `kind` stay|food|ticket|other, `day`, `time`, `title`, `place`, `price`, `booked`, `who` (id thành viên phụ trách), `link` (chỉ http/https), `note`. Quyền: chỉ chủ/người được duyệt thêm, sửa, xoá; bất kỳ ai đã đăng nhập bấm được "Đã đặt" (rules chỉ cho đổi field `booked`). Đầu trang hiện tổng dự chi và số mục chỗ ở/vé chưa đặt. Chưa nối vào chia sẻ lịch trình, CSV hay Chi tiêu. Cần deploy `firestore.rules` mới.

## Đi một mình / Solo trip (v7.22.0)
Toàn bộ lưu **cục bộ** trong `localStorage['ride-ledger-solo']` (`{on, budget, ec, ci}`), KHÔNG đồng bộ Firestore nên không đổi rules.
- Chế độ Solo (Cài đặt → "Đi một mình"): `html[data-solo="1"]` ẩn tab Đội xe và các ô "Paid from / Split between / Uneven split" trong form chi; `ensureSoloMember` tự tạo 1 thành viên; payer và split mặc định là thành viên đó.
- Ngân sách mỗi ngày: `soloBudgetHtml` (thẻ trên tab Chi tiêu, so với chi tiêu có `date` = hôm nay) và `soloBudgetCheck` (toast khi vượt hoặc còn dưới 20%).
- Liên hệ khẩn cấp và thẻ y tế (`ec`): hiện trong SOS (gọi, SMS kèm thẻ y tế). Chỉ gửi qua SMS cho người thân, không đưa vào tin nhắn nhóm. Đừng sync trường này lên Firestore (dữ liệu nhạy cảm).
- Báo bình an (`ci`, sheet `#ciSheet`, nút `#ciOpenBtn` ở tab Lộ trình): hẹn giờ, quá hạn thì hiện `#ciBar` và mở SMS soạn sẵn (kèm GPS và thẻ y tế). Phần SMS chạy khi app đang mở và luôn qua `#msgSheet` (sửa tin trước khi gửi, SMS / chia sẻ / sao chép).

- Đã thử rồi bỏ: báo tự động qua Telegram (cần Worker cron và bot). Báo bình an chỉ chạy khi app mở.

## Nhật ký chuyến đi (v7.24.0)
- Tab Lộ trình có mục thứ 3 "Nhật ký" (`routeSub === 'journal'`, `journalHtml`, sheet `#jrSheet`). Mỗi ghi chú `{id, ts, text, mood, lat?, lng?}` lưu trong `t.journal` (`cleanJournal` trong `normalizeTrip`).
- **Chỉ lưu trên máy** cùng chuyến đi, KHÔNG nằm trong `keep` của upload và không có collection Firestore nên không đổi rules. Có trong file sao lưu `.json`. Muốn chia sẻ cho cả đoàn thì cần thêm collection `journal`, rules và test, sau đó người dùng deploy lại rules.
- Xuất bằng `journalText` qua `shareText`.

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

## v7.25.0 – v7.26.0
- **Dán lịch trình (v7.25.0)**: nút "Dán lịch trình" trong thẻ Route plan → `#itSheet`. `parseItinerary(text)` nhận JSON (cả khi AI bọc ```json) hoặc văn bản thường ("Ngày 1", "06:30 Tên, 40km", "Homestay 1.8tr" → thành mục kế hoạch có giá). `IT_PROMPT` là câu lệnh để dán cho AI cùng ảnh infographic. Lưu như nhập KML (batch Firestore, có tuỳ chọn thay thế lộ trình).
- **Kế hoạch → chi tiêu**: nút "Ghi thành khoản chi" trên mục kế hoạch có giá (`planExpenseBtn`, `openExpense(null, pre)`); danh mục theo `PLAN_CAT`. Kế hoạch cũng có trong text chia sẻ lịch trình (`fullPlanText`) và CSV (`buildCsv`).
- **Thời tiết**: điểm dừng không có toạ độ thì tra tên địa danh bằng Open-Meteo geocoding (`wxGeocode`, cache `localStorage['ride-ledger-geo']`, tối đa 300). Mưa ≥60% → thẻ đỏ + ☔. Có cả trong tab Chi tiết ngày.
- **Thẻ tổng kết**: thêm mức tiêu hao xăng (L/100 km) và ghi chú nhật ký mới nhất.
- **Nhắc giờ xuất phát khi đã tắt app (v7.26.0)**: client (`syncServerReminders`) gửi lịch nhắc của chuyến có mã tới `POST /api/remind` (KV `rm:<MÃ>`, tối đa 20 mục, 8 ngày tới; chỉ nhận khi chuyến đã có thiết bị đăng ký push). `GET|POST /api/rm-sweep` (header `X-Sweep-Key` = secret `SWEEP_KEY`) gửi các mục đến hạn tới mọi thiết bị đã đăng ký rồi xoá; trễ quá 10 phút thì bỏ. Pages Functions không có cron nên cần dịch vụ ngoài gọi mỗi phút. Code: `functions/api/_remind.js`, `remind.js`, `rm-sweep.js`; test trong `tests/push.test.mjs`.
  - Cấu hình (người dùng tự làm): Cloudflare Pages → Settings → Variables → thêm secret `SWEEP_KEY` (chuỗi ngẫu nhiên dài) → redeploy. Rồi tạo cron job miễn phí (vd. cron-job.org) mỗi 1 phút: URL `https://rideledger.pages.dev/api/rm-sweep`, header `X-Sweep-Key: <SWEEP_KEY>`.
  - Không cấu hình thì app vẫn nhắc như cũ khi đang mở; chỉ mất phần nhắc khi tắt app.

## v7.27.0
- **Ngoại tệ**: form chi tiêu có mục "Ngoại tệ (tuỳ chọn)". Chọn loại tiền → nhập số tiền theo loại đó, tỉ giá (VND cho 1 đơn vị) tự điền từ Vietcombank (giá **bán**) và sửa được. `amount` luôn là VND nên mọi phép tính cũ không đổi; thêm 3 trường `fxCur`, `fxAmt`, `fxRate` (cần deploy lại `firestore.rules`). Danh sách tiền lấy từ feed VCB + `FX_EXTRA` (LAK, KHR, MMK… VCB không có → nhập tỉ giá tay) + "Mã khác…". Tỉ giá: `functions/api/fx.js` (proxy XML của VCB, cache 10 phút; VCB giới hạn 1 request/5 phút), client cache `localStorage['ride-ledger-fx']` 6 giờ.
- **Chốt tiền theo ngày (tuỳ chọn)**: thẻ trong tab Tổng kết (`dayCardHtml`). Chọn ngày → thấy ai trả ai (chỉ tính khoản chi do thành viên trả, bỏ khoản chi từ quỹ chung). "Đã trả" tạo một khoản chi cờ `settle: true` (payer = người trả nợ, split = [người nhận]); `compute()` chỉ dùng nó để cập nhật số dư, **không** tính vào tổng chi / danh mục, nên quyết toán cuối tự trừ đi. Cờ `settle` cũng cần rules mới.
- **Gói checklist** (`GEAR_PACKS`): nút "+ Gói đồ mẫu" mở `#packSheet` (đồ nghề, kiểm tra xe, đèo núi, đi mưa, cắm trại, giấy tờ), bỏ qua món đã có (so cả EN/VI).
- **Nhắc kiểm tra xe**: `maintCheck()` hiện banner + thông báo 1 lần/ngày khi còn ≤3 ngày tới giờ xuất phát mà danh sách nhóm "bike" chưa xong (hoặc chưa có). Chỉ chạy khi app mở.
- Deploy: `git pull` rồi `npx.cmd -y firebase-tools@latest deploy --only firestore:rules` (trước khi dùng ngoại tệ / "Đã trả", nếu không các khoản chi này sẽ bị server từ chối).

## v7.28.0
- **Tầm xăng theo xe**: Cài đặt → "Xe của mày: bình xăng và mức tiêu hao" (`ride-ledger-fuel-bike`, chỉ lưu trên máy). Có cả hai thì `getFuelWarnKm()` = bình/tiêu hao×100×0.85 (chừa 15%), thay cho mức km cố định. `fuelAnalysis(stops)` dùng chung cho danh sách điểm dừng và chế độ lái: `warn` = điểm đã quá xa lần đổ xăng gần nhất, `ahead` = điểm cuối cùng còn kịp đổ xăng trước một chặng xe không đi nổi ("Nên đổ xăng ở đây"). Chỉ xét chặng trong cùng một ngày.
- **Ghi nhanh chi tiêu**: ô ở đầu tab Chi tiêu ("cơm trưa 200k An trả", "35 thb", "chia cho An, Bình", "từ quỹ"), nút 🎤 dùng Web Speech nếu trình duyệt có. `parseQuickExpense` chỉ điền sẵn vào form chi tiêu, người dùng vẫn phải bấm Lưu. Khớp tên thành viên theo chữ không dấu.
- **Dự báo chi tiêu** (`spendForecast`): từ ngày xuất phát, trung bình/ngày (chỉ tính khoản chi từ ngày bắt đầu) × số ngày còn lại + đã chi. Hiện ở Tổng kết; vượt ngân sách >5% thì có thêm dòng cảnh báo đầu tab Chi tiêu. Cần có ngày bắt đầu và ≥2 ngày lộ trình.

## v7.29.0
- **Gộp thu chi / trả dùm khi chốt sổ**: trường thành viên `payVia` (id người thanh toán thay; cần deploy lại `firestore.rules`). Số dư từng người vẫn tính riêng; chỉ các khoản chuyển cuối được tính theo nhóm (`groupBal`, `settleFor`, `payRootOf` đi theo chuỗi, chặn vòng lặp). Tên hiển thị `xName(id)` = "An (+Bình)". Giao diện trong sheet thành viên: ô "Gộp thu chi với người lái" (chỉ hiện với người ngồi sau) và danh sách "Trả dùm người khác khi chốt sổ" (tick các người được trả dùm). Dùng ở Tổng kết, chia sẻ text/ảnh, CSV và thẻ chốt theo ngày. QR chuyển tiền dùng tài khoản của người nhận "gốc". Xoá thành viên thì các `payVia` trỏ tới họ bị xoá.
