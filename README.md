# Pet Care Platform – bản PA5 (Nhóm 12)

Ứng dụng web kết nối chủ thú cưng với cơ sở chăm sóc thú cưng (spa, phòng khám thú y, khách sạn thú cưng): đặt lịch trực tuyến
và một hồ sơ sức khỏe cho mỗi thú cưng. Bản này là kết quả Sprint 5 (v0.5.3): **backend Express + TypeScript**,
**frontend React + TypeScript**, cơ sở dữ liệu **SQLite** (chạy không cần cài đặt; đích triển khai là PostgreSQL, xem SAD mục 5).

## Chức năng đã chạy được (18 use case)

| Nhóm | Use case |
|---|---|
| Tài khoản và thú cưng | UC01 Đăng ký · UC02 Đăng nhập · UC24 Quên mật khẩu · UC03 Hồ sơ thú cưng · UC04 Lịch sử sức khỏe |
| Tìm và đặt lịch | UC06 Tìm cơ sở · UC07 Đặt lịch · UC08 Khung giờ trống · UC09 Lịch hẹn của tôi · UC11 Lịch hẹn của cơ sở |
| Cơ sở và quản trị | UC12 Đăng ký cơ sở · UC13 Dịch vụ và giá · UC14 Nhân viên và ca làm · UC21 Duyệt cơ sở |
| Sau khi dùng dịch vụ | UC16 Ghi kết quả dịch vụ · UC17 Nhắc lịch chăm sóc · UC20 Đánh giá · UC25 Thông báo |

Chưa làm: UC05 quét QR, UC10 đặt lưu trú, UC15 lịch của nhân viên, UC19 đọc sổ tiêm bằng AI, UC22 quản lý tài khoản,
UC23 kiểm duyệt; UC18 mới có thông báo trong ứng dụng (chưa gửi e-mail/push).

## Yêu cầu

Node.js 22 và npm; cần Internet khi chạy `npm install`. Node 26 không tương thích với `better-sqlite3` 11.x của bản này.

## Chạy ứng dụng

Giao diện đã được build sẵn trong `frontend/dist`, nên chỉ cần cài backend:

```bash
cd backend
npm install
npm start
```

Mở http://localhost:3000. Lần chạy đầu tiên, máy chủ tạo file `backend/data/petcare.db` và nạp dữ liệu mẫu (giả lập).
Muốn dữ liệu mới: dừng máy chủ, xóa thư mục `backend/data`, chạy lại `npm start`.

Tài khoản mẫu (mật khẩu `Password123`):

| E-mail | Vai trò |
|---|---|
| an.owner@example.com | Chủ thú cưng (đã có 2 thú cưng) |
| binh.owner@example.com | Chủ thú cưng (chưa có thú cưng) |
| lan.fo@example.com | Chủ cơ sở Happy Paws Pet Spa và Bubble Pet Grooming |
| hung.fo@example.com | Chủ cơ sở Pet Care 24 và Pet Hotel Sài Gòn |
| admin@example.com | Quản trị viên hệ thống |
| hang.staff@example.com | Nhân viên Happy Paws Pet Spa |
| hung.vet@example.com | Bác sĩ thú y Pet Care 24 |
| linh.staff@example.com | Nhân viên Bubble Pet Grooming |

E-mail (đặt lại mật khẩu, tài khoản nhân viên) không gửi ra ngoài mà nằm ở `GET /api/dev/outbox`
(chỉ khi không chạy `NODE_ENV=production`). Bộ quét nhắc lịch chạy lúc 08:00 mỗi ngày; muốn chạy ngay khi thử:
`POST /api/dev/reminders/scan`.

## Chạy cố định trên Render (miễn phí)

Tệp `render.yaml` ở thư mục gốc mô tả một dịch vụ web miễn phí của [Render](https://render.com), đặt ở Singapore. Để tạo dịch vụ
(làm một lần, cần tài khoản Render đăng nhập bằng GitHub): **New → Blueprint** → chọn repository này, nhánh `main` → **Deploy Blueprint**.
Sau vài phút Render cấp địa chỉ dạng `https://petcare-platform-xxxx.onrender.com`.

- Giao diện lấy từ `frontend/dist` đã build sẵn, nên Render chỉ cài backend (`npm --prefix backend ci --include=dev`) rồi chạy `npm --prefix backend start`.
- Gói miễn phí tự ngủ sau 15 phút không ai truy cập; người vào sau phải đợi khoảng một phút để bật lại. Hệ thống tệp là tạm thời,
  nên mỗi lần ngủ, khởi động lại hoặc triển khai lại, cơ sở dữ liệu bị tạo lại với dữ liệu mẫu ban đầu.
- Chạy với `NODE_ENV=production`: cookie đăng nhập có `Secure` và cổng `/api/dev/outbox` bị đóng (không lộ liên kết đặt lại mật khẩu).
  Vì vậy trên bản này chưa dùng được các luồng cần đọc e-mail (UC24 quên mật khẩu, mật khẩu tạm của nhân viên mới ở UC14).
  Muốn demo các luồng đó, chạy trên máy như mục trên.
- Ai biết địa chỉ cũng đăng nhập được các tài khoản mẫu ở trên, kể cả quản trị viên.
- `autoDeployTrigger: "off"`: sau khi merge `main` (ví dụ có bản phát hành mới), vào Render bấm **Manual Deploy** để cập nhật.

## Kiểm thử

Tài liệu: [docs/test](docs/test) (kế hoạch kiểm thử, ca kiểm thử, báo cáo kiểm thử, kiểm thử tự động bằng Katalon).

| Bộ test | Lệnh | Nội dung |
|---|---|---|
| API (backend) | `cd backend && npm test` | 101 test trên database trong bộ nhớ |
| Hồi quy trên trình duyệt | `cd e2e && npm install && npx playwright install chromium && npx playwright test --project=chromium` | luồng chính; thêm `--project=chrome`, `edge`, `mobile-360` để chạy đủ 4 cấu hình |
| Ca kiểm thử PA5 | `cd e2e && npx playwright test -c playwright.pa5.config.ts` | 57 ca của workbook, mỗi ca một database mới; kết quả ở `e2e/results/pa5` |
| Quay kịch bản demo | `cd e2e && npx playwright test -c playwright.demo.config.ts` | video ở `e2e/results/demo-video` |
| Katalon Studio | mở project `katalon/PetCarePlatform`, chạy `TS_PA5_All_Automated` | 2 kịch bản UC02, 2 kịch bản UC07 |

Các bộ Playwright dùng bản giao diện trong `frontend/dist`.

## Chỉnh sửa giao diện

```bash
cd frontend
npm install
npm run dev          # Vite ở http://localhost:5173, gọi API ở cổng 3000
npm run build        # tạo lại frontend/dist (chỉ PM commit, ở mỗi mốc phát hành)
```

Giao diện dùng nền trời với mây trôi chậm và các biểu tượng kính mờ chuyển động nhẹ; khi hệ điều hành bật "giảm chuyển động" thì mọi hiệu ứng tự tắt. Ảnh thú cưng và cơ sở nằm trong `frontend/public/photos/` (ảnh từ [Pexels](https://www.pexels.com), giấy phép Pexels cho phép dùng miễn phí; danh sách tác giả ở `frontend/public/photos/CREDITS.md`). Nếu một ảnh không tải được, giao diện hiện biểu tượng thay thế.

## Cấu trúc thư mục

```
SourceCode/
  backend/       Máy chủ ứng dụng (Express + TypeScript)
    src/common/  Lớp API chung: xác thực, kiểm tra dữ liệu, xử lý lỗi, thời gian
    src/db/      Lược đồ SQLite và dữ liệu mẫu (mỗi use case một file trong seed-uc/)
    src/modules/ identity, pet, facility, booking, notification, reminder, review, admin
    tests/       Test API
  frontend/      Giao diện web (React + TypeScript + Vite)
  e2e/           Test trên trình duyệt (Playwright): tests/, pa5/, demo/
  katalon/       Project Katalon Studio
  docs/          Tài liệu kiểm thử và tài liệu làm việc (xem docs/README.md)
```

## Xử lý sự cố

- **`npm install` báo lỗi ở `better-sqlite3`:** cài Node.js 22 LTS, xóa `backend/node_modules` và chạy lại `npm install`.
- **Cổng 3000 đã bị chiếm:** PowerShell `$env:PORT=3001; npm start`.

## Làm việc nhóm

Quy trình nhánh, pull request và review chéo: [CONTRIBUTING.md](CONTRIBUTING.md).
